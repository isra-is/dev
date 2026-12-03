import { cameraDirection } from '../accessibility/CameraGuidance';
import GuidedFaceCheck from '../accessibility/GuidedFaceCheck';
import { createFaceAttempt, captureCue, cameraFailure, completedChecks, measureFaceLight } from '../security/FaceCheckPolicy';
import { createFaceEngine, captureFaceSamples, extractFaceImage, clearFaceSamples } from '../security/FaceCaptureV2';
// FaceEnrollmentScreen.js
// SecureVote Step 3C.3 - automatic liveness + encrypted FaceRes enrolment

import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
async function loadMediaPipeVisionModule() {
  if (Platform.OS !== 'web') {
    throw new Error('Automatic MediaPipe liveness is currently enabled for the web prototype only.');
  }
  const moduleUrl = `${window.location.origin}/mediapipe/vision_bundle.mjs`;
  return import(/* @metro-ignore */
  moduleUrl);
}
import { API } from '../config/api';
const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';
const FACE_EMBEDDING_DIMENSIONS = 1024;
const PROCESS_INTERVAL_MS = 90;
const POSITION_HOLD_FRAMES = 10;
const TURN_HOLD_FRAMES = 4;
const CENTER_HOLD_FRAMES = 4;
const FACE_LOSS_RESET_FRAMES = 5;
const CHALLENGE_TIMEOUT_MS = 35000;
const TURN_THRESHOLD = 0.075;
const CENTER_RETURN_THRESHOLD = 0.035;
const NEUTRAL_YAW_LIMIT = 0.045;
const POSITION_MAX_YAW_RANGE = 0.035;
const BLINK_OPEN_THRESHOLD = 0.30;
const BLINK_CLOSED_THRESHOLD = 0.55;
const BLINK_OPEN_FRAMES = 3;
const BLINK_CLOSED_FRAMES = 2;
const BLINK_REOPEN_FRAMES = 2;
function average(values) {
  if (!values.length) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function getBlendshapeScore(result, faceIndex, name) {
  const categories = result?.faceBlendshapes?.[faceIndex]?.categories || [];
  const match = categories.find(category => category.categoryName === name);
  return match?.score || 0;
}
function getFaceMetrics(landmarks) {
  if (!landmarks?.length) {
    return null;
  }
  let minX = 1;
  let maxX = 0;
  let minY = 1;
  let maxY = 0;
  landmarks.forEach(point => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  });
  const width = maxX - minX;
  const height = maxY - minY;
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const nose = landmarks[1];
  const cheekA = landmarks[234];
  const cheekB = landmarks[454];
  let yawProxy = 0;
  if (nose && cheekA && cheekB) {
    const cheekCenter = (cheekA.x + cheekB.x) / 2;
    const cheekDistance = Math.max(0.001, Math.abs(cheekB.x - cheekA.x));
    yawProxy = (nose.x - cheekCenter) / cheekDistance;
  }
  return {
    width,
    height,
    centerX,
    centerY,
    yawProxy
  };
}
function faceIsWellPositioned(metrics) {
  if (!metrics) {
    return false;
  }
  return metrics.width >= 0.20 && metrics.width <= 0.68 && metrics.height >= 0.26 && metrics.height <= 0.86 && metrics.centerX >= 0.32 && metrics.centerX <= 0.68 && metrics.centerY >= 0.22 && metrics.centerY <= 0.78;
}
function faceIsNeutralCandidate(metrics) {
  if (!faceIsWellPositioned(metrics)) {
    return false;
  }
  return metrics.centerX >= 0.37 && metrics.centerX <= 0.63 && metrics.centerY >= 0.27 && metrics.centerY <= 0.73 && Math.abs(metrics.yawProxy) <= NEUTRAL_YAW_LIMIT;
}

// Step 3E4: one local still is checked for pose, then used for the descriptor.
// This improves capture consistency; it is not server-verified liveness.
function captureCenteredFace({
  video,
  landmarker,
  timestamp
}) {
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight || !landmarker) {
    throw new Error('The camera is not ready. Start the camera and try again.');
  }
  const frame = document.createElement('canvas');
  frame.width = video.videoWidth;
  frame.height = video.videoHeight;
  try {
    const context = frame.getContext('2d');
    if (!context) throw new Error('Unable to prepare the camera frame.');
    context.drawImage(video, 0, 0, frame.width, frame.height);
    const result = landmarker.detectForVideo(frame, timestamp);
    const faces = result?.faceLandmarks || [];
    if (faces.length !== 1) {
      throw new Error(faces.length === 0 ? 'No face detected. Face the camera and try again.' : 'More than one face detected. Only one person may be in view.');
    }
    if (!faceIsNeutralCandidate(getFaceMetrics(faces[0]))) {
      throw new Error('Return to the centre, look straight at the camera, then press the button again.');
    }
    return frame;
  } catch (error) {
    frame.width = 0;
    frame.height = 0;
    throw error;
  }
}

// Step 3E5: own the transport buffer; never erase an array owned by Human.
function copyFaceDescriptor(embedding) {
  if (!Array.isArray(embedding) || embedding.length !== FACE_EMBEDDING_DIMENSIONS) {
    throw new Error('A complete face template could not be extracted. Please try again.');
  }
  const descriptor = embedding.map(Number);
  if (descriptor.some(value => !Number.isFinite(value) || Math.abs(value) > 10) || descriptor.reduce((sum, value) => sum + value * value, 0) < 1e-12) {
    descriptor.fill(0);
    throw new Error('The face template is invalid. Please refresh the page and try again.');
  }
  return descriptor;
}
async function readFaceResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(response.status === 401 ? 'Your session has expired. Please sign in again.' : data?.error || 'The face request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}
async function resolveEnrollmentResponse(response, refreshStatus) {
  if (response.status === 409) {
    // A conflict can mean a missing reference, not just an existing enrolment.
    const status = await refreshStatus();
    if (status?.enrolled === true) return {
      data: status,
      already: true
    };
  }
  const data = await readFaceResponse(response);
  if (data?.enrolled !== true) {
    throw new Error('Enrolment was not confirmed by the server. Refresh the page before retrying.');
  }
  return {
    data,
    already: false
  };
}
function FaceEnrollmentScreen({
  navigation,
  route
}) {
  const postOtpVerification = route?.params?.postOtpVerification === true;
  const votingAuthorizationRequest = route?.params?.votingAuthorizationRequest === true;
  const votingElection = route?.params?.election || null;
  const votingCandidate = route?.params?.candidate || null;
  const captureGenerationRef = useRef(0);
  useEffect(() => () => {
    captureGenerationRef.current += 1;
  }, []);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const faceLandmarkerRef = useRef(null);
  const animationFrameRef = useRef(null);
  const humanRef = useRef(null);
  const enrollmentInFlightRef = useRef(false);
  const verificationInFlightRef = useRef(false);
  const phaseRef = useRef('position');
  const baselineSamplesRef = useRef([]);
  const baselineYawRef = useRef(0);
  const positionFramesRef = useRef(0);
  const blinkOpenFramesRef = useRef(0);
  const blinkClosedFramesRef = useRef(0);
  const blinkReopenFramesRef = useRef(0);
  const blinkArmedRef = useRef(false);
  const blinkSawClosedRef = useRef(false);
  const firstTurnDirectionRef = useRef(0);
  const pendingTurnDirectionRef = useRef(0);
  const turnFramesRef = useRef(0);
  const centerFramesRef = useRef(0);
  const invalidFaceFramesRef = useRef(0);
  const challengeStartedAtRef = useRef(0);
  const lastProcessAtRef = useRef(0);
  const lastVideoTimeRef = useRef(-1);
  const [checkingSession, setCheckingSession] = useState(true);
  const [cameraStatus, setCameraStatus] = useState(Platform.OS === 'web' ? 'starting' : 'native');
  const [cameraError, setCameraError] = useState('');
  const [cameraDevices, setCameraDevices] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [aiStatus, setAiStatus] = useState(Platform.OS === 'web' ? 'loading' : 'unsupported');
  const [aiError, setAiError] = useState('');
  const [started, setStarted] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [phase, setPhase] = useState('position');
  const [cameraDirectionKey,setCameraDirectionKey]=useState('preparing');
  const [cameraRevision, setCameraRevision] = useState(0);
  const [recoveryCue, setRecoveryCue] = useState(null);
  const [cameraErrorCue, setCameraErrorCue] = useState('denied');
  const [operationBusy, setOperationBusy] = useState(false);
  const attemptRef = useRef(null);
  if (!attemptRef.current) attemptRef.current = createFaceAttempt();
  const networkAbortRef = useRef(null);
  const lightCanvasRef = useRef(null), lightCueRef = useRef(null), lightCheckedAtRef = useRef(0);
  const [guidanceFocused,setGuidanceFocused]=useState(!navigation?.isFocused||navigation.isFocused());
  useEffect(() => {
    const a = navigation.addListener?.('focus', () => setGuidanceFocused(true));
    const b = navigation.addListener?.('blur', () => { interruptFaceCheck('interrupted'); setGuidanceFocused(false); });
    return () => { a?.(); b?.(); attemptRef.current.invalidate(); networkAbortRef.current?.abort(); };
  }, [navigation]);
  const [liveMessage, setLiveMessage] = useState('Preparing the camera and local AI model...');
  const [enrollmentStatus, setEnrollmentStatus] = useState(null);
  const [enrollmentState, setEnrollmentState] = useState('checking');
  const [enrollmentMessage, setEnrollmentMessage] = useState('Checking secure face-enrolment status...');
  const [verificationState, setVerificationState] = useState('idle');
  const [verificationMessage, setVerificationMessage] = useState('After liveness passes, compare the current face with the encrypted enrolled template.');
  const [verificationResult, setVerificationResult] = useState(null);
  function cameraIsHealthy() {
    const video = videoRef.current;
    const tracks = streamRef.current?.getVideoTracks?.() || [];
    return Platform.OS === 'web' && !document.hidden && video && !video.paused && !video.ended && video.readyState >= 2 &&
      tracks.length > 0 && tracks.every(t => t.readyState === 'live' && !t.muted && t.enabled !== false);
  }
  function currentCapture(generation, stamp) {
    return generation === captureGenerationRef.current && attemptRef.current.current(stamp) &&
      attemptRef.current.healthy(performance.now(), cameraIsHealthy());
  }
  function interruptFaceCheck(cue = 'interrupted') {
    resetProgressRefs();
    setStarted(false); setCompleted(false); setPhase('position');
    setVerificationState('idle'); setVerificationResult(null); setRecoveryCue(cue);
  }
  async function fetchFace(url, options) {
    const controller = new AbortController(); networkAbortRef.current = controller;
    const timer = setTimeout(() => controller.abort(), 25000);
    try { return await fetch(url, { ...options, signal: controller.signal }); }
    finally { clearTimeout(timer); if (networkAbortRef.current === controller) networkAbortRef.current = null; }
  }
  function retryCamera() {
    interruptFaceCheck(); setRecoveryCue(null); setCameraError(''); setAiError('');
    setCameraStatus('starting'); setAiStatus('loading'); setCameraRevision(n => n + 1);
  }
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const check = () => {
      if (!attemptRef.current.active) return;
      if (!attemptRef.current.healthy(performance.now(), cameraIsHealthy())) interruptFaceCheck('interrupted');
      else if (challengeStartedAtRef.current > 0 && performance.now() - challengeStartedAtRef.current > CHALLENGE_TIMEOUT_MS) interruptFaceCheck('timeout');
    };
    const timer = setInterval(check, 250);
    const hidden = () => { if (document.hidden && attemptRef.current.active) interruptFaceCheck('interrupted'); };
    document.addEventListener('visibilitychange', hidden);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', hidden); if (lightCanvasRef.current) lightCanvasRef.current.width = lightCanvasRef.current.height = 0; };
  }, []);

  useEffect(() => {
    let active = true;
    async function confirmSession() {
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      if (active) {
        setCheckingSession(false);
      }
    }
    confirmSession();
    return () => {
      active = false;
    };
  }, [navigation]);
  useEffect(() => {
    if (checkingSession || Platform.OS !== 'web') {
      return undefined;
    }
    let active = true;
    async function loadEnrollmentStatus() {
      try {
        setEnrollmentState('checking');
        setEnrollmentMessage('Checking secure face-enrolment status...');
        const token = await AsyncStorage.getItem('token');
        if (!token) {
          navigation.reset({
            index: 0,
            routes: [{
              name: 'Login'
            }]
          });
          return;
        }
        const response = await fetchFace(`${API}/api/me/face-enrollment`, {
          headers: {
            Authorization: `Bearer ${token}`
          }
        });
        const data = await response.json();
        if (!response.ok) {
          throw new Error(data?.error || 'Unable to read face-enrolment status.');
        }
        if (!active) {
          return;
        }
        setEnrollmentStatus(data);
        if (data.enrolled) {
          setEnrollmentState('already');
          setEnrollmentMessage('An encrypted face template is already enrolled for this voter.');
        } else if (!data.verified_voter) {
          setEnrollmentState('blocked');
          setEnrollmentMessage('Administrator voter verification is required before face enrolment.');
        } else if (!data.identity_reference_ready) {
          setEnrollmentState('blocked');
          setEnrollmentMessage('An administrator-approved identity photograph is required before face enrolment.');
        } else {
          setEnrollmentState('available');
          setEnrollmentMessage('The approved identity reference is ready. Complete liveness to match your live face before enrolment.');
        }
      } catch (error) {
        if (active) {
          setEnrollmentState('error');
          setEnrollmentMessage(error?.message || 'Unable to check face-enrolment status.');
        }
      }
    }
    loadEnrollmentStatus();
    return () => {
      active = false;
    };
  }, [checkingSession, navigation, cameraRevision]);
  useEffect(() => {
    if (Platform.OS !== 'web' || checkingSession || !guidanceFocused) {
      return undefined;
    }
    let cancelled = false;
    async function startWebCamera() {
      setCameraStatus('starting'); setCameraError('');
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error('This browser does not provide camera access.');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: selectedCameraId ? {
            deviceId: {
              exact: selectedCameraId
            },
            width: {
              ideal: 640
            },
            height: {
              ideal: 480
            }
          } : {
            facingMode: 'user',
            width: {
              ideal: 640
            },
            height: {
              ideal: 480
            }
          }
        });
        if (cancelled) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) {
          throw new Error('Camera preview could not be initialized.');
        }
        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;
        await video.play();
        const devices = await navigator.mediaDevices.enumerateDevices();
        const cameras = devices.filter(device => device.kind === 'videoinput');
        const activeTrack = stream.getVideoTracks()[0];
        const activeDeviceId = activeTrack?.getSettings?.().deviceId || '';
        if (!cancelled) {
          setCameraDevices(cameras);
          if (!selectedCameraId && activeDeviceId) {
            setSelectedCameraId(activeDeviceId);
          }
          setCameraStatus('ready');
          setLiveMessage(cameras.length > 1 ? 'Camera ready. Select the correct camera below before starting liveness.' : 'Camera ready. Waiting for the local AI model...');
        }
      } catch (error) {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraErrorCue(cameraFailure(error));
          setCameraError(error?.message || 'Unable to access the camera.');
        }
      }
    }
    startWebCamera();
    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
      streamRef.current = null;
    };
  }, [checkingSession, selectedCameraId, cameraRevision, guidanceFocused]);
  useEffect(() => {
    if (Platform.OS !== 'web' || checkingSession || !guidanceFocused) {
      return undefined;
    }
    let cancelled = false;
    async function loadFaceLandmarker() {
      try {
        setAiStatus('loading');
        setAiError('');
        const {
          FaceLandmarker,
          FilesetResolver
        } = await loadMediaPipeVisionModule();
        const origin = window.location.origin;
        const vision = await FilesetResolver.forVisionTasks(`${origin}/mediapipe/wasm`);
        const baseOptions = {
          modelAssetPath: `${origin}/models/face_landmarker.task`
        };
        let landmarker;
        try {
          landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              ...baseOptions,
              delegate: 'GPU'
            },
            runningMode: 'VIDEO',
            numFaces: 2,
            minFaceDetectionConfidence: 0.55,
            minFacePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
            outputFaceBlendshapes: true
          });
        } catch {
          landmarker = await FaceLandmarker.createFromOptions(vision, {
            baseOptions,
            runningMode: 'VIDEO',
            numFaces: 2,
            minFaceDetectionConfidence: 0.55,
            minFacePresenceConfidence: 0.55,
            minTrackingConfidence: 0.55,
            outputFaceBlendshapes: true
          });
        }
        if (cancelled) {
          landmarker?.close?.();
          return;
        }
        faceLandmarkerRef.current = landmarker;
        setAiStatus('ready');
      } catch (error) {
        if (!cancelled) {
          setAiStatus('error');
          setAiError(error?.message || 'Unable to load the local face-landmark model.');
        }
      }
    }
    loadFaceLandmarker();
    return () => {
      cancelled = true;
      if (faceLandmarkerRef.current) {
        faceLandmarkerRef.current.close?.();
        faceLandmarkerRef.current = null;
      }
    };
  }, [checkingSession, cameraRevision, guidanceFocused]);
  useEffect(() => {
    if (Platform.OS === 'web' && !started && !completed && cameraStatus === 'ready' && aiStatus === 'ready') {
      setLiveMessage('Camera and local AI are ready. Start the automatic liveness challenge.');
    }
  }, [cameraStatus, aiStatus, started, completed]);
  function continueToDashboard() {
    if (!attemptRef.current.healthy(performance.now(), cameraIsHealthy())) { interruptFaceCheck('interrupted'); return; }
    navigation.reset({
      index: 0,
      routes: [{
        name: 'Dashboard'
      }]
    });
  }
  function handleCameraSelection(deviceId) {
    if (!deviceId || deviceId === selectedCameraId) {
      return;
    }
    resetProgressRefs();
    setStarted(false);
    setCompleted(false);
    setPhase('position');
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage('Complete liveness again before comparing the newly selected camera face.');
    setCameraError('');
    setCameraStatus('starting');
    setLiveMessage('Switching camera...');
    setSelectedCameraId(deviceId);
  }
  function resetProgressRefs() {
    captureGenerationRef.current += 1;
    attemptRef.current.invalidate();
    networkAbortRef.current?.abort();
    lightCueRef.current = null;
    phaseRef.current = 'position';
    baselineSamplesRef.current = [];
    baselineYawRef.current = 0;
    positionFramesRef.current = 0;
    blinkOpenFramesRef.current = 0;
    blinkClosedFramesRef.current = 0;
    blinkReopenFramesRef.current = 0;
    blinkArmedRef.current = false;
    blinkSawClosedRef.current = false;
    firstTurnDirectionRef.current = 0;
    pendingTurnDirectionRef.current = 0;
    turnFramesRef.current = 0;
    centerFramesRef.current = 0;
    invalidFaceFramesRef.current = 0;
    challengeStartedAtRef.current = 0;
    lastProcessAtRef.current = 0;
    lastVideoTimeRef.current = -1;
  }
  function moveToPhase(nextPhase, message) {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
    setLiveMessage(message);
    turnFramesRef.current = 0;
    centerFramesRef.current = 0;
    pendingTurnDirectionRef.current = 0;
    invalidFaceFramesRef.current = 0;
  }
  function resetRunningChallenge(message) {
    resetProgressRefs();
    attemptRef.current.start(performance.now());
    challengeStartedAtRef.current = performance.now();
    setPhase('position');
    setLiveMessage(message);
  }
  function startAutomaticLiveness() {
    if (operationBusy || !cameraIsHealthy() || aiStatus !== 'ready' || !enrollmentStatus?.verified_voter || (!enrollmentStatus?.enrolled && !enrollmentStatus?.identity_reference_ready)) return;
    resetProgressRefs();
    attemptRef.current.start(performance.now());
    setRecoveryCue(null);
    setEnrollmentState(enrollmentStatus?.enrolled ? 'already' : 'available');
    challengeStartedAtRef.current = performance.now();
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage('Complete the liveness sequence before face comparison.');
    setCompleted(false);
    setPhase('position');
    setLiveMessage('Keep exactly one face centred, look straight ahead, and hold still for calibration.');
    setStarted(true);
  }
  function restartAutomaticLiveness() {
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage('Complete the liveness sequence before face comparison.');
    setStarted(false);
    setCompleted(false);
    resetProgressRefs();
    setPhase('position');
    setLiveMessage('Ready to run the stricter automatic liveness challenge again.');
  }
  async function ensureHumanFaceRes({
    forVerification = false
  } = {}) {
    if (humanRef.current) return humanRef.current;
    if (forVerification) {
      setVerificationState('preparing');
      setVerificationMessage('Loading face software…');
    } else {
      setEnrollmentState('preparing');
      setEnrollmentMessage('Loading face software…');
    }
    humanRef.current = await createFaceEngine();
    return humanRef.current;
  }
  async function enrollEncryptedFaceTemplate() {
    if (enrollmentInFlightRef.current || verificationInFlightRef.current || Platform.OS !== 'web') {
      return;
    }
    if (!completed) {
      setEnrollmentState('error');
      setEnrollmentMessage('Complete the automatic liveness challenge before face enrolment.');
      return;
    }
    if (enrollmentStatus?.enrolled) {
      setEnrollmentState('already');
      setEnrollmentMessage('An encrypted face template is already enrolled for this voter.');
      return;
    }
    if (enrollmentStatus && !enrollmentStatus.verified_voter) {
      setEnrollmentState('blocked');
      setEnrollmentMessage('Administrator voter verification is required before face enrolment.');
      return;
    }
    if (enrollmentStatus && !enrollmentStatus.identity_reference_ready) {
      setEnrollmentState('blocked');
      setEnrollmentMessage('An administrator-approved identity photograph is required before face enrolment.');
      return;
    }
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setEnrollmentState('error');
      setEnrollmentMessage('The live camera is not ready for identity-template generation.');
      return;
    }
    enrollmentInFlightRef.current = true;
    setOperationBusy(true);
    let embedding = null;
    let descriptor = null;
    let samples = null;
    const generation = captureGenerationRef.current;
    const stamp = attemptRef.current.stamp();
    let captureFrame = null;
    try {
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      const human = await ensureHumanFaceRes();
      if (!currentCapture(generation, stamp)) return;
      setEnrollmentState('processing');
      samples = await captureFaceSamples({
        human,
        video,
        onProgress: setEnrollmentMessage,
        isCancelled: () => !currentCapture(generation, stamp) || videoRef.current !== video || !video.srcObject,
        getFrame: () => {
          const timestamp = Math.max(performance.now(), lastProcessAtRef.current + 1);
          lastProcessAtRef.current = timestamp;
          return captureCenteredFace({
            video,
            landmarker: faceLandmarkerRef.current,
            timestamp
          });
        }
      });
      setEnrollmentMessage('Comparing three clear captures securely…');
      if (!currentCapture(generation, stamp)) return;
      const response = await fetchFace(`${API}/api/me/face-enrollment`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model_id: FACE_MODEL_ID,
          embeddings: samples
        })
      });
      const outcome = await resolveEnrollmentResponse(response, async () => {
        const statusResponse = await fetch(`${API}/api/me/face-enrollment`, {
          headers: {
            Authorization: `Bearer ${token}`
          },
          cache: 'no-store'
        });
        const status = await readFaceResponse(statusResponse);
        return status;
      });
      if (!currentCapture(generation, stamp)) return;
      setEnrollmentStatus(outcome.data);
      setEnrollmentState(outcome.already ? 'already' : 'success');
      setEnrollmentMessage(outcome.already ? 'The server confirmed that a face template is already enrolled.' : 'Encrypted face template enrolled successfully. The raw camera photograph was not uploaded or stored.');
    } catch (error) {
      if (!currentCapture(generation, stamp)) return;
      if (error?.status === 401) {
        await AsyncStorage.removeItem('token');
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
      }
      setEnrollmentState('error');
      setEnrollmentMessage(error?.message || 'Unable to enrol the encrypted face template.');
    } finally {
      clearFaceSamples(samples);
      if (captureFrame) {
        captureFrame.width = 0;
        captureFrame.height = 0;
      }
      if (descriptor) {
        descriptor.fill(0);
      }

      // Only descriptor is our buffer. Human may retain embedding internally.
      embedding = null;
      descriptor = null;
      enrollmentInFlightRef.current = false;
      setOperationBusy(false);
    }
  }
  async function verifyFaceAgainstEncryptedTemplate() {
    if (verificationInFlightRef.current || enrollmentInFlightRef.current || Platform.OS !== 'web') {
      return;
    }
    if (!completed) {
      setVerificationState('error');
      setVerificationMessage('Complete the automatic liveness challenge before face comparison.');
      return;
    }
    if (!enrollmentStatus?.enrolled) {
      setVerificationState('error');
      setVerificationMessage('No encrypted face template is enrolled for this voter.');
      return;
    }
    if (votingAuthorizationRequest && (!votingElection?.id || !votingCandidate?.id)) {
      setVerificationState('error');
      setVerificationMessage('Election or candidate information is missing. Return to the candidate list and try again.');
      return;
    }
    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setVerificationState('error');
      setVerificationMessage('The live camera is not ready for face comparison.');
      return;
    }
    verificationInFlightRef.current = true;
    setOperationBusy(true);
    let embedding = null;
    let descriptor = null;
    let samples = null;
    const generation = captureGenerationRef.current;
    const stamp = attemptRef.current.stamp();
    let captureFrame = null;
    try {
      const token = await AsyncStorage.getItem('token');
      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
        return;
      }
      const human = await ensureHumanFaceRes({
        forVerification: true
      });
      if (!currentCapture(generation, stamp)) return;
      setVerificationState('processing');
      samples = await captureFaceSamples({
        human,
        video,
        onProgress: setVerificationMessage,
        isCancelled: () => !currentCapture(generation, stamp) || videoRef.current !== video || !video.srcObject,
        getFrame: () => {
          const timestamp = Math.max(performance.now(), lastProcessAtRef.current + 1);
          lastProcessAtRef.current = timestamp;
          return captureCenteredFace({
            video,
            landmarker: faceLandmarkerRef.current,
            timestamp
          });
        }
      });
      setVerificationMessage('Comparing three clear captures securely…');
      if (!currentCapture(generation, stamp)) return;
      const response = await fetchFace(votingAuthorizationRequest ? `${API}/api/me/face-enrollment/verify-for-vote` : `${API}/api/me/face-enrollment/verify`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model_id: FACE_MODEL_ID,
          embeddings: samples,
          ...(votingAuthorizationRequest ? {
            election_id: votingElection?.id
          } : {})
        })
      });
      const data = await readFaceResponse(response);
      if (!currentCapture(generation, stamp)) return;
      setVerificationResult(data);
      if (data.face_signal_match === true) {
        setVerificationState('match');
        setVerificationMessage(votingAuthorizationRequest ? 'Voting-time identity verification passed. Returning to the protected vote review.' : 'Advisory face signal matched the encrypted enrolled template.');
        if (votingAuthorizationRequest) {
          if (!data.voting_authorization || !Number.isFinite(Number(data.expires_at)) || !votingElection || !votingCandidate) {
            throw new Error('The server did not return a valid voting permission.');
          }
          navigation.replace('ReviewVote', {
            election: votingElection,
            candidate: votingCandidate,
            votingAuthorization: data.voting_authorization,
            authorizationExpiresAt: Number(data.expires_at)
          });
          return;
        }
      } else {
        setVerificationState('no-match');
        setVerificationMessage('The face did not match this account. Keep your face visible, face the camera in even lighting, and retry. Ask your administrator for an identity review if this repeats. They can review your approved photos and reset an obsolete enrolment.');
      }
    } catch (error) {
      if (!currentCapture(generation, stamp)) return;
      if (error?.status === 401) {
        await AsyncStorage.removeItem('token');
        navigation.reset({
          index: 0,
          routes: [{
            name: 'Login'
          }]
        });
      }
      setVerificationState('error');
      setVerificationResult(null);
      setVerificationMessage(error?.message || 'Unable to compare the current face.');
    } finally {
      clearFaceSamples(samples);
      if (captureFrame) {
        captureFrame.width = 0;
        captureFrame.height = 0;
      }
      if (descriptor) {
        descriptor.fill(0);
      }

      // Only descriptor is our buffer. Human may retain embedding internally.
      embedding = null;
      descriptor = null;
      verificationInFlightRef.current = false;
      setOperationBusy(false);
    }
  }
  function processResult(result) {
    const now = performance.now();
    if (challengeStartedAtRef.current > 0 && now - challengeStartedAtRef.current > CHALLENGE_TIMEOUT_MS) {
      interruptFaceCheck('timeout');
      setLiveMessage('Liveness timed out. Keep your face ready and start the challenge again.');
      return;
    }
    const faces = result?.faceLandmarks || [];
    if (faces.length !== 1) {
      invalidFaceFramesRef.current += 1;
      positionFramesRef.current = 0;
      turnFramesRef.current = 0;
      centerFramesRef.current = 0;
      setLiveMessage(faces.length === 0 ? 'No face detected. Keep your full face inside the guide.' : 'More than one face detected. Only one person may be in view.');
      if (invalidFaceFramesRef.current >= FACE_LOSS_RESET_FRAMES) {
        resetRunningChallenge(faces.length === 0 ? 'Face was lost for too long. The sequence restarted from calibration.' : 'Multiple faces were detected. The sequence restarted from calibration.');
      }
      return;
    }
    const landmarks = faces[0];
    const metrics = getFaceMetrics(landmarks);
    if (!faceIsWellPositioned(metrics)) {
      invalidFaceFramesRef.current += 1;
      positionFramesRef.current = 0;
      turnFramesRef.current = 0;
      centerFramesRef.current = 0;
      setLiveMessage('Keep your full face centred inside the circle and at a comfortable distance.');
      if (invalidFaceFramesRef.current >= FACE_LOSS_RESET_FRAMES) {
        resetRunningChallenge('Your face left the valid guide area. The sequence restarted from calibration.');
      }
      return;
    }
    invalidFaceFramesRef.current = 0;
    const currentPhase = phaseRef.current;
    if (currentPhase === 'position') {
      if (!faceIsNeutralCandidate(metrics)) {
        positionFramesRef.current = 0;
        baselineSamplesRef.current = [];
        setLiveMessage('Look straight at the camera and move closer to the centre of the circle.');
        return;
      }
      baselineSamplesRef.current.push(metrics.yawProxy);
      if (baselineSamplesRef.current.length > POSITION_HOLD_FRAMES) {
        baselineSamplesRef.current.shift();
      }
      positionFramesRef.current += 1;
      setLiveMessage('One centred face detected. Hold still while SecureVote checks that your neutral position is stable...');
      if (positionFramesRef.current >= POSITION_HOLD_FRAMES) {
        const yawRange = Math.max(...baselineSamplesRef.current) - Math.min(...baselineSamplesRef.current);
        if (yawRange > POSITION_MAX_YAW_RANGE) {
          positionFramesRef.current = 0;
          baselineSamplesRef.current = [];
          setLiveMessage('Too much movement during calibration. Hold your head steady and look straight ahead.');
          return;
        }
        baselineYawRef.current = average(baselineSamplesRef.current);
        blinkOpenFramesRef.current = 0;
        blinkClosedFramesRef.current = 0;
        blinkReopenFramesRef.current = 0;
        blinkArmedRef.current = false;
        blinkSawClosedRef.current = false;
        moveToPhase('blink', 'Neutral position calibrated. Keep facing forward and blink both eyes.');
      }
      return;
    }
    const yawDelta = metrics.yawProxy - baselineYawRef.current;
    const blinkLeft = getBlendshapeScore(result, 0, 'eyeBlinkLeft');
    const blinkRight = getBlendshapeScore(result, 0, 'eyeBlinkRight');
    if (currentPhase === 'blink') {
      if (Math.abs(yawDelta) > CENTER_RETURN_THRESHOLD + 0.025) {
        blinkOpenFramesRef.current = 0;
        blinkClosedFramesRef.current = 0;
        blinkReopenFramesRef.current = 0;
        blinkArmedRef.current = false;
        blinkSawClosedRef.current = false;
        setLiveMessage('Keep looking straight at the camera while blinking.');
        return;
      }
      const eyesOpen = blinkLeft < BLINK_OPEN_THRESHOLD && blinkRight < BLINK_OPEN_THRESHOLD;
      const eyesClosed = blinkLeft > BLINK_CLOSED_THRESHOLD && blinkRight > BLINK_CLOSED_THRESHOLD;
      if (!blinkArmedRef.current) {
        if (eyesOpen) {
          blinkOpenFramesRef.current += 1;
        } else {
          blinkOpenFramesRef.current = 0;
        }
        if (blinkOpenFramesRef.current >= BLINK_OPEN_FRAMES) {
          blinkArmedRef.current = true;
        }
        setLiveMessage('Eyes are being tracked. Keep them open briefly, then blink both eyes.');
        return;
      }
      if (!blinkSawClosedRef.current) {
        if (eyesClosed) {
          blinkClosedFramesRef.current += 1;
        } else {
          blinkClosedFramesRef.current = 0;
        }
        if (blinkClosedFramesRef.current >= BLINK_CLOSED_FRAMES) {
          blinkSawClosedRef.current = true;
          blinkReopenFramesRef.current = 0;
        }
        setLiveMessage('Blink now: close both eyes naturally and reopen them.');
        return;
      }
      if (eyesOpen) {
        blinkReopenFramesRef.current += 1;
      } else {
        blinkReopenFramesRef.current = 0;
      }
      setLiveMessage('Blink closure detected. Reopen both eyes and keep looking at the camera.');
      if (blinkReopenFramesRef.current >= BLINK_REOPEN_FRAMES) {
        moveToPhase('turnOne', 'Complete blink detected automatically. Now turn your head to either side and hold briefly.');
      }
      return;
    }
    if (currentPhase === 'turnOne') {
      if (Math.abs(yawDelta) >= TURN_THRESHOLD) {
        const direction = Math.sign(yawDelta);
        if (pendingTurnDirectionRef.current === direction) {
          turnFramesRef.current += 1;
        } else {
          pendingTurnDirectionRef.current = direction;
          turnFramesRef.current = 1;
        }
      } else {
        turnFramesRef.current = 0;
        pendingTurnDirectionRef.current = 0;
      }
      setLiveMessage('Turn your head to either side and hold the position briefly.');
      if (turnFramesRef.current >= TURN_HOLD_FRAMES) {
        firstTurnDirectionRef.current = pendingTurnDirectionRef.current;
        moveToPhase('returnCenter', 'First head turn detected. Return to the centre and face the camera again.');
      }
      return;
    }
    if (currentPhase === 'returnCenter') {
      if (Math.abs(yawDelta) <= CENTER_RETURN_THRESHOLD) {
        centerFramesRef.current += 1;
      } else {
        centerFramesRef.current = 0;
      }
      setLiveMessage('Return to the neutral centre position and hold still.');
      if (centerFramesRef.current >= CENTER_HOLD_FRAMES) {
        moveToPhase('turnOpposite', 'Centre position confirmed. Now turn to the opposite side and hold briefly.');
      }
      return;
    }
    if (currentPhase === 'turnOpposite') {
      const firstDirection = firstTurnDirectionRef.current;
      const oppositeReached = firstDirection !== 0 && yawDelta * firstDirection <= -TURN_THRESHOLD;
      if (oppositeReached) {
        turnFramesRef.current += 1;
      } else {
        turnFramesRef.current = 0;
      }
      setLiveMessage('Turn to the opposite side and hold the position briefly.');
      if (turnFramesRef.current >= TURN_HOLD_FRAMES) {
        challengeStartedAtRef.current = 0;
        phaseRef.current = 'complete';
        setStarted(false);
        setCompleted(true);
        setLiveMessage('Liveness sequence passed. Return to the centre and face the camera before enrolment or comparison.');
      }
    }
  }
  useEffect(() => {
    if (Platform.OS !== 'web' || !guidanceFocused || cameraStatus !== 'ready' || aiStatus !== 'ready') {
      return undefined;
    }
    let cancelled = false;
    function renderLoop() {
      if (cancelled) {
        return;
      }
      const video = videoRef.current;
      const landmarker = faceLandmarkerRef.current;
      const now = performance.now();
      if (video && landmarker && video.readyState >= 2 && video.currentTime !== lastVideoTimeRef.current && now - lastProcessAtRef.current >= PROCESS_INTERVAL_MS) {
        lastVideoTimeRef.current = video.currentTime;
        lastProcessAtRef.current = now;
        try {
          const result = landmarker.detectForVideo(video, now);
          const faces=result?.faceLandmarks||[];
          const metrics = getFaceMetrics(faces[0]);
          if (faces.length === 1 && now-lightCheckedAtRef.current > 500) {
            lightCheckedAtRef.current = now;
            if (!lightCanvasRef.current) lightCanvasRef.current = document.createElement('canvas');
            lightCueRef.current = measureFaceLight(video, metrics, lightCanvasRef.current);
          }
          const direction = cameraDirection(metrics, faces.length, completed ? 'complete' : started ? phaseRef.current : 'position');
          setCameraDirectionKey(faces.length === 1 && lightCueRef.current ? lightCueRef.current : direction);
          if (attemptRef.current.active) {
            if (faces.length !== 1) {
              interruptFaceCheck(faces.length > 1 ? 'multiple' : 'interrupted');
            } else {
              attemptRef.current.observe(1, now);
              if (started && !completed) {
                if (lightCueRef.current) { positionFramesRef.current = 0; baselineSamplesRef.current = []; }
                else processResult(result);
              }
            }
          }
        } catch (error) {
          const frameError = error?.message || 'Unknown MediaPipe frame-processing error.';
          setLiveMessage(`AI frame error: ${frameError}`);
          if (attemptRef.current.active) interruptFaceCheck('failure');
        }
      }
      animationFrameRef.current = requestAnimationFrame(renderLoop);
    }
    animationFrameRef.current = requestAnimationFrame(renderLoop);
    return () => {
      cancelled = true;
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
    };
  }, [started, completed, cameraStatus, aiStatus,guidanceFocused]);
  useEffect(() => {
    if (!postOtpVerification || !completed || !enrollmentStatus?.enrolled || verificationState !== 'idle') {
      return;
    }
    verifyFaceAgainstEncryptedTemplate();
  }, [postOtpVerification, completed, enrollmentStatus?.enrolled, verificationState]);
  const readyToStart = Platform.OS === 'web' && !checkingSession && cameraStatus === 'ready' && aiStatus === 'ready';
  const identityReady = readyToStart && enrollmentStatus?.verified_voter && (enrollmentStatus?.enrolled || enrollmentStatus?.identity_reference_ready);
  const matched = verificationState === 'match';
  const comparisonFailed = verificationState === 'no-match' || verificationState === 'error' || enrollmentState === 'error';
  const hardwareError = cameraStatus === 'error' || aiStatus === 'error';
  let cue = cameraDirectionKey, action = null, actionKey = 'start';
  if (Platform.OS !== 'web') cue = 'native';
  else if (checkingSession || cameraStatus === 'starting' || aiStatus === 'loading' || enrollmentState === 'checking') cue = 'loading';
  else if (hardwareError) cue = cameraStatus === 'error' ? cameraErrorCue : 'modelError';
  else if (enrollmentState === 'blocked') cue = 'reference';
  else if (recoveryCue) cue = recoveryCue;
  else if (matched) cue = 'verified';
  else if (verificationState === 'no-match') cue = 'mismatch';
  else if (verificationState === 'error' || enrollmentState === 'error') cue = 'failure';
  else if (operationBusy) cue = captureCue(verificationInFlightRef.current ? verificationMessage : enrollmentMessage);
  else if (completed) cue = enrollmentState === 'success' ? 'enrolled' : 'complete';
  // Success is rendered only after a current, explicit server match.
  if (matched) { action = postOtpVerification ? continueToDashboard : () => navigation.goBack(); actionKey = postOtpVerification ? 'continue' : 'return'; }
  else if (!hardwareError && identityReady && !started && !operationBusy) {
    if (recoveryCue || comparisonFailed || !completed) { action = startAutomaticLiveness; actionKey = recoveryCue || comparisonFailed ? 'retry' : 'start'; }
    else if (!enrollmentStatus?.enrolled) { action = enrollEncryptedFaceTemplate; actionKey = 'enroll'; }
    else { action = verifyFaceAgainstEncryptedTemplate; actionKey = 'compare'; }
  }
  const diagnostics = [cameraError || aiError, enrollmentMessage, verificationMessage,
    verificationResult ? `Median similarity: ${verificationResult.similarity}; threshold: ${verificationResult.threshold}` : '',
    'Academic browser liveness; not server-attested anti-spoofing. Password, OTP and administrator voter verification remain separate checks.'].filter(Boolean).join('\n\n');
  return <GuidedFaceCheck navigation={navigation} videoRef={videoRef} cue={cue}
    progress={completedChecks({ phase, completed, matched })} matched={matched}
    ready={!!identityReady || matched} busy={operationBusy || checkingSession || cameraStatus === 'starting' || aiStatus === 'loading'}
    failed={!!recoveryCue || comparisonFailed || hardwareError} focused={guidanceFocused}
    action={action} actionKey={actionKey} onCancel={started || operationBusy ? () => interruptFaceCheck('interrupted') : null}
    onRetryCamera={hardwareError || enrollmentState === 'error' && !enrollmentStatus ? retryCamera : null}
    cameraDevices={cameraDevices} selectedCameraId={selectedCameraId} onCameraChange={handleCameraSelection}
    cameraDisabled={started || operationBusy} details={diagnostics}/>;
}
export default FaceEnrollmentScreen;
