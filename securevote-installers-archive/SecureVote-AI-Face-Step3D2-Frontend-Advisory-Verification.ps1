$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$target = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3d2-frontend-verify-$stamp"

if (-not (Test-Path $target)) {
  throw "SecureVote FaceEnrollmentScreen.js not found at $target"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $target $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Step 3D.2 frontend advisory face verification..."

$content = Get-Content $target -Raw

# ------------------------------------------------------------
# 1. Add verification in-flight ref.
# ------------------------------------------------------------
$refMarker = @'
  const humanRef = useRef(null);
  const enrollmentInFlightRef = useRef(false);
'@

$refReplacement = @'
  const humanRef = useRef(null);
  const enrollmentInFlightRef = useRef(false);
  const verificationInFlightRef = useRef(false);
'@

if ($content.Contains($refMarker)) {
  $content = $content.Replace(
    $refMarker,
    $refReplacement
  )
}
elseif ($content -notmatch 'verificationInFlightRef') {
  throw "Could not locate Human/enrolment refs."
}

# ------------------------------------------------------------
# 2. Add verification state.
# ------------------------------------------------------------
$stateMarker = @'
  const [
    enrollmentMessage,
    setEnrollmentMessage,
  ] = useState(
    'Checking secure face-enrolment status...'
  );

  useEffect(() => {
'@

$stateReplacement = @'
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
'@

if ($content.Contains($stateMarker)) {
  $content = $content.Replace(
    $stateMarker,
    $stateReplacement
  )
}
elseif ($content -notmatch 'verificationState') {
  throw "Could not locate enrollment state block."
}

# ------------------------------------------------------------
# 3. Reset comparison result on camera change.
# ------------------------------------------------------------
$cameraMarker = @'
    setCompleted(false);
    setPhase('position');
    setCameraError('');
'@

$cameraReplacement = @'
    setCompleted(false);
    setPhase('position');
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage(
      'Complete liveness again before comparing the newly selected camera face.'
    );
    setCameraError('');
'@

if ($content.Contains($cameraMarker)) {
  $content = $content.Replace(
    $cameraMarker,
    $cameraReplacement
  )
}

# ------------------------------------------------------------
# 4. Reset verification when a new liveness run starts/restarts.
# ------------------------------------------------------------
$startMarker = @'
  function startAutomaticLiveness() {
    resetProgressRefs();
    challengeStartedAtRef.current =
      performance.now();

    setCompleted(false);
'@

$startReplacement = @'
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
'@

if ($content.Contains($startMarker)) {
  $content = $content.Replace(
    $startMarker,
    $startReplacement
  )
}

$restartMarker = @'
  function restartAutomaticLiveness() {
    setStarted(false);
    setCompleted(false);
'@

$restartReplacement = @'
  function restartAutomaticLiveness() {
    setVerificationState('idle');
    setVerificationResult(null);
    setVerificationMessage(
      'Complete the liveness sequence before face comparison.'
    );
    setStarted(false);
    setCompleted(false);
'@

if ($content.Contains($restartMarker)) {
  $content = $content.Replace(
    $restartMarker,
    $restartReplacement
  )
}

# ------------------------------------------------------------
# 5. Make Human loader usable by both enrolment and verification.
# ------------------------------------------------------------
$humanMarker = @'
  async function ensureHumanFaceRes() {
    if (humanRef.current) {
      return humanRef.current;
    }

    setEnrollmentState('preparing');
    setEnrollmentMessage(
      'Loading the local Human FaceRes identity model...'
    );
'@

$humanReplacement = @'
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
'@

if ($content.Contains($humanMarker)) {
  $content = $content.Replace(
    $humanMarker,
    $humanReplacement
  )
}
elseif ($content -notmatch 'forVerification = false') {
  throw "Could not update Human FaceRes loader."
}

# ------------------------------------------------------------
# 6. Add live face verification function before processResult.
# ------------------------------------------------------------
$processMarker = @'
  function processResult(result) {
'@

$verifyFunction = @'
  async function verifyFaceAgainstEncryptedTemplate() {
    if (
      verificationInFlightRef.current ||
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
      setVerificationMessage(
        'Generating a temporary current FaceRes descriptor locally...'
      );

      const result =
        await human.detect(video);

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

      descriptor =
        embedding.map((value) =>
          Number(value)
        );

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
        `${API}/api/me/face-enrollment/verify`,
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

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data?.error ||
            'Face comparison failed.'
        );
      }

      setVerificationResult(data);

      if (data.face_signal_match) {
        setVerificationState('match');
        setVerificationMessage(
          'Advisory face signal matched the encrypted enrolled template.'
        );
      } else {
        setVerificationState('no-match');
        setVerificationMessage(
          'Advisory face signal did not meet the current academic comparison threshold.'
        );
      }
    } catch (error) {
      setVerificationState('error');
      setVerificationResult(null);
      setVerificationMessage(
        error?.message ||
          'Unable to compare the current face.'
      );
    } finally {
      if (descriptor) {
        descriptor.fill(0);
      }

      if (embedding) {
        try {
          embedding.fill(0);
        } catch {
          // Best-effort cleanup of temporary browser-memory biometric data.
        }
      }

      embedding = null;
      descriptor = null;
      verificationInFlightRef.current = false;
    }
  }

'@

if (-not $content.Contains('verifyFaceAgainstEncryptedTemplate')) {
  if (-not $content.Contains($processMarker)) {
    throw "Could not locate processResult insertion point."
  }

  $content = $content.Replace(
    $processMarker,
    $verifyFunction + $processMarker
  )
}

# ------------------------------------------------------------
# 7. Add verification UI after enrollment panel.
# ------------------------------------------------------------
$uiMarker = @'
            </View>

            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.goBack()}
'@

$verificationUi = @'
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
                      Advisory face comparison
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

                {verificationResult ? (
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
                    This is an advisory academic identity signal only.
                    Password, OTP and administrator verification remain
                    authoritative. No raw photograph is uploaded.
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
                  accessibilityLabel="Compare current face with enrolled encrypted template"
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
                        : 'Verify current face'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            <Pressable
              style={styles.primaryButton}
              onPress={() => navigation.goBack()}
'@

if (-not $content.Contains('styles.verificationPanel')) {
  if (-not $content.Contains($uiMarker)) {
    throw "Could not locate completed-screen UI insertion point."
  }

  $content = $content.Replace(
    $uiMarker,
    $verificationUi
  )
}

# ------------------------------------------------------------
# 8. Add styles.
# ------------------------------------------------------------
$styleMarker = @'
  enrolledAtText: {
'@

$styles = @'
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
  },
'@

if (-not $content.Contains('verificationPanelMatch:')) {
  if (-not $content.Contains($styleMarker)) {
    throw "Could not locate verification style insertion point."
  }

  $content = $content.Replace(
    $styleMarker,
    $styles + $styleMarker
  )
}

Set-Content -Path $target -Value $content -Encoding UTF8

Write-Host "Updated: $target"
Write-Host ""
Write-Host "Checking Step 3D.2 markers..."

$updated = Get-Content $target -Raw

$required = @(
  'verificationInFlightRef',
  'verifyFaceAgainstEncryptedTemplate',
  '/api/me/face-enrollment/verify',
  'Advisory face comparison',
  'Verify current face',
  'verificationResult.similarity',
  'descriptor.fill(0)'
)

foreach ($marker in $required) {
  if (-not $updated.Contains($marker)) {
    throw "Step 3D.2 marker missing: $marker"
  }
}

Write-Host "Step 3D.2 markers verified."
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
    Join-Path $project 'dist-face-step3d2-advisory-verify-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."

  npx expo export `
    --platform web `
    --output-dir dist-face-step3d2-advisory-verify-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3D.2 frontend advisory face verification installed successfully."
  Write-Host "Requires liveness before comparison: True"
  Write-Host "Uses current temporary Human FaceRes descriptor: True"
  Write-Host "Compares against encrypted enrolled template via backend: True"
  Write-Host "Displays similarity and academic threshold: True"
  Write-Host "Raw image upload/storage added: False"
  Write-Host "Comparison controls voting eligibility: False"
  Write-Host "Password + OTP + administrator verification remain authoritative: True"
  Write-Host "Voting / ballot / blockchain / admin logic changed: False"
  Write-Host ""
  Write-Host "Next: open SecureVote, pass liveness, and click 'Verify current face'."
}
finally {
  Pop-Location
}
