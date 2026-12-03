[CmdletBinding()]
param(
  [string]$ProjectRoot = 'C:\dev\voting-app',
  [string]$BackupBase = 'C:\dev\securevote-backups',
  [string]$ReportBase = 'C:\dev\securevote-reports'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step {
  param([string]$Message)
  Write-Host "`n$Message" -ForegroundColor Cyan
}

if (-not (Test-Path -LiteralPath $ProjectRoot -PathType Container)) {
  throw "SecureVote frontend was not found at: $ProjectRoot"
}

$packagePath = Join-Path $ProjectRoot 'package.json'
if (-not (Test-Path -LiteralPath $packagePath -PathType Leaf)) {
  throw "package.json is missing from: $ProjectRoot"
}

$packageJson = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json
if ($packageJson.name -ne 'voting-app' -or -not $packageJson.dependencies.expo) {
  throw "The selected folder does not look like SecureVote: $ProjectRoot"
}

$screenFiles = @(
  'src\screens\AdminAuditReportsScreen.js',
  'src\screens\AdminBlockchainScreen.js',
  'src\screens\AdminDashboardScreen.js',
  'src\screens\AdminElectionManagementScreen.js',
  'src\screens\AdminLoginScreen.js',
  'src\screens\AdminVoterVerificationScreen.js',
  'src\screens\CandidatesScreen.js',
  'src\screens\DashboardScreen.js',
  'src\screens\FaceEnrollmentScreen.js',
  'src\screens\LoginScreen.js',
  'src\screens\RegisterScreen.js',
  'src\screens\ResultsScreen.js',
  'src\screens\ReviewVoteScreen.js'
)

foreach ($relativePath in $screenFiles) {
  $fullPath = Join-Path $ProjectRoot $relativePath
  if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
    throw "Required SecureVote screen is missing: $fullPath"
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "central-api-config-step2b-$timestamp"
$reportRoot = Join-Path $ReportBase "central-api-config-step2b-$timestamp"
$exportRoot = Join-Path $reportRoot 'web-export'
$configRelativePath = 'src\config\api.js'
$configPath = Join-Path $ProjectRoot $configRelativePath
$envExamplePath = Join-Path $ProjectRoot '.env.example'

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$configExisted = Test-Path -LiteralPath $configPath -PathType Leaf
$envExampleExisted = Test-Path -LiteralPath $envExamplePath -PathType Leaf

$filesToBackup = @($screenFiles)
if ($configExisted) { $filesToBackup += $configRelativePath }
if ($envExampleExisted) { $filesToBackup += '.env.example' }

foreach ($relativePath in $filesToBackup) {
  $sourcePath = Join-Path $ProjectRoot $relativePath
  $backupPath = Join-Path $backupRoot $relativePath
  $backupParent = Split-Path -Parent $backupPath
  New-Item -ItemType Directory -Path $backupParent -Force | Out-Null
  Copy-Item -LiteralPath $sourcePath -Destination $backupPath -Force
}

$apiDeclarationPattern = @'
(?ms)^const API\s*=\s*Platform\.OS\s*===\s*'web'\s*\?\s*'http://localhost:4000'\s*:\s*'http://10\.145\.149\.87:4000';\s*
'@
$apiDeclarationPattern = $apiDeclarationPattern.Trim()

$apiConfigSource = @'
import { Platform } from 'react-native';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();

const developmentApiUrl =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://10.145.149.87:4000';

export const API = (configuredApiUrl || developmentApiUrl)
  .replace(/\/+$/, '');
'@

$envExampleSource = @'
# SecureVote public frontend configuration.
# Copy this file to .env.local only when an API override is needed.
# Replace the example address with the backend host available to the device.
# EXPO_PUBLIC_API_URL=http://192.168.1.100:4000
# Production example: EXPO_PUBLIC_API_URL=https://api.securevote.example
'@

$changedScreens = New-Object System.Collections.Generic.List[string]

try {
  Write-Step 'Creating the shared SecureVote API configuration...'
  $configParent = Split-Path -Parent $configPath
  New-Item -ItemType Directory -Path $configParent -Force | Out-Null
  [System.IO.File]::WriteAllText($configPath, $apiConfigSource + "`n", $utf8NoBom)
  [System.IO.File]::WriteAllText($envExamplePath, $envExampleSource + "`n", $utf8NoBom)

  Write-Step 'Connecting every frontend screen to the shared API configuration...'
  foreach ($relativePath in $screenFiles) {
    $fullPath = Join-Path $ProjectRoot $relativePath
    $source = [System.IO.File]::ReadAllText($fullPath, $utf8Strict)
    $matches = [regex]::Matches($source, $apiDeclarationPattern)

    if ($matches.Count -ne 1) {
      throw "Expected exactly one old API declaration in $relativePath, found $($matches.Count)."
    }

    $replacement = "import { API } from '../config/api';`r`n`r`n"
    $updated = [regex]::Replace($source, $apiDeclarationPattern, $replacement)
    [System.IO.File]::WriteAllText($fullPath, $updated, $utf8NoBom)
    $changedScreens.Add($relativePath)
    Write-Host "Connected: $relativePath" -ForegroundColor Green
  }

  Write-Step 'Verifying centralized API markers...'
  if ($changedScreens.Count -ne 13) {
    throw "Expected 13 connected screens, found $($changedScreens.Count)."
  }

  $screenSources = @()
  foreach ($relativePath in $screenFiles) {
    $screenSource = [System.IO.File]::ReadAllText(
      (Join-Path $ProjectRoot $relativePath),
      $utf8Strict
    )
    $screenSources += $screenSource

    $importCount = ([regex]::Matches(
      $screenSource,
      [regex]::Escape("import { API } from '../config/api';")
    )).Count

    if ($importCount -ne 1) {
      throw "Shared API import verification failed: $relativePath"
    }

    if ($screenSource -match 'http://(?:localhost|10\.145\.149\.87):4000') {
      throw "A hard-coded API address remains in: $relativePath"
    }
  }

  $configVerification = [System.IO.File]::ReadAllText($configPath, $utf8Strict)
  if ($configVerification -notmatch 'process\.env\.EXPO_PUBLIC_API_URL') {
    throw 'EXPO_PUBLIC_API_URL configuration marker is missing.'
  }
  if ($configVerification -notmatch "Platform\.OS === 'web'") {
    throw 'Web development fallback marker is missing.'
  }
  if ($configVerification -notmatch '10\.145\.149\.87:4000') {
    throw 'Current phone development fallback is missing.'
  }

  $logicMarkers = @(
    '/api/register',
    '/api/login',
    '/api/login/verify',
    '/api/me',
    '/api/me/face-enrollment',
    '/api/me/face-enrollment/verify',
    '/api/admin/login',
    '/api/admin/blockchain'
  )

  $combinedScreenSource = $screenSources -join "`n"
  foreach ($marker in $logicMarkers) {
    if ($combinedScreenSource -notmatch [regex]::Escape($marker)) {
      throw "Important API endpoint marker is missing after conversion: $marker"
    }
  }

  Write-Step 'Checking JavaScript syntax...'
  $javaScriptFiles = @((Join-Path $ProjectRoot 'App.js'))
  $javaScriptFiles += Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'src') -Recurse -File -Filter '*.js' |
    ForEach-Object { $_.FullName }

  foreach ($javaScriptFile in $javaScriptFiles) {
    & node --check $javaScriptFile
    if ($LASTEXITCODE -ne 0) {
      throw "JavaScript syntax verification failed: $javaScriptFile"
    }
  }

  Push-Location $ProjectRoot
  try {
    Write-Step 'Running Expo Doctor...'
    & npx expo-doctor
    if ($LASTEXITCODE -ne 0) {
      throw "Expo Doctor failed with exit code $LASTEXITCODE."
    }

    Write-Step 'Compiling SecureVote web frontend...'
    & npx expo export --platform web --output-dir $exportRoot
    if ($LASTEXITCODE -ne 0) {
      throw "Expo web export failed with exit code $LASTEXITCODE."
    }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    project_root = $ProjectRoot
    central_config = $configRelativePath
    environment_override = 'EXPO_PUBLIC_API_URL'
    connected_screens = $changedScreens.Count
    web_fallback = 'http://localhost:4000'
    native_fallback = 'http://10.145.149.87:4000'
    endpoint_markers_preserved = $true
    javascript_syntax_passed = $true
    expo_doctor_passed = $true
    web_export_passed = $true
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'central-api-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE CENTRAL API CONFIGURATION PASSED." -ForegroundColor Green
  Write-Host "Connected screens: $($changedScreens.Count)"
  Write-Host 'Environment override: EXPO_PUBLIC_API_URL'
  Write-Host 'All existing API endpoint markers preserved: True'
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
  Write-Host 'Authentication, voting, face, database, admin and blockchain behavior were not changed.'
} catch {
  Write-Host "`nCentral API setup failed. Restoring previous frontend files..." -ForegroundColor Yellow

  foreach ($relativePath in $screenFiles) {
    $backupPath = Join-Path $backupRoot $relativePath
    $originalPath = Join-Path $ProjectRoot $relativePath
    if (Test-Path -LiteralPath $backupPath -PathType Leaf) {
      Copy-Item -LiteralPath $backupPath -Destination $originalPath -Force
    }
  }

  if ($configExisted) {
    Copy-Item -LiteralPath (Join-Path $backupRoot $configRelativePath) -Destination $configPath -Force
  } elseif (Test-Path -LiteralPath $configPath) {
    Remove-Item -LiteralPath $configPath -Force
  }

  if ($envExampleExisted) {
    Copy-Item -LiteralPath (Join-Path $backupRoot '.env.example') -Destination $envExamplePath -Force
  } elseif (Test-Path -LiteralPath $envExamplePath) {
    Remove-Item -LiteralPath $envExamplePath -Force
  }

  Write-Host "Previous files restored. Backup: $backupRoot" -ForegroundColor Red
  throw
}
