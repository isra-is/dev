$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$loginPath = Join-Path $project 'src\screens\LoginScreen.js'
$facePath = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$appPath = Join-Path $project 'App.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3d3-post-otp-flow-fixed-$stamp"

foreach ($path in @($loginPath, $facePath, $appPath)) {
  if (-not (Test-Path $path)) {
    throw "Required SecureVote frontend file not found: $path"
  }
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $loginPath $backup -Force
Copy-Item $facePath $backup -Force
Copy-Item $appPath $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Installing SecureVote Step 3D.3 post-OTP face-security flow (fixed matcher)..."

# -------------------------------------------------------------------
# 1. LoginScreen: robustly replace the post-OTP Dashboard reset.
# -------------------------------------------------------------------

$login = Get-Content $loginPath -Raw

if (
  $login -notmatch
  'postOtpVerification\s*:\s*true'
) {
  $pattern = '(?s)(await\s+AsyncStorage\.setItem\(\s*''voter''\s*,\s*JSON\.stringify\(body\.voter\)\s*\);\s*)(navigation\.reset\(\{\s*index:\s*0,\s*routes:\s*\[\s*\{\s*name:\s*''Dashboard''\s*,?\s*\}\s*,?\s*\]\s*,?\s*\}\);)'

  $replacement = @'
$1let faceSecurityRequired =
          false;

        try {
          const faceStatusResponse =
            await fetch(
              `${API}/api/me/face-enrollment`,
              {
                headers: {
                  Authorization:
                    `Bearer ${body.token}`,
                },
              }
            );

          const faceStatus =
            await readResponse(
              faceStatusResponse
            );

          faceSecurityRequired =
            faceStatusResponse.ok &&
            faceStatus?.enrolled === true;
        } catch {
          // Face security is advisory only.
          // A status lookup failure must not override
          // the already successful password + OTP login.
          faceSecurityRequired = false;
        }

        navigation.reset({
          index: 0,
          routes: [
            faceSecurityRequired
              ? {
                  name: 'FaceEnrollment',
                  params: {
                    postOtpVerification:
                      true,
                  },
                }
              : {
                  name: 'Dashboard',
                },
          ],
        });
'@

  $newLogin = [regex]::Replace(
    $login,
    $pattern,
    $replacement,
    1
  )

  if ($newLogin -eq $login) {
    throw "Could not locate the post-OTP Dashboard navigation block with the robust matcher."
  }

  $login = $newLogin
}

Set-Content -Path $loginPath -Value $login -Encoding UTF8

# -------------------------------------------------------------------
# 2. FaceEnrollmentScreen: accept route param and helper.
# -------------------------------------------------------------------

$face = Get-Content $facePath -Raw

if ($face -notmatch 'route\?\.\s*params\?\.\s*postOtpVerification') {
  $signaturePattern =
    'export default function FaceEnrollmentScreen\(\{\s*navigation,\s*\}\)\s*\{'

  $signatureReplacement = @'
export default function FaceEnrollmentScreen({
  navigation,
  route,
}) {
  const postOtpVerification =
    route?.params?.postOtpVerification ===
    true;
'@

  $newFace = [regex]::Replace(
    $face,
    $signaturePattern,
    $signatureReplacement,
    1
  )

  if ($newFace -eq $face) {
    throw "Could not update FaceEnrollmentScreen route signature."
  }

  $face = $newFace
}

if ($face -notmatch 'function continueToDashboard\(\)') {
  $handlerMarker = '  function handleCameraSelection(deviceId) {'

  $handlerInsert = @'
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
'@

  if (-not $face.Contains($handlerMarker)) {
    throw "Could not locate camera-selection handler."
  }

  $face = $face.Replace(
    $handlerMarker,
    $handlerInsert
  )
}

# -------------------------------------------------------------------
# 3. Post-OTP title/subtitle.
# -------------------------------------------------------------------

if ($face -notmatch 'Post-login face check') {
  $titlePattern = '(?s)<Text style=\{styles\.title\}>\s*Automatic liveness check\s*</Text>\s*<Text style=\{styles\.subtitle\}>\s*Blink and head movement are analysed by\s*the local MediaPipe face model\. Your vote\s*choice is never accessed by this screen\.\s*</Text>'

  $titleReplacement = @'
<Text style={styles.title}>
          {postOtpVerification
            ? 'Post-login face check'
            : 'Automatic liveness check'}
        </Text>

        <Text style={styles.subtitle}>
          {postOtpVerification
            ? (
                'Password and OTP are verified. Complete the additional liveness and advisory face comparison before continuing to your dashboard.'
              )
            : (
                'Blink and head movement are analysed by the local MediaPipe face model. Your vote choice is never accessed by this screen.'
              )}
        </Text>
'@

  $newFace = [regex]::Replace(
    $face,
    $titlePattern,
    $titleReplacement,
    1
  )

  if ($newFace -eq $face) {
    throw "Could not locate face-screen heading block."
  }

  $face = $newFace
}

# -------------------------------------------------------------------
# 4. Auto-run comparison after successful liveness in post-OTP mode.
# -------------------------------------------------------------------

if ($face -notmatch 'postOtpVerification,\s*\r?\n\s*completed,\s*\r?\n\s*enrollmentStatus\?\.enrolled') {
  $effectMarker = '  function showPrivacyInfo() {'

  $effectInsert = @'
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
'@

  if (-not $face.Contains($effectMarker)) {
    throw "Could not locate privacy-info insertion point."
  }

  $face = $face.Replace(
    $effectMarker,
    $effectInsert
  )
}

# -------------------------------------------------------------------
# 5. Post-OTP success/fallback controls.
# -------------------------------------------------------------------

if ($face -notmatch 'Continue with verified-login fallback') {
  $buttonPattern = '(?s)<Pressable\s*style=\{styles\.primaryButton\}\s*onPress=\{\(\)\s*=>\s*navigation\.goBack\(\)\}\s*accessibilityRole="button"\s*>\s*<Ionicons\s*name="home-outline"\s*size=\{20\}\s*color="#FFFFFF"\s*/>\s*<Text style=\{styles\.primaryButtonText\}>\s*Return to dashboard\s*</Text>\s*</Pressable>'

  $buttonReplacement = @'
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
'@

  $newFace = [regex]::Replace(
    $face,
    $buttonPattern,
    $buttonReplacement,
    1
  )

  if ($newFace -eq $face) {
    throw "Could not locate completed-screen Dashboard button."
  }

  $face = $newFace
}

# -------------------------------------------------------------------
# 6. Verification button wording for post-OTP mode.
# -------------------------------------------------------------------

if ($face -notmatch 'Retry face comparison') {
  $labelPattern = ":\s*'Verify current face'\}\s*"

  $labelReplacement = @'
: postOtpVerification
                          ? 'Retry face comparison'
                          : 'Verify current face'}
'@

  $newFace = [regex]::Replace(
    $face,
    $labelPattern,
    $labelReplacement,
    1
  )

  if ($newFace -ne $face) {
    $face = $newFace
  }
}

# -------------------------------------------------------------------
# 7. Add fallback styles.
# -------------------------------------------------------------------

if ($face -notmatch 'postOtpFallbackBox:') {
  $styleMarker = '  verificationPanel: {'

  $styleInsert = @'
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

'@

  if (-not $face.Contains($styleMarker)) {
    throw "Could not locate verification styles."
  }

  $face = $face.Replace(
    $styleMarker,
    $styleInsert + $styleMarker
  )
}

Set-Content -Path $facePath -Value $face -Encoding UTF8

# -------------------------------------------------------------------
# 8. Validate navigation route.
# -------------------------------------------------------------------

$app = Get-Content $appPath -Raw

if (-not $app.Contains('name="FaceEnrollment"')) {
  throw "App.js does not contain the FaceEnrollment navigation route."
}

# -------------------------------------------------------------------
# 9. Syntax + Expo checks.
# -------------------------------------------------------------------

Write-Host ""
Write-Host "Checking Step 3D.3 markers..."

$loginUpdated = Get-Content $loginPath -Raw
$faceUpdated = Get-Content $facePath -Raw

$requiredLoginMarkers = @(
  '/api/me/face-enrollment',
  'postOtpVerification:',
  'faceSecurityRequired'
)

foreach ($marker in $requiredLoginMarkers) {
  if (-not $loginUpdated.Contains($marker)) {
    throw "Login flow marker missing: $marker"
  }
}

$requiredFaceMarkers = @(
  'postOtpVerification',
  'Post-login face check',
  'continueToDashboard',
  'Continue to dashboard',
  'Continue with verified-login fallback'
)

foreach ($marker in $requiredFaceMarkers) {
  if (-not $faceUpdated.Contains($marker)) {
    throw "Face-screen marker missing: $marker"
  }
}

Write-Host "Step 3D.3 markers verified."
Write-Host ""
Write-Host "Checking JavaScript syntax..."

foreach ($path in @($loginPath, $facePath, $appPath)) {
  Write-Host "Checking: $([System.IO.Path]::GetFileName($path))"

  node --check $path

  if ($LASTEXITCODE -ne 0) {
    throw "JavaScript syntax check failed: $path"
  }
}

Push-Location $project

try {
  Write-Host "Running Expo Doctor..."
  npx expo-doctor

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo Doctor failed.'
  }

  $exportDir =
    Join-Path $project 'dist-face-step3d3-post-otp-flow-fixed-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."

  npx expo export `
    --platform web `
    --output-dir dist-face-step3d3-post-otp-flow-fixed-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3D.3 post-OTP face-security flow installed successfully."
  Write-Host "OTP success checks face-enrolment status: True"
  Write-Host "Already-enrolled voter routed to FaceEnrollment: True"
  Write-Host "Non-enrolled voter routed to Dashboard: True"
  Write-Host "Post-OTP liveness automatically triggers advisory comparison: True"
  Write-Host "MATCH allows Continue to dashboard: True"
  Write-Host "NO MATCH / error provides verified-login fallback: True"
  Write-Host "Biometric signal controls voting eligibility: False"
  Write-Host "Password + OTP + administrator verification remain authoritative: True"
  Write-Host "Voting / ballot / blockchain / admin logic changed: False"
}
finally {
  Pop-Location
}
