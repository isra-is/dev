// FaceEnrollmentScreen.js
// SecureVote Step 3C.3 - automatic liveness + encrypted FaceRes enrolment

import React, {
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import {
  CameraView,
  useCameraPermissions,
} from 'expo-camera';

import { Ionicons } from '@expo/vector-icons';

async function loadMediaPipeVisionModule() {
  if (Platform.OS !== 'web') {
    throw new Error(
      'Automatic MediaPipe liveness is currently enabled for the web prototype only.'
    );
  }

  const moduleUrl =
    `${window.location.origin}/mediapipe/vision_bundle.mjs`;

  return import(
    /* @metro-ignore */
    moduleUrl
  );
}

import { API } from '../config/api';

const FACE_MODEL_ID =
  'SECUREVOTE_HUMAN_FACERES_V1';

const FACE_EMBEDDING_DIMENSIONS = 1024;
function loadHumanBrowserBundle() {
  if (Platform.OS !== 'web') {
    return Promise.reject(
      new Error(
        'FaceRes enrolment is currently enabled for the web prototype only.'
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
    const scriptId = 'securevote-human-browser-bundle';

    // No active loading promise exists, so remove any stale attempt.
    document.getElementById(scriptId)?.remove();

    const script = document.createElement('script');
    script.id = scriptId;
    script.src = new URL(
      '/human/human.js',
      window.location.origin
    ).href;
    script.async = true;

    let settled = false;
    let timer;

    const finish = (error) => {
      if (settled) return;
      settled = true;

      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;

      if (error) {
        script.remove();
        reject(error);
      } else {
        resolve(window.Human);
      }
    };

    script.onload = () => {
      if (!window.Human) {
        finish(
          new Error(
            'Human FaceRes loaded without exposing its browser API.'
          )
        );
        return;
      }

      finish();
    };

    script.onerror = () => {
      finish(
        new Error(
          'Face comparison software could not load. Check your connection and tap Retry face comparison.'
        )
      );
    };

    timer = setTimeout(() => {
      finish(
        new Error(
          'Face comparison software took too long to load. Tap Retry face comparison.'
        )
      );
    }, 60000);

    try {
      document.head.appendChild(script);
    } catch (error) {
      finish(error);
    }
  }).catch((error) => {
    humanBundlePromise = null;
    throw error;
  });

  return humanBundlePromise;
}
let humanBundlePromise = null;

function getHumanConstructor(namespace) {
  if (typeof namespace === 'function') {
    return namespace;
  }

  if (typeof namespace?.Human === 'function') {
    return namespace.Human;
  }

  if (typeof namespace?.default === 'function') {
    return namespace.default;
  }

  throw new Error(
    'Human FaceRes constructor was not found.'
  );
}

const colors = {
  background: '#F5F8FD',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleOrange: '#FFF8E8',
  orange: '#B54708',
  paleRed: '#FFF1F0',
  red: '#B42318',
};

const PHASES = [
  'position',
  'blink',
  'turnOne',
  'returnCenter',
  'turnOpposite',
];

const PHASE_COPY = {
  position: {
    step: 1,
    icon: 'person-circle-outline',
    title: 'Hold your face steady',
    detail:
      'Keep exactly one face centred inside the guide while SecureVote calibrates a stable neutral position.',
  },
  blink: {
    step: 2,
    icon: 'eye-outline',
    title: 'Blink both eyes',
    detail:
      'Keep looking forward. SecureVote requires an open-close-open blink sequence.',
  },
  turnOne: {
    step: 3,
    icon: 'swap-horizontal-outline',
    title: 'Turn your head to one side',
    detail:
      'Slowly turn your head to either side and hold briefly while keeping your face in the guide.',
  },
  returnCenter: {
    step: 4,
    icon: 'locate-outline',
    title: 'Return to the centre',
    detail:
      'Face the camera again and hold the neutral position before the final head turn.',
  },
  turnOpposite: {
    step: 5,
    icon: 'repeat-outline',
    title: 'Turn to the opposite side',
    detail:
      'Now turn across the centre to the opposite side and hold briefly.',
  },
};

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

  return (
    values.reduce((sum, value) => sum + value, 0) /
    values.length
  );
}

function getBlendshapeScore(result, faceIndex, name) {
  const categories =
    result?.faceBlendshapes?.[faceIndex]?.categories || [];

  const match = categories.find(
    (category) => category.categoryName === name
  );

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

  landmarks.forEach((point) => {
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
    const cheekCenter =
      (cheekA.x + cheekB.x) / 2;

    const cheekDistance = Math.max(
      0.001,
      Math.abs(cheekB.x - cheekA.x)
    );

    yawProxy =
      (nose.x - cheekCenter) /
      cheekDistance;
  }

  return {
    width,
    height,
    centerX,
    centerY,
    yawProxy,
  };
}

function faceIsWellPositioned(metrics) {
  if (!metrics) {
    return false;
  }

  return (
    metrics.width >= 0.20 &&
    metrics.width <= 0.68 &&
    metrics.height >= 0.26 &&
    metrics.height <= 0.86 &&
    metrics.centerX >= 0.32 &&
    metrics.centerX <= 0.68 &&
    metrics.centerY >= 0.22 &&
    metrics.centerY <= 0.78
  );
}

function faceIsNeutralCandidate(metrics) {
  if (!faceIsWellPositioned(metrics)) {
    return false;
  }

  return (
    metrics.centerX >= 0.37 &&
    metrics.centerX <= 0.63 &&
    metrics.centerY >= 0.27 &&
    metrics.centerY <= 0.73 &&
    Math.abs(metrics.yawProxy) <=
      NEUTRAL_YAW_LIMIT
  );
}

// Step 3E4: one local still is checked for pose, then used for the descriptor.
// This improves capture consistency; it is not server-verified liveness.
function captureCenteredFace({ video, landmarker, timestamp }) {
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
      throw new Error(faces.length === 0
        ? 'No face detected. Face the camera and try again.'
        : 'More than one face detected. Only one person may be in view.');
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
  if (descriptor.some(value => !Number.isFinite(value) || Math.abs(value) > 10) ||
      descriptor.reduce((sum, value) => sum + value * value, 0) < 1e-12) {
    descriptor.fill(0);
    throw new Error('The face template is invalid. Please refresh the page and try again.');
  }
  return descriptor;
}

async function readFaceResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(response.status === 401
      ? 'Your session has expired. Please sign in again.'
      : data?.error || 'The face request failed. Please try again.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function resolveEnrollmentResponse(response, refreshStatus) {
  if (response.status === 409) {
    // A conflict can mean a missing reference, not just an existing enrolment.
    const status = await refreshStatus();
    if (status?.enrolled === true) return { data: status, already: true };
  }
  const data = await readFaceResponse(response);
  if (data?.enrolled !== true) {
    throw new Error('Enrolment was not confirmed by the server. Refresh the page before retrying.');
  }
  return { data, already: false };
}

export default function FaceEnrollmentScreen({
  navigation,
  route,
}) {
  const postOtpVerification =
    route?.params?.postOtpVerification ===
    true;
  const votingAuthorizationRequest =
    route?.params?.votingAuthorizationRequest === true;
  const votingElection = route?.params?.election || null;
  const votingCandidate = route?.params?.candidate || null;
  const [nativePermission, requestNativePermission] =
    useCameraPermissions();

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

  const [checkingSession, setCheckingSession] =
    useState(true);

  const [cameraStatus, setCameraStatus] =
    useState(
      Platform.OS === 'web'
        ? 'starting'
        : 'native'
    );

  const [cameraError, setCameraError] =
    useState('');

  const [cameraDevices, setCameraDevices] =
    useState([]);

  const [selectedCameraId, setSelectedCameraId] =
    useState('');

  const [aiStatus, setAiStatus] =
    useState(
      Platform.OS === 'web'
        ? 'loading'
        : 'unsupported'
    );

  const [aiError, setAiError] = useState('');
  const [started, setStarted] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [phase, setPhase] = useState('position');
  const [liveMessage, setLiveMessage] = useState(
    'Preparing the camera and local AI model...'
  );

  const [
    enrollmentStatus,
    setEnrollmentStatus,
  ] = useState(null);

  const [
    enrollmentState,
    setEnrollmentState,
  ] = useState('checking');

  const [
    enrollmentMessage,
    setEnrollmentMessage,
  ] = useState(
    'Checking secure face-enrolment status...'
  );

  const [
    verificationState,
    setVerificationState,
  ] = useState('idle');

  const [
    verificationMessage,
    setVerificationMessage,
  ] = useState(
    'After liveness passes, compare the current face with the encrypted enrolled template.'
  );

  const [
    verificationResult,
    setVerificationResult,
  ] = useState(null);

  useEffect(() => {
    let active = true;

    async function confirmSession() {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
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
    if (
      checkingSession ||
      Platform.OS !== 'web'
    ) {
      return undefined;
    }

    let active = true;

    async function loadEnrollmentStatus() {
      try {
        setEnrollmentState('checking');
        setEnrollmentMessage(
          'Checking secure face-enrolment status...'
        );

        const token =
          await AsyncStorage.getItem('token');

        if (!token) {
          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });
          return;
        }

        const response = await fetch(
          `${API}/api/me/face-enrollment`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data?.error ||
              'Unable to read face-enrolment status.'
          );
        }

        if (!active) {
          return;
        }

        setEnrollmentStatus(data);

        if (data.enrolled) {
          setEnrollmentState('already');
          setEnrollmentMessage(
            'An encrypted face template is already enrolled for this voter.'
          );
        } else if (!data.verified_voter) {
          setEnrollmentState('blocked');
          setEnrollmentMessage(
            'Administrator voter verification is required before face enrolment.'
          );
        } else if (!data.identity_reference_ready) {
          setEnrollmentState('blocked');
          setEnrollmentMessage(
            'An administrator-approved identity photograph is required before face enrolment.'
          );
        } else {
          setEnrollmentState('available');
          setEnrollmentMessage(
            'The approved identity reference is ready. Complete liveness to match your live face before enrolment.'
          );
        }
      } catch (error) {
        if (active) {
          setEnrollmentState('error');
          setEnrollmentMessage(
            error?.message ||
              'Unable to check face-enrolment status.'
          );
        }
      }
    }

    loadEnrollmentStatus();

    return () => {
      active = false;
    };
  }, [
    checkingSession,
    navigation,
  ]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      checkingSession
    ) {
      return undefined;
    }

    let cancelled = false;

    async function startWebCamera() {
      try {
        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error(
            'This browser does not provide camera access.'
          );
        }

        const stream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: selectedCameraId
              ? {
                  deviceId: {
                    exact: selectedCameraId,
                  },
                  width: { ideal: 640 },
                  height: { ideal: 480 },
                }
              : {
                  facingMode: 'user',
                  width: { ideal: 640 },
                  height: { ideal: 480 },
                },
          });

        if (cancelled) {
          stream.getTracks().forEach(
            (track) => track.stop()
          );
          return;
        }

        streamRef.current = stream;

        const video = videoRef.current;

        if (!video) {
          throw new Error(
            'Camera preview could not be initialized.'
          );
        }

        video.srcObject = stream;
        video.muted = true;
        video.playsInline = true;

        await video.play();

        const devices =
          await navigator.mediaDevices.enumerateDevices();

        const cameras = devices.filter(
          (device) => device.kind === 'videoinput'
        );

        const activeTrack =
          stream.getVideoTracks()[0];

        const activeDeviceId =
          activeTrack?.getSettings?.().deviceId || '';

        if (!cancelled) {
          setCameraDevices(cameras);

          if (
            !selectedCameraId &&
            activeDeviceId
          ) {
            setSelectedCameraId(
              activeDeviceId
            );
          }

          setCameraStatus('ready');
          setLiveMessage(
            cameras.length > 1
              ? 'Camera ready. Select the correct camera below before starting liveness.'
              : 'Camera ready. Waiting for the local AI model...'
          );
        }
      } catch (error) {
        if (!cancelled) {
          setCameraStatus('error');
          setCameraError(
            error?.message ||
              'Unable to access the camera.'
          );
        }
      }
    }

    startWebCamera();

    return () => {
      cancelled = true;

      if (streamRef.current) {
        streamRef.current
          .getTracks()
          .forEach((track) => track.stop());
      }

      streamRef.current = null;
    };
  }, [
    checkingSession,
    selectedCameraId,
  ]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      checkingSession
    ) {
      return undefined;
    }

    let cancelled = false;

    async function loadFaceLandmarker() {
      try {
        setAiStatus('loading');
        setAiError('');

        const {
          FaceLandmarker,
          FilesetResolver,
        } =
          await loadMediaPipeVisionModule();

        const origin = window.location.origin;

        const vision =
          await FilesetResolver.forVisionTasks(
            `${origin}/mediapipe/wasm`
          );

        const baseOptions = {
          modelAssetPath:
            `${origin}/models/face_landmarker.task`,
        };

        let landmarker;

        try {
          landmarker =
            await FaceLandmarker.createFromOptions(
              vision,
              {
                baseOptions: {
                  ...baseOptions,
                  delegate: 'GPU',
                },
                runningMode: 'VIDEO',
                numFaces: 2,
                minFaceDetectionConfidence: 0.55,
                minFacePresenceConfidence: 0.55,
                minTrackingConfidence: 0.55,
                outputFaceBlendshapes: true,
              }
            );
        } catch {
          landmarker =
            await FaceLandmarker.createFromOptions(
              vision,
              {
                baseOptions,
                runningMode: 'VIDEO',
                numFaces: 2,
                minFaceDetectionConfidence: 0.55,
                minFacePresenceConfidence: 0.55,
                minTrackingConfidence: 0.55,
                outputFaceBlendshapes: true,
              }
            );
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
          setAiError(
            error?.message ||
              'Unable to load the local face-landmark model.'
          );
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
  }, [checkingSession]);

  useEffect(() => {
    if (
      Platform.OS === 'web' &&
      !started &&
      !completed &&
      cameraStatus === 'ready' &&
      aiStatus === 'ready'
    ) {
      setLiveMessage(
        'Camera and local AI are ready. Start the automatic liveness challenge.'
      );
    }
  }, [
    cameraStatus,
    aiStatus,
    started,
    completed,
  ]);

  function continueToDashboard() {
    navigation.reset({
      index: 0,
      routes: [
        {
          name: 'Dashboard',
        },
      ],
    });
  }

  function handleCameraSelection(deviceId) {
    if (
      !deviceId ||
      deviceId === selectedCameraId
    ) {
      return;
    }

    resetProgressRefs();
    setStarted(false);
    setCompleted(false);
    setPhase('position');
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage(
      'Complete liveness again before comparing the newly selected camera face.'
    );
    setCameraError('');
    setCameraStatus('starting');
    setLiveMessage(
      'Switching camera...'
    );
    setSelectedCameraId(deviceId);
  }

  function resetProgressRefs() {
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
    challengeStartedAtRef.current =
      performance.now();
    setPhase('position');
    setLiveMessage(message);
  }

  function startAutomaticLiveness() {
    resetProgressRefs();
    challengeStartedAtRef.current =
      performance.now();

    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage(
      'Complete the liveness sequence before face comparison.'
    );
    setCompleted(false);
    setPhase('position');
    setLiveMessage(
      'Keep exactly one face centred, look straight ahead, and hold still for calibration.'
    );
    setStarted(true);
  }

  function restartAutomaticLiveness() {
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage(
      'Complete the liveness sequence before face comparison.'
    );
    setStarted(false);
    setCompleted(false);
    resetProgressRefs();
    setPhase('position');
    setLiveMessage(
      'Ready to run the stricter automatic liveness challenge again.'
    );
  }

  async function ensureHumanFaceRes({
    forVerification = false,
  } = {}) {
    if (humanRef.current) {
      return humanRef.current;
    }

    if (forVerification) {
      setVerificationState('preparing');
      setVerificationMessage(
        'Loading the local Human FaceRes identity model...'
      );
    } else {
      setEnrollmentState('preparing');
      setEnrollmentMessage(
        'Loading the local Human FaceRes identity model...'
      );
    }

    const namespace =
      await loadHumanBrowserBundle();

    const HumanConstructor =
      getHumanConstructor(namespace);

    const origin = window.location.origin;

    const human = new HumanConstructor({
      backend: 'webgl',
      debug: false,
      warmup: 'none',
      cacheModels: true,
      // Cache model downloads, never results from previous camera frames.
      cacheSensitivity: 0,
      modelBasePath:
        `${origin}/human-models/`,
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
        iris: {
          enabled: false,
        },
        description: {
          enabled: true,
          modelPath: 'faceres.json',
          skipFrames: 0,
          skipTime: 0,
        },
        emotion: {
          enabled: false,
        },
        antispoof: {
          enabled: false,
        },
        liveness: {
          enabled: false,
        },
      },
      body: {
        enabled: false,
      },
      hand: {
        enabled: false,
      },
      object: {
        enabled: false,
      },
      gesture: {
        enabled: false,
      },
      segmentation: {
        enabled: false,
      },
    });

    await human.load();

    humanRef.current = human;

    return human;
  }

  async function enrollEncryptedFaceTemplate() {
    if (
      enrollmentInFlightRef.current || verificationInFlightRef.current ||
      Platform.OS !== 'web'
    ) {
      return;
    }

    if (!completed) {
      setEnrollmentState('error');
      setEnrollmentMessage(
        'Complete the automatic liveness challenge before face enrolment.'
      );
      return;
    }

    if (enrollmentStatus?.enrolled) {
      setEnrollmentState('already');
      setEnrollmentMessage(
        'An encrypted face template is already enrolled for this voter.'
      );
      return;
    }

    if (
      enrollmentStatus &&
      !enrollmentStatus.verified_voter
    ) {
      setEnrollmentState('blocked');
      setEnrollmentMessage(
        'Administrator voter verification is required before face enrolment.'
      );
      return;
    }

    if (
      enrollmentStatus &&
      !enrollmentStatus.identity_reference_ready
    ) {
      setEnrollmentState('blocked');
      setEnrollmentMessage(
        'An administrator-approved identity photograph is required before face enrolment.'
      );
      return;
    }

    const video = videoRef.current;

    if (
      !video ||
      video.readyState < 2
    ) {
      setEnrollmentState('error');
      setEnrollmentMessage(
        'The live camera is not ready for identity-template generation.'
      );
      return;
    }

    enrollmentInFlightRef.current = true;

    let embedding = null;
    let descriptor = null;
    let captureFrame = null;

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
        return;
      }

      const human =
        await ensureHumanFaceRes();

      setEnrollmentState('processing');
      setEnrollmentMessage(
        'Generating a temporary 1024-value FaceRes identity descriptor locally...'
      );

      const timestamp = Math.max(performance.now(), lastProcessAtRef.current + 1);
      lastProcessAtRef.current = timestamp;
      captureFrame = captureCenteredFace({ video, landmarker: faceLandmarkerRef.current, timestamp });
      const result = await human.detect(captureFrame);

      const faces =
        Array.isArray(result?.face)
          ? result.face
          : [];

      if (faces.length !== 1) {
        throw new Error(
          faces.length === 0
            ? 'No valid face was detected for identity-template generation.'
            : 'More than one face was detected. Only one voter may be visible.'
        );
      }

      embedding = faces[0]?.embedding;

      if (!Array.isArray(embedding)) {
        throw new Error(
          'Human FaceRes did not return an identity embedding.'
        );
      }

      descriptor = copyFaceDescriptor(embedding);

      if (
        descriptor.length !==
        FACE_EMBEDDING_DIMENSIONS
      ) {
        throw new Error(
          `FaceRes returned ${descriptor.length} values; SecureVote requires ${FACE_EMBEDDING_DIMENSIONS}.`
        );
      }

      if (
        descriptor.some(
          (value) =>
            !Number.isFinite(value) ||
            Math.abs(value) > 10
        )
      ) {
        throw new Error(
          'The generated FaceRes identity descriptor contains an invalid value.'
        );
      }

      setEnrollmentMessage(
        'Sending only the temporary FaceRes descriptor to the protected SecureVote backend for encryption...'
      );

      const response = await fetch(
        `${API}/api/me/face-enrollment`,
        {
          method: 'POST',
          headers: {
            Authorization:
              `Bearer ${token}`,
            'Content-Type':
              'application/json',
          },
          body: JSON.stringify({
            model_id: FACE_MODEL_ID,
            embedding: descriptor,
          }),
        }
      );

      const outcome = await resolveEnrollmentResponse(response, async () => {
        const statusResponse = await fetch(`${API}/api/me/face-enrollment`, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        const status = await readFaceResponse(statusResponse);
        setEnrollmentStatus(status);
        return status;
      });
      setEnrollmentStatus(outcome.data);
      setEnrollmentState(outcome.already ? 'already' : 'success');
      setEnrollmentMessage(
        outcome.already
          ? 'The server confirmed that a face template is already enrolled.'
          : 'Encrypted face template enrolled successfully. The raw camera photograph was not uploaded or stored.'
      );
    } catch (error) {
      if (error?.status === 401) {
        await AsyncStorage.removeItem('token');
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
      setEnrollmentState('error');
      setEnrollmentMessage(
        error?.message ||
          'Unable to enrol the encrypted face template.'
      );
    } finally {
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
    }
  }

  async function verifyFaceAgainstEncryptedTemplate() {
    if (
      verificationInFlightRef.current || enrollmentInFlightRef.current ||
      Platform.OS !== 'web'
    ) {
      return;
    }

    if (!completed) {
      setVerificationState('error');
      setVerificationMessage(
        'Complete the automatic liveness challenge before face comparison.'
      );
      return;
    }

    if (!enrollmentStatus?.enrolled) {
      setVerificationState('error');
      setVerificationMessage(
        'No encrypted face template is enrolled for this voter.'
      );
      return;
    }

    if (
      votingAuthorizationRequest &&
      (!votingElection?.id || !votingCandidate?.id)
    ) {
      setVerificationState('error');
      setVerificationMessage(
        'Election or candidate information is missing. Return to the candidate list and try again.'
      );
      return;
    }

    const video = videoRef.current;

    if (!video || video.readyState < 2) {
      setVerificationState('error');
      setVerificationMessage(
        'The live camera is not ready for face comparison.'
      );
      return;
    }

    verificationInFlightRef.current = true;

    let embedding = null;
    let descriptor = null;
    let captureFrame = null;

    try {
      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });
        return;
      }

      const human =
        await ensureHumanFaceRes({
          forVerification: true,
        });

            setVerificationState('processing');

      for (let seconds = 3; seconds > 0; seconds -= 1) {
        setVerificationMessage(
          `Look straight at the camera and keep your face centred. Capturing in ${seconds}...`
        );

        await new Promise((resolve) => setTimeout(resolve, 1000));
      }

      setVerificationMessage('Checking your current face...');

      const timestamp = Math.max(performance.now(), lastProcessAtRef.current + 1);
      lastProcessAtRef.current = timestamp;
      captureFrame = captureCenteredFace({ video, landmarker: faceLandmarkerRef.current, timestamp });
      const result = await human.detect(captureFrame);

      const faces =
        Array.isArray(result?.face)
          ? result.face
          : [];

      if (faces.length !== 1) {
        throw new Error(
          faces.length === 0
            ? 'No valid current face was detected for comparison.'
            : 'More than one face was detected. Only one voter may be visible.'
        );
      }

      embedding = faces[0]?.embedding;

      if (!Array.isArray(embedding)) {
        throw new Error(
          'Human FaceRes did not return a current identity embedding.'
        );
      }

      descriptor = copyFaceDescriptor(embedding);

      if (
        descriptor.length !==
        FACE_EMBEDDING_DIMENSIONS
      ) {
        throw new Error(
          `FaceRes returned ${descriptor.length} values; SecureVote requires ${FACE_EMBEDDING_DIMENSIONS}.`
        );
      }

      if (
        descriptor.some(
          (value) =>
            !Number.isFinite(value) ||
            Math.abs(value) > 10
        )
      ) {
        throw new Error(
          'The current FaceRes descriptor contains an invalid value.'
        );
      }

      setVerificationMessage(
        'Comparing the temporary descriptor with the encrypted enrolled template...'
      );

      const response = await fetch(
        votingAuthorizationRequest
          ? `${API}/api/me/face-enrollment/verify-for-vote`
          : `${API}/api/me/face-enrollment/verify`,
        {
          method: 'POST',
          headers: {
            Authorization:
              `Bearer ${token}`,
            'Content-Type':
              'application/json',
          },
          body: JSON.stringify({
            model_id: FACE_MODEL_ID,
            embedding: descriptor,
            ...(votingAuthorizationRequest
              ? { election_id: votingElection?.id }
              : {}),
          }),
        }
      );

      const data = await readFaceResponse(response);

      setVerificationResult(data);

      if (data.face_signal_match) {
        setVerificationState('match');
        setVerificationMessage(
          votingAuthorizationRequest
            ? 'Voting-time identity verification passed. Returning to the protected vote review.'
            : 'Advisory face signal matched the encrypted enrolled template.'
        );

        if (votingAuthorizationRequest) {
          if (
            !data.voting_authorization ||
            !Number.isFinite(Number(data.expires_at)) ||
            !votingElection ||
            !votingCandidate
          ) {
            throw new Error(
              'The server did not return a valid voting permission.'
            );
          }

          navigation.replace('ReviewVote', {
            election: votingElection,
            candidate: votingCandidate,
            votingAuthorization: data.voting_authorization,
            authorizationExpiresAt: Number(data.expires_at),
          });
          return;
        }
      } else {
        setVerificationState('no-match');
        setVerificationMessage(
          'The face did not match this account. Keep your face visible, face the camera in even lighting, and retry. Repeated failures need administrator review; do not replace the reference just to make a test pass.'
        );
      }
    } catch (error) {
      if (error?.status === 401) {
        await AsyncStorage.removeItem('token');
        navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
      }
      setVerificationState('error');
      setVerificationResult(null);
      setVerificationMessage(
        error?.message ||
          'Unable to compare the current face.'
      );
    } finally {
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
    }
  }
  function processResult(result) {
    const now = performance.now();

    if (
      challengeStartedAtRef.current > 0 &&
      now - challengeStartedAtRef.current >
        CHALLENGE_TIMEOUT_MS
    ) {
      resetProgressRefs();
      setStarted(false);
      setPhase('position');
      setLiveMessage(
        'Liveness timed out. Keep your face ready and start the challenge again.'
      );
      return;
    }

    const faces = result?.faceLandmarks || [];

    if (faces.length !== 1) {
      invalidFaceFramesRef.current += 1;
      positionFramesRef.current = 0;
      turnFramesRef.current = 0;
      centerFramesRef.current = 0;

      setLiveMessage(
        faces.length === 0
          ? 'No face detected. Keep your full face inside the guide.'
          : 'More than one face detected. Only one person may be in view.'
      );

      if (
        invalidFaceFramesRef.current >=
        FACE_LOSS_RESET_FRAMES
      ) {
        resetRunningChallenge(
          faces.length === 0
            ? 'Face was lost for too long. The sequence restarted from calibration.'
            : 'Multiple faces were detected. The sequence restarted from calibration.'
        );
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

      setLiveMessage(
        'Keep your full face centred inside the oval and at a comfortable distance.'
      );

      if (
        invalidFaceFramesRef.current >=
        FACE_LOSS_RESET_FRAMES
      ) {
        resetRunningChallenge(
          'Your face left the valid guide area. The sequence restarted from calibration.'
        );
      }

      return;
    }

    invalidFaceFramesRef.current = 0;

    const currentPhase = phaseRef.current;

    if (currentPhase === 'position') {
      if (!faceIsNeutralCandidate(metrics)) {
        positionFramesRef.current = 0;
        baselineSamplesRef.current = [];

        setLiveMessage(
          'Look straight at the camera and move closer to the centre of the oval.'
        );

        return;
      }

      baselineSamplesRef.current.push(
        metrics.yawProxy
      );

      if (
        baselineSamplesRef.current.length >
        POSITION_HOLD_FRAMES
      ) {
        baselineSamplesRef.current.shift();
      }

      positionFramesRef.current += 1;

      setLiveMessage(
        'One centred face detected. Hold still while SecureVote checks that your neutral position is stable...'
      );

      if (
        positionFramesRef.current >=
        POSITION_HOLD_FRAMES
      ) {
        const yawRange =
          Math.max(
            ...baselineSamplesRef.current
          ) -
          Math.min(
            ...baselineSamplesRef.current
          );

        if (
          yawRange >
          POSITION_MAX_YAW_RANGE
        ) {
          positionFramesRef.current = 0;
          baselineSamplesRef.current = [];

          setLiveMessage(
            'Too much movement during calibration. Hold your head steady and look straight ahead.'
          );

          return;
        }

        baselineYawRef.current = average(
          baselineSamplesRef.current
        );

        blinkOpenFramesRef.current = 0;
        blinkClosedFramesRef.current = 0;
        blinkReopenFramesRef.current = 0;
        blinkArmedRef.current = false;
        blinkSawClosedRef.current = false;

        moveToPhase(
          'blink',
          'Neutral position calibrated. Keep facing forward and blink both eyes.'
        );
      }

      return;
    }

    const yawDelta =
      metrics.yawProxy -
      baselineYawRef.current;

    const blinkLeft = getBlendshapeScore(
      result,
      0,
      'eyeBlinkLeft'
    );

    const blinkRight = getBlendshapeScore(
      result,
      0,
      'eyeBlinkRight'
    );

    if (currentPhase === 'blink') {
      if (
        Math.abs(yawDelta) >
        CENTER_RETURN_THRESHOLD + 0.025
      ) {
        blinkOpenFramesRef.current = 0;
        blinkClosedFramesRef.current = 0;
        blinkReopenFramesRef.current = 0;
        blinkArmedRef.current = false;
        blinkSawClosedRef.current = false;

        setLiveMessage(
          'Keep looking straight at the camera while blinking.'
        );

        return;
      }

      const eyesOpen =
        blinkLeft <
          BLINK_OPEN_THRESHOLD &&
        blinkRight <
          BLINK_OPEN_THRESHOLD;

      const eyesClosed =
        blinkLeft >
          BLINK_CLOSED_THRESHOLD &&
        blinkRight >
          BLINK_CLOSED_THRESHOLD;

      if (!blinkArmedRef.current) {
        if (eyesOpen) {
          blinkOpenFramesRef.current += 1;
        } else {
          blinkOpenFramesRef.current = 0;
        }

        if (
          blinkOpenFramesRef.current >=
          BLINK_OPEN_FRAMES
        ) {
          blinkArmedRef.current = true;
        }

        setLiveMessage(
          'Eyes are being tracked. Keep them open briefly, then blink both eyes.'
        );

        return;
      }

      if (!blinkSawClosedRef.current) {
        if (eyesClosed) {
          blinkClosedFramesRef.current += 1;
        } else {
          blinkClosedFramesRef.current = 0;
        }

        if (
          blinkClosedFramesRef.current >=
          BLINK_CLOSED_FRAMES
        ) {
          blinkSawClosedRef.current = true;
          blinkReopenFramesRef.current = 0;
        }

        setLiveMessage(
          'Blink now: close both eyes naturally and reopen them.'
        );

        return;
      }

      if (eyesOpen) {
        blinkReopenFramesRef.current += 1;
      } else {
        blinkReopenFramesRef.current = 0;
      }

      setLiveMessage(
        'Blink closure detected. Reopen both eyes and keep looking at the camera.'
      );

      if (
        blinkReopenFramesRef.current >=
        BLINK_REOPEN_FRAMES
      ) {
        moveToPhase(
          'turnOne',
          'Complete blink detected automatically. Now turn your head to either side and hold briefly.'
        );
      }

      return;
    }

    if (currentPhase === 'turnOne') {
      if (
        Math.abs(yawDelta) >=
        TURN_THRESHOLD
      ) {
        const direction =
          Math.sign(yawDelta);

        if (
          pendingTurnDirectionRef.current ===
          direction
        ) {
          turnFramesRef.current += 1;
        } else {
          pendingTurnDirectionRef.current =
            direction;
          turnFramesRef.current = 1;
        }
      } else {
        turnFramesRef.current = 0;
        pendingTurnDirectionRef.current = 0;
      }

      setLiveMessage(
        'Turn your head to either side and hold the position briefly.'
      );

      if (
        turnFramesRef.current >=
        TURN_HOLD_FRAMES
      ) {
        firstTurnDirectionRef.current =
          pendingTurnDirectionRef.current;

        moveToPhase(
          'returnCenter',
          'First head turn detected. Return to the centre and face the camera again.'
        );
      }

      return;
    }

    if (currentPhase === 'returnCenter') {
      if (
        Math.abs(yawDelta) <=
        CENTER_RETURN_THRESHOLD
      ) {
        centerFramesRef.current += 1;
      } else {
        centerFramesRef.current = 0;
      }

      setLiveMessage(
        'Return to the neutral centre position and hold still.'
      );

      if (
        centerFramesRef.current >=
        CENTER_HOLD_FRAMES
      ) {
        moveToPhase(
          'turnOpposite',
          'Centre position confirmed. Now turn to the opposite side and hold briefly.'
        );
      }

      return;
    }

    if (currentPhase === 'turnOpposite') {
      const firstDirection =
        firstTurnDirectionRef.current;

      const oppositeReached =
        firstDirection !== 0 &&
        yawDelta * firstDirection <=
          -TURN_THRESHOLD;

      if (oppositeReached) {
        turnFramesRef.current += 1;
      } else {
        turnFramesRef.current = 0;
      }

      setLiveMessage(
        'Turn to the opposite side and hold the position briefly.'
      );

      if (
        turnFramesRef.current >=
        TURN_HOLD_FRAMES
      ) {
        challengeStartedAtRef.current = 0;
        phaseRef.current = 'complete';
        setStarted(false);
        setCompleted(true);
        setLiveMessage(
          'Liveness sequence passed. Return to the centre and face the camera before enrolment or comparison.'
        );
      }
    }
  }

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      !started ||
      completed ||
      cameraStatus !== 'ready' ||
      aiStatus !== 'ready'
    ) {
      return undefined;
    }

    let cancelled = false;

    function renderLoop() {
      if (cancelled) {
        return;
      }

      const video = videoRef.current;
      const landmarker =
        faceLandmarkerRef.current;

      const now = performance.now();

      if (
        video &&
        landmarker &&
        video.readyState >= 2 &&
        video.currentTime !==
          lastVideoTimeRef.current &&
        now - lastProcessAtRef.current >=
          PROCESS_INTERVAL_MS
      ) {
        lastVideoTimeRef.current =
          video.currentTime;
        lastProcessAtRef.current = now;

        try {
          const result =
            landmarker.detectForVideo(
              video,
              now
            );

          processResult(result);
        } catch (error) {
          const frameError =
            error?.message ||
            'Unknown MediaPipe frame-processing error.';

          setLiveMessage(
            `AI frame error: ${frameError}`
          );
        }
      }

      animationFrameRef.current =
        requestAnimationFrame(renderLoop);
    }

    animationFrameRef.current =
      requestAnimationFrame(renderLoop);

    return () => {
      cancelled = true;

      if (animationFrameRef.current) {
        cancelAnimationFrame(
          animationFrameRef.current
        );
      }
    };
  }, [
    started,
    completed,
    cameraStatus,
    aiStatus,
  ]);

  useEffect(() => {
    if (
      !postOtpVerification ||
      !completed ||
      !enrollmentStatus?.enrolled ||
      verificationState !== 'idle'
    ) {
      return;
    }

    verifyFaceAgainstEncryptedTemplate();
  }, [
    postOtpVerification,
    completed,
    enrollmentStatus?.enrolled,
    verificationState,
  ]);

  function showPrivacyInfo() {
    Alert.alert(
      'Face privacy',
      [
        'Automatic liveness is processed locally in the browser for this prototype.',
        '',
        'After liveness passes, Human FaceRes can generate a temporary 1024-value identity descriptor in browser memory.',
        '',
        'Only that descriptor is sent to the protected backend after you choose to enrol it. Raw camera photographs are not uploaded or stored.',
        '',
        'Before first enrolment, the backend compares the live template with the administrator-approved encrypted identity reference.',
        '',
        'The backend then normalizes and encrypts the enrolled template with AES-256-GCM.',
      ].join('\n')
    );
  }

  if (checkingSession) {
    return (
      <SafeAreaView
        style={styles.loadingContainer}
      >
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          Checking secure voter session...
        </Text>
      </SafeAreaView>
    );
  }

  if (
    Platform.OS !== 'web' &&
    nativePermission &&
    !nativePermission.granted
  ) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.permissionContent}>
          <Ionicons
            name="camera-outline"
            size={46}
            color={colors.primary}
          />

          <Text style={styles.permissionTitle}>
            Camera permission required
          </Text>

          <Text style={styles.permissionText}>
            SecureVote needs camera access for the
            face-security prototype.
          </Text>

          <Pressable
            style={styles.primaryButton}
            onPress={requestNativePermission}
          >
            <Text style={styles.primaryButtonText}>
              Allow camera
            </Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  const phaseCopy =
    PHASE_COPY[phase] || PHASE_COPY.position;

  const readyToStart =
    Platform.OS === 'web' &&
    cameraStatus === 'ready' &&
    aiStatus === 'ready';

  const identityReadyToStart =
    readyToStart &&
    (
      enrollmentStatus?.enrolled ||
      enrollmentStatus?.identity_reference_ready
    );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Pressable
            style={styles.headerButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
          >
            <Ionicons
              name="arrow-back"
              size={24}
              color={colors.text}
            />
          </Pressable>

          <View style={styles.brand}>
            <View style={styles.brandShield}>
              <Ionicons
                name="shield-checkmark"
                size={18}
                color="#FFFFFF"
              />
            </View>

            <Text style={styles.brandName}>
              SecureVote
            </Text>
          </View>

          <Pressable
            style={styles.headerButton}
            onPress={showPrivacyInfo}
            accessibilityRole="button"
          >
            <Ionicons
              name="information-circle-outline"
              size={24}
              color={colors.primary}
            />
          </Pressable>
        </View>

        <Text style={styles.microHeading}>
          IDENTITY SECURITY
        </Text>

        <Text style={styles.title}>
          {votingAuthorizationRequest
            ? 'Verify before voting'
            : postOtpVerification
            ? 'Post-login face check'
            : 'Automatic liveness check'}
        </Text>

        <Text style={styles.subtitle}>
          {votingAuthorizationRequest
            ? (
                'Complete liveness and face matching to receive a short-lived, one-time permission for this election.'
              )
            : postOtpVerification
            ? (
                'Password and OTP are verified. Complete the additional liveness and advisory face comparison before continuing to your dashboard.'
              )
            : (
                'Blink and head movement are analysed by the local MediaPipe face model. Your vote choice is never accessed by this screen.'
              )}
        </Text>

        <Text style={styles.subtitle}>
          Hair coverings can stay on. Keep your face clearly visible and look
          straight at the camera in even lighting. You do not need to uncover
          your hair for this check.
        </Text>

        <View style={styles.securityBanner}>
          <Ionicons
            name="lock-closed-outline"
            size={21}
            color={colors.green}
          />

          <View style={styles.securityCopy}>
            <Text style={styles.securityTitle}>
              Local processing
            </Text>

            <Text style={styles.securityText}>
              Liveness and FaceRes processing stay
              local. Raw face photographs are not
              uploaded or stored by Step 3C.3.
            </Text>
          </View>
        </View>

        <View style={styles.cameraCard}>
          <View style={styles.cameraWrap}>
            {Platform.OS === 'web'
              ? React.createElement('video', {
                  ref: videoRef,
                  autoPlay: true,
                  muted: true,
                  playsInline: true,
                  style: {
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    transform: 'scaleX(-1)',
                    backgroundColor: '#09111C',
                  },
                })
              : (
                <CameraView
                  style={styles.camera}
                  facing="front"
                />
              )}

            <View
              pointerEvents="none"
              style={styles.cameraOverlay}
            >
              <View style={styles.faceGuide} />

              <View style={styles.liveChip}>
                <View
                  style={[
                    styles.liveDot,
                    readyToStart &&
                      styles.liveDotReady,
                  ]}
                />

                <Text style={styles.liveChipText}>
                  {aiStatus === 'ready'
                    ? 'AI READY'
                    : 'AI LOADING'}
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.statusRow}>
            <Ionicons
              name={
                cameraStatus === 'error' ||
                aiStatus === 'error'
                  ? 'alert-circle-outline'
                  : 'sparkles-outline'
              }
              size={18}
              color={
                cameraStatus === 'error' ||
                aiStatus === 'error'
                  ? colors.red
                  : colors.primary
              }
            />

            <Text style={styles.statusText}>
              {cameraError ||
                aiError ||
                liveMessage}
            </Text>
          </View>

          {Platform.OS === 'web' &&
          cameraDevices.length > 0 ? (
            <View style={styles.cameraSelectorRow}>
              <View style={styles.cameraSelectorCopy}>
                <Ionicons
                  name="videocam-outline"
                  size={18}
                  color={colors.primary}
                />

                <View style={styles.cameraSelectorTextWrap}>
                  <Text style={styles.cameraSelectorLabel}>
                    Camera
                  </Text>

                  <Text style={styles.cameraSelectorHint}>
                    Choose your laptop webcam before starting the check.
                  </Text>
                </View>
              </View>

              {React.createElement(
                'select',
                {
                  value: selectedCameraId,
                  disabled: started,
                  onChange: (event) =>
                    handleCameraSelection(
                      event.target.value
                    ),
                  'aria-label': 'Choose camera',
                  style: {
                    minWidth: 190,
                    maxWidth: 290,
                    height: 38,
                    borderRadius: 8,
                    border: '1px solid #D8E2EF',
                    backgroundColor: '#FFFFFF',
                    color: '#102A43',
                    fontSize: 12,
                    fontWeight: 600,
                    padding: '0 9px',
                    cursor: started
                      ? 'not-allowed'
                      : 'pointer',
                  },
                },
                cameraDevices.map(
                  (device, index) =>
                    React.createElement(
                      'option',
                      {
                        key:
                          device.deviceId ||
                          String(index),
                        value: device.deviceId,
                      },
                      device.label ||
                        `Camera ${index + 1}`
                    )
                )
              )}
            </View>
          ) : null}
        </View>

        {Platform.OS !== 'web' ? (
          <View style={styles.noticeCard}>
            <Ionicons
              name="information-circle-outline"
              size={20}
              color={colors.orange}
            />

            <Text style={styles.noticeText}>
              Automatic MediaPipe analysis in this
              prototype is currently enabled for the
              web demo. The native camera preview is
              available, but it does not make a
              liveness decision here.
            </Text>
          </View>
        ) : completed ? (
          <View style={styles.completedCard}>
            <Ionicons
              name="checkmark-circle"
              size={46}
              color={colors.green}
            />

            <Text style={styles.completedTitle}>
              Automatic liveness challenge passed
            </Text>

            <Text style={styles.completedText}>
              SecureVote observed exactly one valid
              centred face, a complete open-close-
              open blink, a held turn, a return to
              centre, and an opposite held turn.
              This remains an academic liveness
              signal, not production anti-spoofing.
            </Text>

            <View
              style={[
                styles.enrollmentPanel,
                (
                  enrollmentState === 'success' ||
                  enrollmentState === 'already'
                ) &&
                  styles.enrollmentPanelSuccess,
                enrollmentState === 'error' &&
                  styles.enrollmentPanelError,
              ]}
            >
              <View style={styles.enrollmentHeading}>
                <Ionicons
                  name={
                    enrollmentState === 'success' ||
                    enrollmentState === 'already'
                      ? 'shield-checkmark-outline'
                      : enrollmentState === 'error'
                        ? 'alert-circle-outline'
                        : 'finger-print-outline'
                  }
                  size={22}
                  color={
                    enrollmentState === 'success' ||
                    enrollmentState === 'already'
                      ? colors.green
                      : enrollmentState === 'error'
                        ? colors.red
                        : colors.primary
                  }
                />

                <View style={styles.enrollmentCopy}>
                  <Text style={styles.enrollmentTitle}>
                    {enrollmentState === 'success'
                      ? 'Encrypted face enrolment complete'
                      : enrollmentState === 'already'
                        ? 'Face template already enrolled'
                        : 'One-time encrypted face enrolment'}
                  </Text>

                  <Text
                    style={[
                      styles.enrollmentText,
                      enrollmentState === 'error' &&
                        styles.enrollmentTextError,
                    ]}
                  >
                    {enrollmentMessage}
                  </Text>
                </View>
              </View>

              {!enrollmentStatus?.enrolled &&
              enrollmentState !== 'success' &&
              enrollmentState !== 'already' &&
              enrollmentState !== 'blocked' ? (
                <>
                  <View style={styles.enrollmentPrivacy}>
                    <Ionicons
                      name="lock-closed-outline"
                      size={16}
                      color={colors.green}
                    />

                    <Text style={styles.enrollmentPrivacyText}>
                      This action generates a temporary
                      1024-value FaceRes descriptor and
                      sends only that descriptor to the
                      protected backend. No photograph
                      is submitted.
                    </Text>
                  </View>

                  <Pressable
                    style={[
                      styles.enrollButton,
                      (
                        enrollmentState === 'checking' ||
                        enrollmentState === 'preparing' ||
                        enrollmentState === 'processing'
                      ) &&
                        styles.primaryButtonDisabled,
                    ]}
                    onPress={
                      enrollEncryptedFaceTemplate
                    }
                    disabled={
                      enrollmentState === 'checking' ||
                      enrollmentState === 'preparing' ||
                      enrollmentState === 'processing'
                    }
                    accessibilityRole="button"
                    accessibilityLabel="Enroll encrypted face template"
                  >
                    {(
                      enrollmentState === 'preparing' ||
                      enrollmentState === 'processing'
                    ) ? (
                      <ActivityIndicator
                        size="small"
                        color="#FFFFFF"
                      />
                    ) : (
                      <Ionicons
                        name="finger-print-outline"
                        size={21}
                        color="#FFFFFF"
                      />
                    )}

                    <Text style={styles.primaryButtonText}>
                      {enrollmentState === 'preparing'
                        ? 'Loading FaceRes...'
                        : enrollmentState === 'processing'
                          ? 'Encrypting face template...'
                          : 'Enroll encrypted face template'}
                    </Text>
                  </Pressable>
                </>
              ) : null}

              {enrollmentStatus?.enrolled_at ? (
                <Text style={styles.enrolledAtText}>
                  Enrolled at: {
                    enrollmentStatus.enrolled_at
                  }
                </Text>
              ) : null}
            </View>

            {enrollmentStatus?.enrolled ? (
              <View
                style={[
                  styles.verificationPanel,
                  verificationState === 'match' &&
                    styles.verificationPanelMatch,
                  (
                    verificationState === 'no-match' ||
                    verificationState === 'error'
                  ) &&
                    styles.verificationPanelNoMatch,
                ]}
              >
                <View style={styles.verificationHeading}>
                  <Ionicons
                    name={
                      verificationState === 'match'
                        ? 'checkmark-circle-outline'
                        : verificationState === 'no-match'
                          ? 'alert-circle-outline'
                          : 'scan-outline'
                    }
                    size={22}
                    color={
                      verificationState === 'match'
                        ? colors.green
                        : verificationState === 'no-match' ||
                            verificationState === 'error'
                          ? colors.red
                          : colors.primary
                    }
                  />

                  <View style={styles.verificationCopy}>
                    <Text style={styles.verificationTitle}>
                      {votingAuthorizationRequest
                        ? 'Voting-time face verification'
                        : 'Advisory face comparison'}
                    </Text>

                    <Text
                      style={[
                        styles.verificationText,
                        (
                          verificationState === 'no-match' ||
                          verificationState === 'error'
                        ) &&
                          styles.verificationTextError,
                      ]}
                    >
                      {verificationMessage}
                    </Text>
                  </View>
                </View>

                {verificationResult &&
                Number.isFinite(Number(verificationResult.similarity)) ? (
                  <View style={styles.verificationResultBox}>
                    <Text style={styles.verificationMetric}>
                      Similarity: {
                        Number(
                          verificationResult.similarity
                        ).toFixed(4)
                      }
                    </Text>

                    <Text style={styles.verificationMetric}>
                      Academic threshold: {
                        Number(
                          verificationResult.threshold
                        ).toFixed(2)
                      }
                    </Text>

                    <Text style={styles.verificationMetric}>
                      Signal: {
                        verificationResult.face_signal_match
                          ? 'MATCH'
                          : 'NO MATCH'
                      }
                    </Text>
                  </View>
                ) : null}

                <View style={styles.verificationPrivacy}>
                  <Ionicons
                    name="shield-outline"
                    size={16}
                    color={colors.primary}
                  />

                  <Text style={styles.verificationPrivacyText}>
                    {votingAuthorizationRequest
                      ? 'A successful match issues a short-lived, one-time permission for this election. Liveness remains an academic local-browser signal. No raw photograph or candidate choice is uploaded.'
                      : 'This is an advisory academic identity signal only. Password, OTP and administrator verification remain authoritative. No raw photograph is uploaded.'}
                  </Text>
                </View>

                <Pressable
                  style={[
                    styles.verifyButton,
                    (
                      verificationState === 'preparing' ||
                      verificationState === 'processing'
                    ) &&
                      styles.primaryButtonDisabled,
                  ]}
                  onPress={
                    verifyFaceAgainstEncryptedTemplate
                  }
                  disabled={
                    verificationState === 'preparing' ||
                    verificationState === 'processing'
                  }
                  accessibilityRole="button"
                  accessibilityLabel={
                    votingAuthorizationRequest
                      ? 'Verify current face to authorize this vote'
                      : 'Compare current face with enrolled encrypted template'
                  }
                >
                  {(
                    verificationState === 'preparing' ||
                    verificationState === 'processing'
                  ) ? (
                    <ActivityIndicator
                      size="small"
                      color="#FFFFFF"
                    />
                  ) : (
                    <Ionicons
                      name="scan-outline"
                      size={21}
                      color="#FFFFFF"
                    />
                  )}

                  <Text style={styles.primaryButtonText}>
                    {verificationState === 'preparing'
                      ? 'Loading FaceRes...'
                      : verificationState === 'processing'
                        ? 'Comparing face...'
                        : votingAuthorizationRequest
                          ? 'Verify face to continue'
                        : postOtpVerification
                          ? 'Retry face comparison'
                          : 'Verify current face'}</Text>
                </Pressable>
              </View>
            ) : null}

            {postOtpVerification ? (
              verificationState === 'match' ? (
                <Pressable
                  style={styles.primaryButton}
                  onPress={continueToDashboard}
                  accessibilityRole="button"
                  accessibilityLabel="Continue to voter dashboard"
                >
                  <Ionicons
                    name="arrow-forward-circle-outline"
                    size={21}
                    color="#FFFFFF"
                  />

                  <Text
                    style={styles.primaryButtonText}
                  >
                    Continue to dashboard
                  </Text>
                </Pressable>
              ) : (
                <View style={styles.postOtpFallbackBox}>
                  <Ionicons
                    name="information-circle-outline"
                    size={18}
                    color={colors.orange}
                  />

                  <Text
                    style={styles.postOtpFallbackText}
                  >
                    Face comparison is an advisory academic signal.
                    If it cannot be completed or does not match,
                    your successful password + OTP login remains valid.
                  </Text>

                  {(
                    verificationState === 'no-match' ||
                    verificationState === 'error'
                  ) ? (
                    <Pressable
                      style={styles.fallbackButton}
                      onPress={continueToDashboard}
                      accessibilityRole="button"
                      accessibilityLabel="Continue using verified login fallback"
                    >
                      <Ionicons
                        name="shield-checkmark-outline"
                        size={20}
                        color={colors.primary}
                      />

                      <Text
                        style={styles.fallbackButtonText}
                      >
                        Continue with verified-login fallback
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )
            ) : votingAuthorizationRequest ? (
              <Pressable
                style={styles.primaryButton}
                onPress={() => navigation.goBack()}
                accessibilityRole="button"
                accessibilityLabel="Return to vote review"
              >
                <Ionicons
                  name="arrow-back-outline"
                  size={20}
                  color="#FFFFFF"
                />

                <Text style={styles.primaryButtonText}>
                  Return to vote review
                </Text>
              </Pressable>
            ) : (
              <Pressable
                style={styles.primaryButton}
                onPress={() => navigation.goBack()}
                accessibilityRole="button"
              >
                <Ionicons
                  name="home-outline"
                  size={20}
                  color="#FFFFFF"
                />

                <Text
                  style={styles.primaryButtonText}
                >
                  Return to dashboard
                </Text>
              </Pressable>
            )}

            <Pressable
              style={styles.linkButton}
              onPress={restartAutomaticLiveness}
            >
              <Text style={styles.linkText}>
                Run automatic challenge again
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.challengeCard}>
            <View style={styles.progressRow}>
              {PHASES.map((item, index) => (
                <View
                  key={item}
                  style={[
                    styles.progressSegment,
                    index < phaseCopy.step &&
                      styles.progressSegmentActive,
                  ]}
                />
              ))}
            </View>

            <Text style={styles.stepLabel}>
              STEP {phaseCopy.step} OF {PHASES.length}
            </Text>

            <View style={styles.challengeIcon}>
              <Ionicons
                name={phaseCopy.icon}
                size={31}
                color={colors.primary}
              />
            </View>

            <Text style={styles.challengeTitle}>
              {phaseCopy.title}
            </Text>

            <Text style={styles.challengeDetail}>
              {phaseCopy.detail}
            </Text>

            <View style={styles.aiNotice}>
              <Ionicons
                name="hardware-chip-outline"
                size={17}
                color={colors.primary}
              />

              <Text style={styles.aiNoticeText}>
                Progression is automatic. The
                sequence resets if your face
                disappears, leaves the guide, or
                another face enters the camera.
              </Text>
            </View>

            {!started ? (
              <Pressable
                style={[
                  styles.primaryButton,
                  !identityReadyToStart &&
                    styles.primaryButtonDisabled,
                ]}
                onPress={startAutomaticLiveness}
                disabled={!identityReadyToStart}
                accessibilityRole="button"
              >
                {identityReadyToStart ? (
                  <Ionicons
                    name="scan-outline"
                    size={21}
                    color="#FFFFFF"
                  />
                ) : (
                  <ActivityIndicator
                    size="small"
                    color="#FFFFFF"
                  />
                )}

                <Text style={styles.primaryButtonText}>
                  {identityReadyToStart
                    ? 'Start automatic liveness'
                    : readyToStart
                      ? 'Approved identity reference required'
                      : 'Preparing local AI...'}
                </Text>
              </Pressable>
            ) : (
              <View style={styles.runningChip}>
                <ActivityIndicator
                  size="small"
                  color={colors.primary}
                />

                <Text style={styles.runningText}>
                  Analysing live camera automatically
                </Text>
              </View>
            )}
          </View>
        )}

        <View style={styles.footerCard}>
          <Ionicons
            name="shield-outline"
            size={20}
            color={colors.primary}
          />

          <Text style={styles.footerText}>
            Password, OTP and administrator voter
            verification remain the authoritative
            access controls. Liveness and encrypted
            face templates are additional academic
            security layers.
          </Text>
        </View>

        <Text style={styles.prototypeNote}>
          Academic prototype - not affiliated with
          the Election Commission of India.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    color: colors.muted,
    marginTop: 12,
  },
  permissionContent: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  permissionTitle: {
    color: colors.text,
    fontSize: 24,
    fontWeight: '800',
    marginTop: 14,
  },
  permissionText: {
    color: colors.muted,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 18,
  },
  content: {
    width: '100%',
    maxWidth: 720,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 28,
  },
  header: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  headerButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandShield: {
    width: 33,
    height: 38,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  brandName: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
  },
  microHeading: {
    color: '#7A8DA3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.55,
    marginBottom: 5,
  },
  title: {
    color: colors.text,
    fontSize: 29,
    lineHeight: 35,
    fontWeight: '800',
  },
  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
    marginBottom: 13,
  },
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.paleGreen,
    borderWidth: 1,
    borderColor: '#B9E8CD',
    borderRadius: 11,
    padding: 12,
    marginBottom: 13,
  },
  securityCopy: {
    flex: 1,
    marginLeft: 9,
  },
  securityTitle: {
    color: colors.green,
    fontSize: 12,
    fontWeight: '800',
  },
  securityText: {
    color: '#356B4E',
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },
  cameraCard: {
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    marginBottom: 13,
  },
  cameraWrap: {
    height: 390,
    position: 'relative',
    backgroundColor: '#09111C',
  },
  camera: {
    flex: 1,
  },
  cameraOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceGuide: {
    width: 220,
    height: 285,
    borderRadius: 110,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.72)',
  },
  liveChip: {
    position: 'absolute',
    top: 14,
    right: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(12,25,40,0.80)',
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#F59A3A',
    marginRight: 6,
  },
  liveDotReady: {
    backgroundColor: '#55D98C',
  },
  liveChipText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  statusText: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 8,
  },
  cameraSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#E7EDF5',
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  cameraSelectorCopy: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 12,
  },
  cameraSelectorTextWrap: {
    flex: 1,
    marginLeft: 8,
  },
  cameraSelectorLabel: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '800',
  },
  cameraSelectorHint: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 12,
    marginTop: 2,
  },
  challengeCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    padding: 17,
    marginBottom: 13,
  },
  progressRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#DFE7F1',
    marginHorizontal: 2,
  },
  progressSegmentActive: {
    backgroundColor: colors.primary,
  },
  stepLabel: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  challengeIcon: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    marginTop: 12,
  },
  challengeTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 11,
  },
  challengeDetail: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 5,
  },
  aiNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleBlue,
    borderRadius: 9,
    padding: 10,
    marginTop: 13,
    marginBottom: 14,
  },
  aiNoticeText: {
    flex: 1,
    color: '#445D77',
    fontSize: 9,
    lineHeight: 14,
    marginLeft: 7,
  },
  primaryButton: {
    minHeight: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 18,
  },
  primaryButtonDisabled: {
    backgroundColor: '#8CAFE4',
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },
  runningChip: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.paleBlue,
    borderRadius: 10,
  },
  runningText: {
    color: colors.primary,
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 8,
  },
  completedCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: '#B9E8CD',
    borderRadius: 15,
    padding: 20,
    marginBottom: 13,
  },
  completedTitle: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 9,
  },
  completedText: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 15,
  },
  enrollmentPanel: {
    width: '100%',
    backgroundColor: colors.paleBlue,
    borderWidth: 1,
    borderColor: '#CFE0F7',
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  enrollmentPanelSuccess: {
    backgroundColor: colors.paleGreen,
    borderColor: '#B9E8CD',
  },
  enrollmentPanelError: {
    backgroundColor: colors.paleRed,
    borderColor: '#FFD1CC',
  },
  enrollmentHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  enrollmentCopy: {
    flex: 1,
    marginLeft: 9,
  },
  enrollmentTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  enrollmentText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  enrollmentTextError: {
    color: colors.red,
  },
  enrollmentPrivacy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    padding: 9,
    marginTop: 11,
    marginBottom: 10,
  },
  enrollmentPrivacyText: {
    flex: 1,
    color: '#356B4E',
    fontSize: 9,
    lineHeight: 14,
    marginLeft: 7,
  },
  enrollButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
  },
  postOtpFallbackBox: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    backgroundColor: colors.paleOrange,
    borderWidth: 1,
    borderColor: '#F3C98B',
    borderRadius: 10,
    padding: 11,
    marginBottom: 13,
  },
  postOtpFallbackText: {
    flex: 1,
    minWidth: 220,
    color: colors.orange,
    fontSize: 9,
    lineHeight: 14,
    marginLeft: 8,
  },
  fallbackButton: {
    width: '100%',
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.3,
    borderColor: colors.primary,
    borderRadius: 9,
    marginTop: 10,
  },
  fallbackButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '800',
    marginLeft: 7,
  },
  verificationPanel: {
    width: '100%',
    backgroundColor: colors.paleBlue,
    borderWidth: 1,
    borderColor: '#CFE0F7',
    borderRadius: 12,
    padding: 13,
    marginBottom: 14,
  },
  verificationPanelMatch: {
    backgroundColor: colors.paleGreen,
    borderColor: '#B9E8CD',
  },
  verificationPanelNoMatch: {
    backgroundColor: colors.paleRed,
    borderColor: '#FFD1CC',
  },
  verificationHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  verificationCopy: {
    flex: 1,
    marginLeft: 9,
  },
  verificationTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },
  verificationText: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 3,
  },
  verificationTextError: {
    color: colors.red,
  },
  verificationResultBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    padding: 9,
    marginTop: 10,
  },
  verificationMetric: {
    color: colors.text,
    fontSize: 9,
    lineHeight: 15,
    fontWeight: '700',
  },
  verificationPrivacy: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    padding: 9,
    marginTop: 10,
    marginBottom: 10,
  },
  verificationPrivacyText: {
    flex: 1,
    color: '#445D77',
    fontSize: 9,
    lineHeight: 14,
    marginLeft: 7,
  },
  verifyButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 16,
  },  enrolledAtText: {
    color: colors.muted,
    fontSize: 8,
    textAlign: 'center',
    marginTop: 9,
  },
  linkButton: {
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 5,
  },
  linkText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleOrange,
    borderRadius: 11,
    padding: 12,
    marginBottom: 13,
  },
  noticeText: {
    flex: 1,
    color: colors.orange,
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 8,
  },
  footerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleBlue,
    borderRadius: 11,
    padding: 12,
  },
  footerText: {
    flex: 1,
    color: '#445D77',
    fontSize: 10,
    lineHeight: 15,
    marginLeft: 8,
  },
  prototypeNote: {
    color: '#7A8DA3',
    fontSize: 8,
    textAlign: 'center',
    marginTop: 12,
  },
});






