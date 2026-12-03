import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';

import { API } from '../config/api';

const FACE_MODEL_ID =
  'SECUREVOTE_HUMAN_FACERES_V1';
const FACE_EMBEDDING_DIMENSIONS = 1024;
const FRAME_INTERVAL_MS = 220;
const FACE_LOSS_GRACE_FRAMES = 8;
const MULTIPLE_FACE_GRACE_FRAMES = 4;
const IDENTITY_RECHECK_MS = 9000;
const LOCAL_CONTINUITY_THRESHOLD = 0.62;

const VotingSessionContext = createContext(null);

let humanBundlePromise = null;

async function loadMediaPipeVisionModule() {
  if (Platform.OS !== 'web') {
    throw new Error(
      'Continuous local monitoring is currently available in the SecureVote web build.'
    );
  }

  return import(
    /* @metro-ignore */
    `${window.location.origin}/mediapipe/vision_bundle.mjs`
  );
}

function loadHumanBrowserBundle() {
  if (Platform.OS !== 'web') {
    return Promise.reject(
      new Error(
        'Local FaceRes verification is currently available in the SecureVote web build.'
      )
    );
  }

  if (window.Human) {
    return Promise.resolve(window.Human);
  }

  if (humanBundlePromise) {
    return humanBundlePromise;
  }

  humanBundlePromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(
      'securevote-human-browser-bundle'
    );

    if (existing) {
      existing.addEventListener(
        'load',
        () => resolve(window.Human),
        { once: true }
      );
      existing.addEventListener(
        'error',
        () => reject(
          new Error('Unable to load the local FaceRes model.')
        ),
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.id = 'securevote-human-browser-bundle';
    script.src = '/human/human.js';
    script.async = true;
    script.onload = () => {
      if (!window.Human) {
        reject(
          new Error('The local FaceRes model did not expose its browser API.')
        );
        return;
      }
      resolve(window.Human);
    };
    script.onerror = () => {
      humanBundlePromise = null;
      reject(new Error('Unable to load the local FaceRes model.'));
    };
    document.head.appendChild(script);
  });

  return humanBundlePromise;
}

function getHumanConstructor(namespace) {
  if (typeof namespace === 'function') return namespace;
  if (typeof namespace?.Human === 'function') return namespace.Human;
  if (typeof namespace?.default === 'function') return namespace.default;
  throw new Error('The FaceRes constructor is unavailable.');
}

function copyDescriptor(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new Error('A complete face descriptor could not be extracted.');
  }

  const descriptor = embedding.map(Number);
  const magnitude = descriptor.reduce(
    (sum, value) => sum + value * value,
    0
  );

  if (
    descriptor.some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 10
    ) ||
    magnitude < 1e-12
  ) {
    descriptor.fill(0);
    throw new Error('The generated face descriptor is invalid.');
  }

  return descriptor;
}

function cosineSimilarity(a, b) {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length !== b.length ||
    a.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    return -1;
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    magA += a[index] * a[index];
    magB += b[index] * b[index];
  }

  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  return denominator > 1e-12 ? dot / denominator : -1;
}

function getBlendshapeScore(result, faceIndex, name) {
  const categories =
    result?.faceBlendshapes?.[faceIndex]?.categories || [];
  return categories.find(
    (category) => category.categoryName === name
  )?.score || 0;
}

async function readJson(response) {
  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      response.status === 401
        ? 'Your session expired. Please sign in again.'
        : body.error || 'The secure identity request failed.'
    );
    error.status = response.status;
    throw error;
  }

  return body;
}

export function SecureVotingSessionProvider({ children }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const landmarkerRef = useRef(null);
  const humanRef = useRef(null);
  const animationFrameRef = useRef(null);
  const baselineDescriptorRef = useRef(null);
  const lastProcessAtRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const missingFramesRef = useRef(0);
  const multipleFramesRef = useRef(0);
  const blinkStageRef = useRef('open');
  const initialVerificationRef = useRef(false);
  const periodicCheckRef = useRef(false);
  const lastIdentityCheckAtRef = useRef(0);
  const hiddenEventCountRef = useRef(0);

  const [active, setActive] = useState(false);
  const [electionId, setElectionId] = useState(null);
  const [status, setStatus] = useState('idle');
  const [message, setMessage] = useState(
    'Start the secure voting session to continue.'
  );
  const [faceCount, setFaceCount] = useState(0);
  const [livenessPassed, setLivenessPassed] = useState(false);
  const [identityVerified, setIdentityVerified] = useState(false);
  const [authorizing, setAuthorizing] = useState(false);
  const [violationCount, setViolationCount] = useState(0);

  const clearDescriptor = useCallback(() => {
    if (baselineDescriptorRef.current) {
      baselineDescriptorRef.current.fill(0);
      baselineDescriptorRef.current = null;
    }
  }, []);

  const stopSession = useCallback((reason = 'ended') => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
      animationFrameRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    landmarkerRef.current?.close?.();
    landmarkerRef.current = null;
    humanRef.current = null;
    clearDescriptor();
    initialVerificationRef.current = false;
    periodicCheckRef.current = false;
    missingFramesRef.current = 0;
    multipleFramesRef.current = 0;
    blinkStageRef.current = 'open';
    setActive(false);
    setElectionId(null);
    setFaceCount(0);
    setLivenessPassed(false);
    setIdentityVerified(false);
    setAuthorizing(false);
    setViolationCount(0);
    setStatus('idle');
    setMessage(
      reason === 'vote-recorded'
        ? 'Secure camera session ended after vote recording.'
        : 'Secure voting session ended.'
    );
  }, [clearDescriptor]);

  const ensureHuman = useCallback(async () => {
    if (humanRef.current) return humanRef.current;

    const namespace = await loadHumanBrowserBundle();
    const HumanConstructor = getHumanConstructor(namespace);
    const human = new HumanConstructor({
      backend: 'webgl',
      debug: false,
      warmup: 'none',
      cacheModels: true,
      cacheSensitivity: 0,
      modelBasePath: `${window.location.origin}/human-models/`,
      filter: {
        enabled: true,
        equalization: true,
        flip: false,
      },
      face: {
        enabled: true,
        detector: {
          enabled: true,
          modelPath: 'blazeface.json',
          rotation: true,
          maxDetected: 2,
          skipFrames: 0,
          skipTime: 0,
          return: false,
        },
        mesh: {
          enabled: true,
          modelPath: 'facemesh.json',
        },
        iris: { enabled: false },
        description: {
          enabled: true,
          modelPath: 'faceres.json',
          skipFrames: 0,
          skipTime: 0,
        },
        emotion: { enabled: false },
        antispoof: { enabled: false },
        liveness: { enabled: false },
      },
      body: { enabled: false },
      hand: { enabled: false },
      object: { enabled: false },
      gesture: { enabled: false },
      segmentation: { enabled: false },
    });

    await human.load();
    humanRef.current = human;
    return human;
  }, []);

  const extractDescriptor = useCallback(async () => {
    const video = videoRef.current;

    if (
      !video ||
      video.readyState < 2 ||
      !video.videoWidth ||
      !video.videoHeight
    ) {
      throw new Error('The live camera is not ready.');
    }

    const frame = document.createElement('canvas');
    frame.width = video.videoWidth;
    frame.height = video.videoHeight;
    const context = frame.getContext('2d');

    if (!context) {
      throw new Error('Unable to prepare a private camera frame.');
    }

    context.drawImage(video, 0, 0, frame.width, frame.height);

    try {
      const human = await ensureHuman();
      const result = await human.detect(frame);
      const faces = Array.isArray(result?.face) ? result.face : [];

      if (faces.length !== 1) {
        throw new Error(
          faces.length === 0
            ? 'No face is visible.'
            : 'More than one face is visible.'
        );
      }

      return copyDescriptor(faces[0]?.embedding);
    } finally {
      frame.width = 0;
      frame.height = 0;
    }
  }, [ensureHuman]);

  const verifyInitialIdentity = useCallback(async () => {
    if (
      initialVerificationRef.current ||
      !active ||
      !livenessPassed
    ) {
      return;
    }

    initialVerificationRef.current = true;
    setStatus('verifying');
    setMessage('Liveness passed. Verifying the registered voter…');
    let descriptor = null;

    try {
      descriptor = await extractDescriptor();
      const token = await AsyncStorage.getItem('token');

      if (!token) {
        throw new Error('Your session expired. Please sign in again.');
      }

      const response = await fetch(
        `${API}/api/me/face-enrollment/verify`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model_id: FACE_MODEL_ID,
            embedding: descriptor,
          }),
        }
      );
      const body = await readJson(response);

      if (body.face_signal_match !== true) {
        throw new Error(
          'The live face does not match the registered voter.'
        );
      }

      clearDescriptor();
      baselineDescriptorRef.current = descriptor.slice();
      setIdentityVerified(true);
      setStatus('monitoring');
      setMessage(
        'Identity verified. Secure local monitoring remains active.'
      );
      lastIdentityCheckAtRef.current = performance.now();
    } catch (error) {
      setIdentityVerified(false);
      setStatus('locked');
      setMessage(
        error?.message || 'Identity verification failed.'
      );
      setViolationCount((count) => count + 1);
    } finally {
      if (descriptor) descriptor.fill(0);
      initialVerificationRef.current = false;
    }
  }, [
    active,
    clearDescriptor,
    extractDescriptor,
    livenessPassed,
  ]);

  useEffect(() => {
    verifyInitialIdentity();
  }, [verifyInitialIdentity]);

  const runContinuityCheck = useCallback(async () => {
    if (
      periodicCheckRef.current ||
      !identityVerified ||
      status !== 'monitoring' ||
      !baselineDescriptorRef.current
    ) {
      return;
    }

    periodicCheckRef.current = true;
    let descriptor = null;

    try {
      descriptor = await extractDescriptor();
      const similarity = cosineSimilarity(
        baselineDescriptorRef.current,
        descriptor
      );

      if (similarity < LOCAL_CONTINUITY_THRESHOLD) {
        setStatus('locked');
        setMessage(
          'Identity continuity failed. Cancel and restart with the verified voter.'
        );
        setViolationCount((count) => count + 1);
      }
    } catch (error) {
      setStatus('paused');
      setMessage(error?.message || 'Identity continuity check failed.');
    } finally {
      if (descriptor) descriptor.fill(0);
      periodicCheckRef.current = false;
      lastIdentityCheckAtRef.current = performance.now();
    }
  }, [extractDescriptor, identityVerified, status]);

  const startSession = useCallback(async (election) => {
    if (!election?.id) {
      throw new Error('Election information is missing.');
    }

    if (Platform.OS !== 'web') {
      throw new Error(
        'This Step 5B build currently requires the SecureVote web application.'
      );
    }

    if (active && Number(electionId) === Number(election.id)) {
      return;
    }

    if (active) stopSession('restarted');

    setActive(true);
    setElectionId(Number(election.id));
    setStatus('starting');
    setMessage('Starting the private camera and local AI…');
    setLivenessPassed(false);
    setIdentityVerified(false);
    hiddenEventCountRef.current = 0;

    for (let attempt = 0; attempt < 20 && !videoRef.current; attempt += 1) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('This browser does not provide camera access.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
      });
      streamRef.current = stream;

      const video = videoRef.current;
      if (!video) throw new Error('Camera preview could not be created.');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();

      const { FaceLandmarker, FilesetResolver } =
        await loadMediaPipeVisionModule();
      const origin = window.location.origin;
      const vision = await FilesetResolver.forVisionTasks(
        `${origin}/mediapipe/wasm`
      );
      const options = {
        baseOptions: {
          modelAssetPath: `${origin}/models/face_landmarker.task`,
        },
        runningMode: 'VIDEO',
        numFaces: 2,
        minFaceDetectionConfidence: 0.55,
        minFacePresenceConfidence: 0.55,
        minTrackingConfidence: 0.55,
        outputFaceBlendshapes: true,
      };

      try {
        landmarkerRef.current =
          await FaceLandmarker.createFromOptions(vision, {
            ...options,
            baseOptions: {
              ...options.baseOptions,
              delegate: 'GPU',
            },
          });
      } catch {
        landmarkerRef.current =
          await FaceLandmarker.createFromOptions(vision, options);
      }

      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setStatus('locked');
        setMessage('Camera access stopped. Restart the secure session.');
      });

      setStatus('liveness');
      setMessage('Keep one face visible and blink once naturally.');
    } catch (error) {
      setStatus('error');
      setMessage(error?.message || 'Unable to start the secure camera.');
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    }
  }, [active, electionId, stopSession]);

  useEffect(() => {
    if (!active || Platform.OS !== 'web') return undefined;

    const handleVisibility = () => {
      if (document.hidden) {
        hiddenEventCountRef.current += 1;
        setViolationCount((count) => count + 1);
        setStatus('paused');
        setMessage(
          'SecureVote was moved to the background. Return and keep one face visible.'
        );
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [active]);

  useEffect(() => {
    if (
      !active ||
      !landmarkerRef.current ||
      status === 'starting' ||
      status === 'error' ||
      status === 'locked'
    ) {
      return undefined;
    }

    let cancelled = false;

    function monitorFrame() {
      if (cancelled) return;
      const video = videoRef.current;
      const landmarker = landmarkerRef.current;
      const now = performance.now();

      if (
        video &&
        landmarker &&
        video.readyState >= 2 &&
        video.currentTime !== lastVideoTimeRef.current &&
        now - lastProcessAtRef.current >= FRAME_INTERVAL_MS
      ) {
        lastVideoTimeRef.current = video.currentTime;
        lastProcessAtRef.current = now;

        try {
          const result = landmarker.detectForVideo(video, now);
          const faces = result?.faceLandmarks || [];
          setFaceCount(faces.length);

          if (faces.length === 0) {
            missingFramesRef.current += 1;
            multipleFramesRef.current = 0;
            if (missingFramesRef.current >= FACE_LOSS_GRACE_FRAMES) {
              setStatus('paused');
              setMessage('Face not visible. Return to the camera to continue.');
            }
          } else if (faces.length > 1) {
            multipleFramesRef.current += 1;
            missingFramesRef.current = 0;
            if (
              multipleFramesRef.current >= MULTIPLE_FACE_GRACE_FRAMES
            ) {
              setStatus('paused');
              setMessage(
                'Multiple faces detected. Only the verified voter may remain in view.'
              );
              setViolationCount((count) => count + 1);
            }
          } else {
            missingFramesRef.current = 0;
            multipleFramesRef.current = 0;

            const left = getBlendshapeScore(
              result,
              0,
              'eyeBlinkLeft'
            );
            const right = getBlendshapeScore(
              result,
              0,
              'eyeBlinkRight'
            );
            const blink = (left + right) / 2;

            if (!livenessPassed) {
              if (blinkStageRef.current === 'open' && blink > 0.52) {
                blinkStageRef.current = 'closed';
              } else if (
                blinkStageRef.current === 'closed' &&
                blink < 0.30
              ) {
                blinkStageRef.current = 'complete';
                setLivenessPassed(true);
                setMessage('Blink detected. Verifying your identity…');
              }
            } else if (identityVerified && status === 'paused') {
              setStatus('monitoring');
              setMessage(
                'Secure local monitoring restored. You may continue.'
              );
            }

            if (
              identityVerified &&
              status === 'monitoring' &&
              now - lastIdentityCheckAtRef.current >=
                IDENTITY_RECHECK_MS
            ) {
              runContinuityCheck();
            }
          }
        } catch (error) {
          setStatus('paused');
          setMessage(
            error?.message || 'Local camera analysis was interrupted.'
          );
        }
      }

      animationFrameRef.current =
        requestAnimationFrame(monitorFrame);
    }

    animationFrameRef.current = requestAnimationFrame(monitorFrame);
    return () => {
      cancelled = true;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
        animationFrameRef.current = null;
      }
    };
  }, [
    active,
    identityVerified,
    livenessPassed,
    runContinuityCheck,
    status,
  ]);

  const authorizeVote = useCallback(async (requestedElectionId) => {
    if (
      !active ||
      Number(electionId) !== Number(requestedElectionId) ||
      status !== 'monitoring' ||
      !livenessPassed ||
      !identityVerified ||
      faceCount !== 1
    ) {
      throw new Error(
        'The secure camera session is not ready. Keep only your face visible and try again.'
      );
    }

    setAuthorizing(true);
    setMessage('Performing the final private identity check…');
    let descriptor = null;

    try {
      descriptor = await extractDescriptor();
      const token = await AsyncStorage.getItem('token');
      if (!token) throw new Error('Your session expired. Please sign in again.');

      const response = await fetch(
        `${API}/api/me/face-enrollment/verify-for-vote`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model_id: FACE_MODEL_ID,
            embedding: descriptor,
            election_id: Number(requestedElectionId),
          }),
        }
      );
      const body = await readJson(response);

      if (
        body.face_signal_match !== true ||
        typeof body.voting_authorization !== 'string'
      ) {
        throw new Error('Voting identity authorization was not confirmed.');
      }

      setMessage(
        'Final identity check passed. One-time voting permission issued.'
      );
      return {
        votingAuthorization: body.voting_authorization,
        expiresAt: Number(body.expires_at),
      };
    } catch (error) {
      setStatus('locked');
      setMessage(
        error?.message || 'The final identity check failed.'
      );
      setViolationCount((count) => count + 1);
      throw error;
    } finally {
      if (descriptor) descriptor.fill(0);
      setAuthorizing(false);
    }
  }, [
    active,
    electionId,
    extractDescriptor,
    faceCount,
    identityVerified,
    livenessPassed,
    status,
  ]);

  useEffect(() => () => stopSession('unmounted'), [stopSession]);

  const canProceed =
    active &&
    status === 'monitoring' &&
    livenessPassed &&
    identityVerified &&
    faceCount === 1;

  const value = useMemo(() => ({
    active,
    electionId,
    status,
    message,
    faceCount,
    livenessPassed,
    identityVerified,
    violationCount,
    authorizing,
    canProceed,
    startSession,
    stopSession,
    authorizeVote,
  }), [
    active,
    electionId,
    status,
    message,
    faceCount,
    livenessPassed,
    identityVerified,
    violationCount,
    authorizing,
    canProceed,
    startSession,
    stopSession,
    authorizeVote,
  ]);

  return (
    <VotingSessionContext.Provider value={value}>
      {children}
      {active ? (
        <View
          style={styles.dock}
          accessibilityLiveRegion="polite"
        >
          {Platform.OS === 'web'
            ? React.createElement('video', {
                ref: videoRef,
                autoPlay: true,
                muted: true,
                playsInline: true,
                style: {
                  width: 72,
                  height: 72,
                  borderRadius: 10,
                  objectFit: 'cover',
                  backgroundColor: '#0B0F14',
                  transform: 'scaleX(-1)',
                },
                'aria-label': 'Secure voting camera preview',
              })
            : null}

          <View style={styles.dockCopy}>
            <View style={styles.dockTitleRow}>
              <Ionicons
                name={
                  canProceed
                    ? 'shield-checkmark'
                    : status === 'locked' || status === 'error'
                      ? 'warning'
                      : 'scan-outline'
                }
                size={18}
                color={
                  canProceed
                    ? '#16834B'
                    : status === 'locked' || status === 'error'
                      ? '#B42318'
                      : '#1769E8'
                }
              />
              <Text style={styles.dockTitle}>
                {canProceed
                  ? 'Secure session active'
                  : 'Identity protection'}
              </Text>
              {status === 'starting' ||
              status === 'verifying' ||
              authorizing ? (
                <ActivityIndicator size="small" color="#1769E8" />
              ) : null}
            </View>

            <Text style={styles.dockMessage}>{message}</Text>

            <View style={styles.privacyRow}>
              <Ionicons
                name="eye-off-outline"
                size={13}
                color="#62748A"
              />
              <Text style={styles.privacyText}>
                Local processing · no video stored
              </Text>
            </View>
          </View>

          <Pressable
            style={styles.stopButton}
            onPress={() => stopSession('cancelled')}
            accessibilityRole="button"
            accessibilityLabel="Cancel secure voting session"
          >
            <Ionicons name="close" size={18} color="#B42318" />
          </Pressable>
        </View>
      ) : null}
    </VotingSessionContext.Provider>
  );
}

export function useSecureVotingSession() {
  const value = useContext(VotingSessionContext);
  if (!value) {
    throw new Error(
      'useSecureVotingSession must be used inside SecureVotingSessionProvider.'
    );
  }
  return value;
}

const styles = StyleSheet.create({
  dock: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 320,
    maxWidth: '92%',
    minHeight: 92,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BFD3ED',
    borderRadius: 14,
    padding: 9,
    shadowColor: '#102A43',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 5 },
    elevation: 8,
    zIndex: 1000,
  },
  dockCopy: {
    flex: 1,
    minWidth: 0,
    paddingHorizontal: 9,
  },
  dockTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dockTitle: {
    flex: 1,
    color: '#102A43',
    fontSize: 12,
    fontWeight: '800',
    marginLeft: 5,
  },
  dockMessage: {
    color: '#425A70',
    fontSize: 10,
    lineHeight: 14,
    marginTop: 4,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  privacyText: {
    color: '#62748A',
    fontSize: 9,
    marginLeft: 4,
  },
  stopButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFF1F0',
  },
});
