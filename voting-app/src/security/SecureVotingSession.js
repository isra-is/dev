import { faceBounds, cameraDirection } from '../accessibility/CameraGuidance';
import { createFaceEngine, captureFaceSamples, extractFaceImage, clearFaceSamples } from './FaceCaptureV2';
import { createVotingCameraGuard, MAX_FRAME_AGE_MS } from './VotingCameraGuard';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { API } from '../config/api';

const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';
const FACE_EMBEDDING_DIMENSIONS = 1024;
const FRAME_INTERVAL_MS = 220;
const IDENTITY_RECHECK_MS = 3000;
const LOCAL_CONTINUITY_THRESHOLD = 0.62;
const VotingSessionContext = createContext(null);

async function loadMediaPipeVisionModule() {
  return import(/* @metro-ignore */ `${window.location.origin}/mediapipe/vision_bundle.mjs`);
}

function cosineSimilarity(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== FACE_EMBEDDING_DIMENSIONS || b.length !== a.length) return -1;
  let dot = 0, magA = 0, magB = 0;
  for (let i = 0; i < a.length; i += 1) {
    if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) return -1;
    dot += a[i] * b[i]; magA += a[i] * a[i]; magB += b[i] * b[i];
  }
  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  return denominator > 1e-12 ? dot / denominator : -1;
}

function getBlendshapeScore(result, name) {
  return result?.faceBlendshapes?.[0]?.categories?.find(category => category.categoryName === name)?.score || 0;
}

async function readJson(response) {
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 401 ? 'Your session expired. Please sign in again.' : body.error || 'The secure identity request failed.');
  return body;
}

export function SecureVotingSessionProvider({ children }) {
  const guardRef = useRef(null);
  if (!guardRef.current) guardRef.current = createVotingCameraGuard();
  const guard = guardRef.current;
  const videoRef = useRef(null), streamRef = useRef(null), landmarkerRef = useRef(null), humanRef = useRef(null);
  const animationFrameRef = useRef(null), baselineDescriptorRef = useRef(null);
  const lastProcessAtRef = useRef(0), lastVideoTimeRef = useRef(-1), lastIdentityCheckAtRef = useRef(0);
  const blinkStageRef = useRef('open'), livenessRef = useRef(false);
  const initialVerificationRef = useRef(null), periodicCheckRef = useRef(null), captureBusyRef = useRef(null), authorizationRef = useRef(null);
  const statusRef = useRef('idle'), electionRef = useRef(null), startingRef = useRef(null);
  const [active, setActive] = useState(false), [electionId, setElectionId] = useState(null);
  const [status, setStatus] = useState('idle'), [message, setMessage] = useState('Start the secure voting session to continue.');
  const [guidanceCue, setGuidanceCue] = useState('preparing'), [faceCount, setFaceCount] = useState(0);
  const [livenessPassed, setLivenessPassed] = useState(false), [identityVerified, setIdentityVerified] = useState(false);
  const [authorizing, setAuthorizing] = useState(false), [violationCount, setViolationCount] = useState(0);

  const changeStatus = useCallback(next => { statusRef.current = next; setStatus(next); }, []);
  const clearDescriptor = useCallback(() => {
    baselineDescriptorRef.current?.fill(0); baselineDescriptorRef.current = null;
  }, []);

  const lockSession = useCallback(reason => {
    if (statusRef.current === 'idle' || statusRef.current === 'locked') return;
    guard.invalidate(); clearDescriptor();
    livenessRef.current = false; blinkStageRef.current = 'open';
    setLivenessPassed(false); setIdentityVerified(false); setAuthorizing(false);
    changeStatus('locked'); setMessage(reason); setGuidanceCue('failure');
    setViolationCount(count => count + 1);
  }, [guard, clearDescriptor, changeStatus]);

  const cameraHealthy = useCallback(() => {
    const video = videoRef.current;
    const tracks = streamRef.current?.getVideoTracks?.() || [];
    return !document.hidden && video && !video.paused && !video.ended && video.readyState >= 2 &&
      tracks.length > 0 && tracks.every(track => track.readyState === 'live' && !track.muted && track.enabled !== false);
  }, []);

  const requireCurrent = useCallback(stamp => {
    if (!cameraHealthy()) {
      if (guard.same(stamp)) lockSession('Camera monitoring stopped. Restart the identity check.');
      throw new Error('Camera monitoring stopped. Restart the identity check.');
    }
    guard.requireLive(stamp);
  }, [guard, cameraHealthy, lockSession]);

  const stopSession = useCallback((reason = 'ended') => {
    // Invalidate before stopping tracks: their asynchronous events may still fire.
    guard.stop(); changeStatus('idle'); electionRef.current = null; startingRef.current = null;
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    animationFrameRef.current = null;
    streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    landmarkerRef.current?.close?.(); landmarkerRef.current = null; humanRef.current = null;
    clearDescriptor(); initialVerificationRef.current = periodicCheckRef.current = authorizationRef.current = null;
    // An old extractor owns its busy flag until it finishes, even across restart.
    blinkStageRef.current = 'open'; livenessRef.current = false;
    lastProcessAtRef.current = 0; lastVideoTimeRef.current = -1; lastIdentityCheckAtRef.current = 0;
    setActive(false); setElectionId(null); setFaceCount(0); setLivenessPassed(false);
    setIdentityVerified(false); setAuthorizing(false); setViolationCount(0); setGuidanceCue('preparing');
    setMessage(reason === 'vote-recorded' ? 'Camera session ended after vote recording.' : 'Camera session ended.');
  }, [guard, changeStatus, clearDescriptor]);

  const capture = useCallback(async (stamp, batch) => {
    if (captureBusyRef.current) throw new Error('A face check is still finishing. Wait a moment and retry.');
    const owner = Symbol('capture'); captureBusyRef.current = owner;
    try {
      requireCurrent(stamp);
      if (!humanRef.current) {
        const human = await createFaceEngine();
        requireCurrent(stamp); humanRef.current = human;
      }
      const video = videoRef.current;
      if (!batch) return await extractFaceImage(humanRef.current, video);
      return await captureFaceSamples({ human: humanRef.current, video,
        onProgress: text => { if (guard.same(stamp)) setMessage(text); },
        isCancelled: () => !guard.same(stamp) || !cameraHealthy() || videoRef.current !== video,
      });
    } finally {
      if (captureBusyRef.current === owner) captureBusyRef.current = null;
    }
  }, [guard, cameraHealthy, requireCurrent]);

  const verifyInitialIdentity = useCallback(async () => {
    if (!active || !livenessPassed || statusRef.current !== 'liveness' || initialVerificationRef.current) return;
    let stamp, samples;
    const owner = Symbol('initial'); initialVerificationRef.current = owner;
    try {
      stamp = guard.beginVerification();
      changeStatus('verifying'); setMessage('Verifying the registered voter. Keep only your face visible.');
      samples = await capture(stamp, true); requireCurrent(stamp);
      const token = await AsyncStorage.getItem('token'); requireCurrent(stamp);
      if (!token) throw new Error('Your session expired. Please sign in again.');
      const response = await fetch(`${API}/api/me/face-enrollment/verify`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: FACE_MODEL_ID, embeddings: samples }),
      });
      const body = await readJson(response); requireCurrent(stamp);
      if (body.face_signal_match !== true) throw new Error('The live face does not match the registered voter. Restart with the registered voter.');
      guard.acceptVerification(stamp);
      clearDescriptor(); baselineDescriptorRef.current = samples[1].slice();
      lastIdentityCheckAtRef.current = performance.now();
      setIdentityVerified(true); changeStatus('monitoring');
      setMessage('Identity checked. Keep only the registered voter in view.');
    } catch (error) {
      if (!stamp || guard.same(stamp)) lockSession(error.message || 'Identity verification failed. Restart the check.');
    } finally {
      clearFaceSamples(samples);
      if (initialVerificationRef.current === owner) initialVerificationRef.current = null;
    }
  }, [active, livenessPassed, guard, capture, changeStatus, requireCurrent, clearDescriptor, lockSession]);
  useEffect(() => { verifyInitialIdentity(); }, [verifyInitialIdentity]);

  const runContinuityCheck = useCallback(async () => {
    if (captureBusyRef.current || periodicCheckRef.current || authorizationRef.current || !guard.ready() || statusRef.current !== 'monitoring') return;
    const stamp = guard.snapshot(), owner = Symbol('continuity');
    periodicCheckRef.current = owner;
    let descriptor;
    try {
      descriptor = await capture(stamp, false); requireCurrent(stamp);
      if (cosineSimilarity(baselineDescriptorRef.current, descriptor) < LOCAL_CONTINUITY_THRESHOLD) {
        throw new Error('The face changed or could not be confirmed. Voting is paused. Restart with the registered voter.');
      }
      // Keep the original server-verified reference; never learn the current face.
      guard.refreshIdentity(stamp); lastIdentityCheckAtRef.current = performance.now();
    } catch (error) {
      if (guard.same(stamp)) lockSession(error.message || 'Identity continuity failed. Restart the check.');
    } finally {
      descriptor?.fill(0);
      if (periodicCheckRef.current === owner) periodicCheckRef.current = null;
    }
  }, [guard, capture, requireCurrent, lockSession]);

  const startSession = useCallback(async election => {
    if (!election?.id) throw new Error('Election information is missing.');
    if (Platform.OS !== 'web') throw new Error('Camera monitoring currently requires the SecureVote web application.');
    if (startingRef.current) return;
    if (electionRef.current === Number(election.id) && !['idle', 'locked', 'error'].includes(statusRef.current)) return;
    stopSession('restarted');
    const stamp = guard.start(election.id), owner = Symbol('starting');
    startingRef.current = owner; electionRef.current = Number(election.id);
    setActive(true); setElectionId(Number(election.id)); changeStatus('starting');
    setMessage('Starting the camera and local identity check…');
    let stream, landmarker;
    try {
      for (let i = 0; i < 20 && !videoRef.current; i += 1) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        if (!guard.same(stamp)) return;
      }
      if (!navigator?.mediaDevices?.getUserMedia) throw new Error('This browser does not provide camera access.');
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } });
      if (!guard.same(stamp)) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) throw new Error('Camera preview could not be created.');
      video.srcObject = stream; video.muted = true; video.playsInline = true; await video.play();
      if (!guard.same(stamp)) return;
      const { FaceLandmarker, FilesetResolver } = await loadMediaPipeVisionModule();
      if (!guard.same(stamp)) return;
      const origin = window.location.origin;
      const vision = await FilesetResolver.forVisionTasks(`${origin}/mediapipe/wasm`);
      if (!guard.same(stamp)) return;
      const options = { baseOptions: { modelAssetPath: `${origin}/models/face_landmarker.task` }, runningMode: 'VIDEO', numFaces: 2,
        minFaceDetectionConfidence: 0.55, minFacePresenceConfidence: 0.55, minTrackingConfidence: 0.55, outputFaceBlendshapes: true };
      try { landmarker = await FaceLandmarker.createFromOptions(vision, { ...options, baseOptions: { ...options.baseOptions, delegate: 'GPU' } }); }
      catch (error) { if (!guard.same(stamp)) return; landmarker = await FaceLandmarker.createFromOptions(vision, options); }
      if (!guard.same(stamp)) { landmarker.close?.(); return; }
      landmarkerRef.current = landmarker;
      for (const track of stream.getVideoTracks()) {
        for (const event of ['ended', 'mute']) track.addEventListener(event, () => {
          if (streamRef.current === stream && statusRef.current !== 'idle') lockSession('Camera access stopped or was interrupted. Restart the identity check.');
        });
      }
      changeStatus('liveness'); setMessage('Keep one face visible and blink once naturally.');
    } catch (error) {
      if (guard.same(stamp)) {
        lockSession(error.message || 'Unable to start the camera.');
        stream?.getTracks().forEach(track => track.stop());
      }
    } finally {
      if (startingRef.current === owner) startingRef.current = null;
    }
  }, [guard, stopSession, changeStatus, lockSession]);

  useEffect(() => {
    if (!active || Platform.OS !== 'web') return undefined;
    const hidden = () => { if (document.hidden) lockSession('SecureVote moved to the background. Restart the identity check to continue.'); };
    document.addEventListener('visibilitychange', hidden);
    const watchdog = setInterval(() => {
      if (['idle', 'starting', 'locked', 'error'].includes(statusRef.current)) return;
      if (!cameraHealthy()) { lockSession('Camera monitoring stopped. Restart the identity check.'); return; }
      if ((guard.verified || guard.checking) && guard.frameAt !== null && performance.now() - guard.frameAt > MAX_FRAME_AGE_MS) {
        lockSession('The camera stopped providing fresh frames. Restart the identity check.');
      } else if (guard.verified && !guard.ready()) {
        lockSession('The identity check is no longer fresh. Restart the check to continue.');
      }
    }, 250);
    return () => { document.removeEventListener('visibilitychange', hidden); clearInterval(watchdog); };
  }, [active, guard, cameraHealthy, lockSession]);

  useEffect(() => {
    if (!active || !landmarkerRef.current || ['starting', 'error', 'locked', 'idle'].includes(status)) return undefined;
    let cancelled = false;
    const monitorFrame = () => {
      if (cancelled || guard.locked) return;
      const video = videoRef.current, landmarker = landmarkerRef.current, now = performance.now();
      if (video && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current && now - lastProcessAtRef.current >= FRAME_INTERVAL_MS) {
        lastVideoTimeRef.current = video.currentTime; lastProcessAtRef.current = now;
        try {
          if (!cameraHealthy()) throw new Error('Camera monitoring stopped. Restart the identity check.');
          const result = landmarker.detectForVideo(video, now), faces = result?.faceLandmarks || [];
          guard.observe(faces.length); setFaceCount(faces.length);
          setGuidanceCue(cameraDirection(faceBounds(faces[0]), faces.length, livenessRef.current ? 'position' : 'blink'));
          if (guard.locked) {
            lockSession(faces.length > 1 ? 'Two or more faces detected. Voting is paused. Only the registered voter should remain, then restart the identity check.' : 'The verified face left the camera. Voting is paused. Restart with the registered voter.');
          } else if (faces.length === 0) {
            blinkStageRef.current = 'open';
            setMessage('No face visible. Look towards the camera before starting.');
          } else if (!livenessRef.current) {
            const blink = (getBlendshapeScore(result, 'eyeBlinkLeft') + getBlendshapeScore(result, 'eyeBlinkRight')) / 2;
            if (blinkStageRef.current === 'open' && blink > 0.52) blinkStageRef.current = 'closed';
            else if (blinkStageRef.current === 'closed' && blink < 0.30) {
              blinkStageRef.current = 'complete'; livenessRef.current = true; setLivenessPassed(true);
            }
          } else if (guard.verified && now - lastIdentityCheckAtRef.current >= IDENTITY_RECHECK_MS) {
            runContinuityCheck();
          }
        } catch (error) { lockSession(error.message || 'Camera analysis failed. Restart the identity check.'); }
      }
      if (!guard.locked) animationFrameRef.current = requestAnimationFrame(monitorFrame);
    };
    animationFrameRef.current = requestAnimationFrame(monitorFrame);
    return () => { cancelled = true; if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current); animationFrameRef.current = null; };
  }, [active, status, guard, cameraHealthy, runContinuityCheck, lockSession]);

  const authorizeVote = useCallback(async requestedElectionId => {
    if (authorizationRef.current || captureBusyRef.current) throw new Error('An identity check is in progress. Wait a moment and try again.');
    const stamp = guard.beginAuthorization(requestedElectionId);
    requireCurrent(stamp);
    const owner = Symbol('authorization'); authorizationRef.current = owner;
    setAuthorizing(true); setMessage('Performing the final identity check…');
    let samples;
    try {
      samples = await capture(stamp, true); requireCurrent(stamp);
      if (samples.some(sample => cosineSimilarity(baselineDescriptorRef.current, sample) < LOCAL_CONTINUITY_THRESHOLD)) {
        throw new Error('The face changed or could not be confirmed. Restart with the registered voter.');
      }
      const token = await AsyncStorage.getItem('token'); requireCurrent(stamp);
      if (!token) throw new Error('Your session expired. Please sign in again.');
      const response = await fetch(`${API}/api/me/face-enrollment/verify-for-vote`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_id: FACE_MODEL_ID, embeddings: samples, election_id: Number(requestedElectionId) }),
      });
      const body = await readJson(response); requireCurrent(stamp);
      if (body.face_signal_match !== true) throw new Error('Voting identity authorization was not confirmed.');
      guard.issuePermit(stamp, body.voting_authorization, Number(body.expires_at));
      lastIdentityCheckAtRef.current = performance.now();
      setMessage('Final identity check passed.');
      return { votingAuthorization: body.voting_authorization, expiresAt: Number(body.expires_at) };
    } catch (error) {
      if (guard.same(stamp)) lockSession(error.message || 'The final identity check failed.');
      throw error;
    } finally {
      clearFaceSamples(samples);
      if (authorizationRef.current === owner) { authorizationRef.current = null; setAuthorizing(false); }
    }
  }, [guard, capture, requireCurrent, lockSession]);

  // Called immediately before POST /vote, after the screen's final await.
  const assertVoteAuthorizationCurrent = useCallback((token, id) => {
    requireCurrent(guard.snapshot()); guard.consumePermit(token, id);
  }, [guard, requireCurrent]);
  useEffect(() => () => stopSession('unmounted'), [stopSession]);
  const canProceed = active && status === 'monitoring' && identityVerified && livenessPassed && faceCount === 1 && guard.ready();
  const value = useMemo(() => ({ active, electionId, status, message, faceCount, guidanceCue, livenessPassed, identityVerified, violationCount,
    authorizing, canProceed, startSession, stopSession, authorizeVote, assertVoteAuthorizationCurrent }),
    [active, electionId, status, message, faceCount, guidanceCue, livenessPassed, identityVerified, violationCount, authorizing, canProceed, startSession, stopSession, authorizeVote, assertVoteAuthorizationCurrent]);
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
            {status === 'locked' || status === 'error' ? (
              <Pressable accessibilityRole="button" accessibilityLabel="Restart identity check" style={styles.restartButton}
                onPress={() => startSession({ id: electionId }).catch(error => setMessage(error.message))}>
                <Text style={styles.restartText}>Restart identity check</Text>
              </Pressable>
            ) : null}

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
  restartButton: { marginTop: 8, minHeight: 44, padding: 8, borderRadius: 8, backgroundColor: '#1769E8', justifyContent: 'center' },
  restartText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700', textAlign: 'center' },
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
