$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$target = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3b2d-camera-selector-$stamp"

if (-not (Test-Path $project)) {
  throw "SecureVote frontend not found at $project"
}

if (-not (Test-Path $target)) {
  throw "FaceEnrollmentScreen.js not found at $target"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $target $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Step 3B.2D camera selector..."

$content = Get-Content $target -Raw

# 1. Add camera device state.
$stateMarker = @'
  const [cameraError, setCameraError] =
    useState('');

  const [aiStatus, setAiStatus] =
'@

$stateReplacement = @'
  const [cameraError, setCameraError] =
    useState('');

  const [cameraDevices, setCameraDevices] =
    useState([]);

  const [selectedCameraId, setSelectedCameraId] =
    useState('');

  const [aiStatus, setAiStatus] =
'@

if ($content.Contains($stateMarker)) {
  $content = $content.Replace(
    $stateMarker,
    $stateReplacement
  )
}
elseif ($content -notmatch 'cameraDevices') {
  throw "Could not locate camera state block."
}

# 2. Make getUserMedia prefer the user-selected device.
$constraintsMarker = @'
        const stream =
          await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: {
              facingMode: 'user',
              width: { ideal: 640 },
              height: { ideal: 480 },
            },
          });
'@

$constraintsReplacement = @'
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
'@

if ($content.Contains($constraintsMarker)) {
  $content = $content.Replace(
    $constraintsMarker,
    $constraintsReplacement
  )
}
elseif ($content -notmatch 'deviceId:\s*\{\s*exact:\s*selectedCameraId') {
  throw "Could not locate getUserMedia constraints."
}

# 3. Enumerate cameras after permission and remember active camera.
$readyMarker = @'
        await video.play();

        if (!cancelled) {
          setCameraStatus('ready');
          setLiveMessage(
            'Camera ready. Waiting for the local AI model...'
          );
        }
'@

$readyReplacement = @'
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
'@

if ($content.Contains($readyMarker)) {
  $content = $content.Replace(
    $readyMarker,
    $readyReplacement
  )
}
elseif ($content -notmatch 'enumerateDevices') {
  throw "Could not locate camera-ready block."
}

# 4. Restart camera when selected device changes.
$dependencyMarker = @'
  }, [checkingSession]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      checkingSession
'@

$dependencyReplacement = @'
  }, [
    checkingSession,
    selectedCameraId,
  ]);

  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      checkingSession
'@

if ($content.Contains($dependencyMarker)) {
  $content = $content.Replace(
    $dependencyMarker,
    $dependencyReplacement
  )
}
elseif ($content -notmatch '\[\s*checkingSession,\s*selectedCameraId,\s*\]') {
  throw "Could not update camera effect dependencies."
}

# 5. Add camera-selection handler.
$handlerMarker = @'
  function resetProgressRefs() {
'@

$handlerReplacement = @'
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
'@

if ($content.Contains($handlerMarker)) {
  $content = $content.Replace(
    $handlerMarker,
    $handlerReplacement
  )
}
elseif ($content -notmatch 'handleCameraSelection') {
  throw "Could not add camera selection handler."
}

# 6. Add selector below the camera status row.
$renderMarker = @'
            <Text style={styles.statusText}>
              {cameraError ||
                aiError ||
                liveMessage}
            </Text>
          </View>
        </View>

        {Platform.OS !== 'web' ? (
'@

$renderReplacement = @'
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
'@

if ($content.Contains($renderMarker)) {
  $content = $content.Replace(
    $renderMarker,
    $renderReplacement
  )
}
elseif ($content -notmatch 'cameraSelectorRow') {
  throw "Could not locate camera status rendering block."
}

# 7. Add selector styles.
$styleMarker = @'
  challengeCard: {
'@

$styleReplacement = @'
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
'@

if ($content.Contains($styleMarker)) {
  $content = $content.Replace(
    $styleMarker,
    $styleReplacement
  )
}
elseif ($content -notmatch 'cameraSelectorLabel') {
  throw "Could not add camera selector styles."
}

Set-Content -Path $target -Value $content -Encoding UTF8

Write-Host "Updated: $target"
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
    Join-Path $project 'dist-face-step3b2d-camera-selector-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."
  npx expo export `
    --platform web `
    --output-dir dist-face-step3b2d-camera-selector-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3B.2D camera selector installed successfully."
  Write-Host "Users can now choose the desired webcam from inside SecureVote."
  Write-Host "Switching cameras resets any in-progress liveness challenge."
  Write-Host "Voting, ballot, blockchain, OTP and admin code were not modified."
}
finally {
  Pop-Location
}
