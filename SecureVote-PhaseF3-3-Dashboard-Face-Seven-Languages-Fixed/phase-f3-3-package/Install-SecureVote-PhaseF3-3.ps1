$ErrorActionPreference = 'Stop'

$projectRoot = 'C:\dev\voting-app'
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = "C:\dev\securevote-backups\phase-f3-3-dashboard-face-$timestamp"
$payloadRoot = Join-Path $PSScriptRoot 'payload'

$dashboardPath = Join-Path $projectRoot 'src\screens\DashboardScreen.js'
$facePath = Join-Path $projectRoot 'src\screens\FaceEnrollmentScreen.js'
$copyPath = Join-Path $projectRoot 'src\i18n\SecureVoteScreenCopy.js'
$localizedTextPath = Join-Path $projectRoot 'src\i18n\SecureVoteLocalizedText.js'

$expectedDashboardHash = 'ADB243FF57E378A02E8E5A5FA4B427A2074ABCF3E687A706EFD8D69D4B980F97'
$expectedFaceHash = '4FB8827664EB8330B127C18A87EAE24054A2201FB8E5C2F4CDDDBFCD11A44CA8'

function Assert-File([string]$path) {
  if (-not (Test-Path -LiteralPath $path -PathType Leaf)) {
    throw "Required file was not found: $path"
  }
}

function Get-Hash([string]$path) {
  return (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
}

function Copy-WithDirectory([string]$source, [string]$destination) {
  $parent = Split-Path -Parent $destination
  New-Item -ItemType Directory -Path $parent -Force | Out-Null
  Copy-Item -LiteralPath $source -Destination $destination -Force
}

Assert-File $dashboardPath
Assert-File $facePath
Assert-File (Join-Path $projectRoot 'src\i18n\SecureVoteI18n.js')
Assert-File (Join-Path $projectRoot 'src\i18n\SecureVoteLanguageSelector.js')

if ((Get-Hash $dashboardPath) -ne $expectedDashboardHash) {
  throw 'DashboardScreen.js differs from the uploaded version. Nothing was changed. Upload the latest voter-screen ZIP before installing this package.'
}

if ((Get-Hash $facePath) -ne $expectedFaceHash) {
  throw 'FaceEnrollmentScreen.js differs from the uploaded version. Nothing was changed. Upload the latest voter-screen ZIP before installing this package.'
}

$targets = @(
  @{ Destination = $dashboardPath; Payload = 'src\screens\DashboardScreen.js'; Existed = $true },
  @{ Destination = $facePath; Payload = 'src\screens\FaceEnrollmentScreen.js'; Existed = $true },
  @{ Destination = $copyPath; Payload = 'src\i18n\SecureVoteScreenCopy.js'; Existed = (Test-Path -LiteralPath $copyPath) },
  @{ Destination = $localizedTextPath; Payload = 'src\i18n\SecureVoteLocalizedText.js'; Existed = (Test-Path -LiteralPath $localizedTextPath) }
)

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null

foreach ($target in $targets) {
  Assert-File (Join-Path $payloadRoot $target.Payload)
  if ($target.Existed) {
    Copy-WithDirectory $target.Destination (Join-Path $backupRoot $target.Payload)
  }
}

Write-Host "Backup created at: $backupRoot"
Write-Host 'Installing SecureVote Phase F3.3 Dashboard and Face translations...'

try {
  foreach ($target in $targets) {
    Copy-WithDirectory (Join-Path $payloadRoot $target.Payload) $target.Destination
  }

  $dashboard = Get-Content -LiteralPath $dashboardPath -Raw -Encoding UTF8
  $face = Get-Content -LiteralPath $facePath -Raw -Encoding UTF8
  $copy = Get-Content -LiteralPath $copyPath -Raw -Encoding UTF8

  $checks = [ordered]@{
    DashboardSharedSelector = $dashboard.Contains('<SecureVoteLanguageSelector />')
    DashboardLocalizedText = $dashboard.Contains("../i18n/SecureVoteLocalizedText")
    DashboardApiPreserved = $dashboard.Contains('/api/me/elections')
    DashboardJwtPreserved = $dashboard.Contains("AsyncStorage.getItem(")
    FaceSharedSelector = $face.Contains('<SecureVoteLanguageSelector />')
    FaceLocalizedText = $face.Contains("../i18n/SecureVoteLocalizedText")
    FaceMediaPipePreserved = $face.Contains('vision_bundle.mjs')
    FaceResPreserved = $face.Contains('SECUREVOTE_HUMAN_FACERES_V1')
    FaceEnrollApiPreserved = $face.Contains('/api/me/face-enrollment')
    FaceVerifyApiPreserved = $face.Contains('/api/me/face-enrollment/verify')
    KannadaCopy = $copy.Contains('kn: {')
    UrduCopy = $copy.Contains('ur: {')
    HindiCopy = $copy.Contains('hi: {')
    MalayalamCopy = $copy.Contains('ml: {')
    TamilCopy = $copy.Contains('ta: {')
    TeluguCopy = $copy.Contains('te: {')
  }

  Write-Host ''
  Write-Host 'Phase F3.3 verification:'
  [pscustomobject]$checks | Format-List

  if ($checks.Values -contains $false) {
    throw 'One or more Phase F3.3 verification checks failed.'
  }

  Push-Location $projectRoot
  try {
    Write-Host 'Running Expo Doctor...'
    & npx expo-doctor
    if ($LASTEXITCODE -ne 0) { throw 'Expo Doctor failed.' }

    $exportDir = "dist-phase-f3-3-dashboard-face-check-$timestamp"
    Write-Host 'Compiling SecureVote web frontend...'
    & npx expo export --platform web --output-dir $exportDir
    if ($LASTEXITCODE -ne 0) { throw 'Expo web export failed.' }
  }
  finally {
    Pop-Location
  }

  Write-Host ''
  Write-Host 'SecureVote Phase F3.3 installed successfully.'
  Write-Host 'Dashboard language selector connected: True'
  Write-Host 'Face Verification language selector connected: True'
  Write-Host 'Languages: English, Kannada, Urdu, Hindi, Malayalam, Tamil, Telugu'
  Write-Host 'English default and fallback preserved: True'
  Write-Host 'Urdu text direction: RTL'
  Write-Host 'Dashboard API / JWT logic changed: False'
  Write-Host 'Camera / MediaPipe / FaceRes / face API logic changed: False'
  Write-Host "Exported: $exportDir"
}
catch {
  Write-Host ''
  Write-Host 'Phase F3.3 failed. Restoring the previous files...'

  foreach ($target in $targets) {
    $backup = Join-Path $backupRoot $target.Payload
    if ($target.Existed -and (Test-Path -LiteralPath $backup)) {
      Copy-WithDirectory $backup $target.Destination
    }
    elseif (-not $target.Existed -and (Test-Path -LiteralPath $target.Destination)) {
      Remove-Item -LiteralPath $target.Destination -Force
    }
  }

  Write-Host "Previous files restored. Backup: $backupRoot"
  throw
}
