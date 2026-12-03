// FaceEnrollmentScreen.js
// SecureVote Step 3B.2C - automatic MediaPipe liveness (web prototype)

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
  'turnOpposite',
];

const PHASE_COPY = {
  position: {
    step: 1,
    icon: 'person-circle-outline',
    title: 'Hold your face steady',
    detail:
      'Keep one face centred inside the guide while SecureVote calibrates your neutral position.',
  },
  blink: {
    step: 2,
    icon: 'eye-outline',
    title: 'Blink both eyes',
    detail:
      'Look at the camera and blink naturally. The local AI will detect the blink automatically.',
  },
  turnOne: {
    step: 3,
    icon: 'swap-horizontal-outline',
    title: 'Turn your head to one side',
    detail:
      'Slowly turn your head to either side and hold briefly. No button press is needed.',
  },
  turnOpposite: {
    step: 4,
    icon: 'repeat-outline',
    title: 'Turn to the opposite side',
    detail:
      'Move across the centre and turn to the opposite side. SecureVote will detect the change automatically.',
  },
};

const PROCESS_INTERVAL_MS = 90;
const POSITION_HOLD_FRAMES = 8;
const TURN_HOLD_FRAMES = 3;
const TURN_THRESHOLD = 0.065;
const BLINK_OPEN_THRESHOLD = 0.30;
const BLINK_CLOSED_THRESHOLD = 0.45;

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
    metrics.width >= 0.18 &&
    metrics.width <= 0.75 &&
    metrics.height >= 0.24 &&
    metrics.height <= 0.90 &&
    metrics.centerX >= 0.30 &&
    metrics.centerX <= 0.70 &&
    metrics.centerY >= 0.20 &&
    metrics.centerY <= 0.80
  );
}

export default function FaceEnrollmentScreen({
  navigation,
}) {
  const [nativePermission, requestNativePermission] =
    useCameraPermissions();

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const faceLandmarkerRef = useRef(null);
  const animationFrameRef = useRef(null);

  const phaseRef = useRef('position');
  const baselineSamplesRef = useRef([]);
  const baselineYawRef = useRef(0);
  const positionFramesRef = useRef(0);
  const blinkOpenFramesRef = useRef(0);
  const blinkClosedFramesRef = useRef(0);
  const blinkArmedRef = useRef(false);
  const firstTurnDirectionRef = useRef(0);
  const pendingTurnDirectionRef = useRef(0);
  const turnFramesRef = useRef(0);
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
    blinkArmedRef.current = false;
    firstTurnDirectionRef.current = 0;
    pendingTurnDirectionRef.current = 0;
    turnFramesRef.current = 0;
    lastProcessAtRef.current = 0;
    lastVideoTimeRef.current = -1;
  }

  function moveToPhase(nextPhase, message) {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
    setLiveMessage(message);

    turnFramesRef.current = 0;
    pendingTurnDirectionRef.current = 0;
  }

  function startAutomaticLiveness() {
    resetProgressRefs();
    setCompleted(false);
    setPhase('position');
    setLiveMessage(
      'Keep one face centred and hold still while SecureVote calibrates.'
    );
    setStarted(true);
  }

  function restartAutomaticLiveness() {
    setStarted(false);
    setCompleted(false);
    resetProgressRefs();
    setPhase('position');
    setLiveMessage(
      'Ready to run the automatic liveness challenge again.'
    );
  }

  function processResult(result) {
    const faces = result?.faceLandmarks || [];

    if (faces.length !== 1) {
      positionFramesRef.current = 0;
      turnFramesRef.current = 0;
      blinkClosedFramesRef.current = 0;

      setLiveMessage(
        faces.length === 0
          ? 'No face detected. Move into the guide.'
          : 'More than one face detected. Keep only one person in view.'
      );

      return;
    }

    const landmarks = faces[0];
    const metrics = getFaceMetrics(landmarks);

    if (!faceIsWellPositioned(metrics)) {
      positionFramesRef.current = 0;
      turnFramesRef.current = 0;

      setLiveMessage(
        'Keep your face centred inside the oval and at a comfortable distance.'
      );

      return;
    }

    const currentPhase = phaseRef.current;

    if (currentPhase === 'position') {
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
        'Face detected. Hold still for calibration...'
      );

      if (
        positionFramesRef.current >=
        POSITION_HOLD_FRAMES
      ) {
        baselineYawRef.current = average(
          baselineSamplesRef.current
        );

        blinkOpenFramesRef.current = 0;
        blinkClosedFramesRef.current = 0;
        blinkArmedRef.current = false;

        moveToPhase(
          'blink',
          'Position calibrated. Keep looking at the camera and blink both eyes.'
        );
      }

      return;
    }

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
        blinkLeft < BLINK_OPEN_THRESHOLD &&
        blinkRight < BLINK_OPEN_THRESHOLD
      ) {
        blinkOpenFramesRef.current += 1;

        if (
          blinkOpenFramesRef.current >= 3
        ) {
          blinkArmedRef.current = true;
        }
      }

      if (
        blinkArmedRef.current &&
        blinkLeft > BLINK_CLOSED_THRESHOLD &&
        blinkRight > BLINK_CLOSED_THRESHOLD
      ) {
        blinkClosedFramesRef.current += 1;
      } else if (
        blinkLeft <= BLINK_CLOSED_THRESHOLD ||
        blinkRight <= BLINK_CLOSED_THRESHOLD
      ) {
        blinkClosedFramesRef.current = 0;
      }

      setLiveMessage(
        blinkArmedRef.current
          ? 'Eyes tracked. Blink both eyes now.'
          : 'Keep your eyes open and look at the camera.'
      );

      if (
        blinkClosedFramesRef.current >= 2
      ) {
        moveToPhase(
          'turnOne',
          'Blink detected automatically. Now turn your head to either side.'
        );
      }

      return;
    }

    const yawDelta =
      metrics.yawProxy - baselineYawRef.current;

    if (currentPhase === 'turnOne') {
      if (Math.abs(yawDelta) >= TURN_THRESHOLD) {
        const direction = Math.sign(yawDelta);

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
        'Turn your head to either side and hold briefly.'
      );

      if (
        turnFramesRef.current >=
        TURN_HOLD_FRAMES
      ) {
        firstTurnDirectionRef.current =
          pendingTurnDirectionRef.current;

        moveToPhase(
          'turnOpposite',
          'First head turn detected. Move across the centre and turn to the opposite side.'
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
        'Turn to the opposite side and hold briefly.'
      );

      if (
        turnFramesRef.current >=
        TURN_HOLD_FRAMES
      ) {
        phaseRef.current = 'complete';
        setStarted(false);
        setCompleted(true);
        setLiveMessage(
          'Automatic liveness challenge passed.'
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

  function showPrivacyInfo() {
    Alert.alert(
      'Face privacy',
      [
        'Automatic liveness is processed locally in the browser for this prototype.',
        '',
        'This Step 3B.2C screen does not save or upload raw camera photographs.',
        '',
        'Encrypted face-template enrolment will be connected separately to the Step 3A backend.',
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
          Automatic liveness check
        </Text>

        <Text style={styles.subtitle}>
          Blink and head movement are analysed by
          the local MediaPipe face model. Your vote
          choice is never accessed by this screen.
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
              No raw face photograph is saved or
              uploaded by Step 3B.2C.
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
              SecureVote automatically observed one
              centred face, an eye blink, and head
              movement to both sides. This is an
              academic liveness signal, not
              production anti-spoofing.
            </Text>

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

              <Text style={styles.primaryButtonText}>
                Return to dashboard
              </Text>
            </Pressable>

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
                After you start, progression is
                automatic. Do not press a button to
                claim that a movement was completed.
              </Text>
            </View>

            {!started ? (
              <Pressable
                style={[
                  styles.primaryButton,
                  !readyToStart &&
                    styles.primaryButtonDisabled,
                ]}
                onPress={startAutomaticLiveness}
                disabled={!readyToStart}
                accessibilityRole="button"
              >
                {readyToStart ? (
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
                  {readyToStart
                    ? 'Start automatic liveness'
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
            access controls. This liveness signal is
            an additional academic security layer.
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



