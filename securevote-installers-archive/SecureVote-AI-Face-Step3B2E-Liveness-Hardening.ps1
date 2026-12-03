$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$target = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3b2e-liveness-hardening-$stamp"

if (-not (Test-Path $project)) {
  throw "SecureVote frontend not found at $project"
}

if (-not (Test-Path $target)) {
  throw "FaceEnrollmentScreen.js not found at $target"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $target $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Step 3B.2E stricter liveness hardening..."

$content = Get-Content $target -Raw

# ------------------------------------------------------------
# 1. Upgrade the challenge from 4 phases to 5 phases.
# ------------------------------------------------------------

$oldPhases = @'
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
'@

$newPhases = @'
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
'@

if ($content.Contains($oldPhases)) {
  $content = $content.Replace($oldPhases, $newPhases)
}
elseif ($content -notmatch "'returnCenter'") {
  throw "Could not locate the current liveness phase definition."
}

# ------------------------------------------------------------
# 2. Harden thresholds and add reset/timeout controls.
# ------------------------------------------------------------

$oldConstants = @'
const PROCESS_INTERVAL_MS = 90;
const POSITION_HOLD_FRAMES = 8;
const TURN_HOLD_FRAMES = 3;
const TURN_THRESHOLD = 0.065;
const BLINK_OPEN_THRESHOLD = 0.30;
const BLINK_CLOSED_THRESHOLD = 0.45;
'@

$newConstants = @'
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
'@

if ($content.Contains($oldConstants)) {
  $content = $content.Replace(
    $oldConstants,
    $newConstants
  )
}
elseif ($content -notmatch 'CHALLENGE_TIMEOUT_MS') {
  throw "Could not locate the current liveness threshold block."
}

# ------------------------------------------------------------
# 3. Tighten face position rules and add neutral-position rule.
# ------------------------------------------------------------

$oldFacePosition = @'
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
'@

$newFacePosition = @'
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
'@

if ($content.Contains($oldFacePosition)) {
  $content = $content.Replace(
    $oldFacePosition,
    $newFacePosition
  )
}
elseif ($content -notmatch 'faceIsNeutralCandidate') {
  throw "Could not locate face positioning rules."
}

# ------------------------------------------------------------
# 4. Add stricter challenge state refs.
# ------------------------------------------------------------

$oldRefs = @'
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
'@

$newRefs = @'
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
'@

if ($content.Contains($oldRefs)) {
  $content = $content.Replace($oldRefs, $newRefs)
}
elseif ($content -notmatch 'challengeStartedAtRef') {
  throw "Could not locate liveness state refs."
}

# ------------------------------------------------------------
# 5. Replace reset/start helpers with hardened versions.
# ------------------------------------------------------------

$oldHelpers = @'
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
'@

$newHelpers = @'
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

    setCompleted(false);
    setPhase('position');
    setLiveMessage(
      'Keep exactly one face centred, look straight ahead, and hold still for calibration.'
    );
    setStarted(true);
  }

  function restartAutomaticLiveness() {
    setStarted(false);
    setCompleted(false);
    resetProgressRefs();
    setPhase('position');
    setLiveMessage(
      'Ready to run the stricter automatic liveness challenge again.'
    );
  }
'@

if ($content.Contains($oldHelpers)) {
  $content = $content.Replace($oldHelpers, $newHelpers)
}
elseif ($content -notmatch 'resetRunningChallenge') {
  throw "Could not locate the current liveness helper functions."
}

# ------------------------------------------------------------
# 6. Replace the processing state machine.
# ------------------------------------------------------------

$processPattern =
  '(?s)  function processResult\(result\) \{.*?\n  \}\n\n  useEffect\(\(\) => \{\n    if \(\n      Platform\.OS !== ''web'' \|\|'

$processReplacement = @'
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
          'Stricter automatic liveness challenge passed.'
        );
      }
    }
  }

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
'@

$replacementCount = 0

$content = [regex]::Replace(
  $content,
  $processPattern,
  {
    param($match)
    $script:replacementCount += 1
    return $processReplacement
  },
  1
)

if ($replacementCount -ne 1) {
  throw "Could not safely replace the current MediaPipe liveness state machine."
}

# ------------------------------------------------------------
# 7. Update the UI explanation to describe reset behaviour.
# ------------------------------------------------------------

$oldNotice = @'
              <Text style={styles.aiNoticeText}>
                After you start, progression is
                automatic. Do not press a button to
                claim that a movement was completed.
              </Text>
'@

$newNotice = @'
              <Text style={styles.aiNoticeText}>
                Progression is automatic. The
                sequence resets if your face
                disappears, leaves the guide, or
                another face enters the camera.
              </Text>
'@

if ($content.Contains($oldNotice)) {
  $content = $content.Replace(
    $oldNotice,
    $newNotice
  )
}

$oldCompleted = @'
            <Text style={styles.completedText}>
              SecureVote automatically observed one
              centred face, an eye blink, and head
              movement to both sides. This is an
              academic liveness signal, not
              production anti-spoofing.
            </Text>
'@

$newCompleted = @'
            <Text style={styles.completedText}>
              SecureVote observed exactly one valid
              centred face, a complete open-close-
              open blink, a held turn, a return to
              centre, and an opposite held turn.
              This remains an academic liveness
              signal, not production anti-spoofing.
            </Text>
'@

if ($content.Contains($oldCompleted)) {
  $content = $content.Replace(
    $oldCompleted,
    $newCompleted
  )
}

Set-Content -Path $target -Value $content -Encoding UTF8

Write-Host "Updated: $target"
Write-Host ""
Write-Host "Checking hardened liveness markers..."

$updated = Get-Content $target -Raw

$requiredMarkers = @(
  "'returnCenter'",
  'CHALLENGE_TIMEOUT_MS',
  'FACE_LOSS_RESET_FRAMES',
  'faceIsNeutralCandidate',
  'blinkSawClosedRef',
  'blinkReopenFramesRef',
  'resetRunningChallenge',
  'Stricter automatic liveness challenge passed.'
)

foreach ($marker in $requiredMarkers) {
  if (-not $updated.Contains($marker)) {
    throw "Hardening marker missing: $marker"
  }
}

Write-Host "Hardening markers verified."
Write-Host ""
Write-Host "Checking JavaScript syntax..."

node --check $target
if ($LASTEXITCODE -ne 0) {
  throw 'JavaScript syntax check failed.'
}

Push-Location $project
try {
  Write-Host "Running Expo Doctor..."
  npx expo-doctor

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo Doctor failed.'
  }

  $exportDir =
    Join-Path $project 'dist-face-step3b2e-liveness-hardening-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."

  npx expo export `
    --platform web `
    --output-dir dist-face-step3b2e-liveness-hardening-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3B.2E liveness hardening installed successfully."
  Write-Host "New checks:"
  Write-Host " - exactly one face"
  Write-Host " - tighter face position and size"
  Write-Host " - stable forward-facing calibration"
  Write-Host " - complete open-close-open blink"
  Write-Host " - held first head turn"
  Write-Host " - return to centre"
  Write-Host " - held opposite head turn"
  Write-Host " - face-loss / multiple-face reset"
  Write-Host " - 35-second challenge timeout"
  Write-Host ""
  Write-Host "This remains an additional academic liveness signal."
  Write-Host "Password, OTP and administrator voter verification remain authoritative."
  Write-Host "Voting, ballot, blockchain and admin code were not modified."
}
finally {
  Pop-Location
}
