$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$target = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$bundleSource = Join-Path $project 'node_modules\@mediapipe\tasks-vision\vision_bundle.mjs'
$publicDir = Join-Path $project 'public\mediapipe'
$bundleDest = Join-Path $publicDir 'vision_bundle.mjs'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3b2c-metro-fix-$stamp"

if (-not (Test-Path $project)) {
  throw "SecureVote frontend not found at $project"
}

if (-not (Test-Path $target)) {
  throw "FaceEnrollmentScreen.js not found at $target"
}

if (-not (Test-Path $bundleSource)) {
  throw "MediaPipe browser bundle not found at $bundleSource"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $target $backup -Force

New-Item -ItemType Directory -Path $publicDir -Force | Out-Null
Copy-Item $bundleSource $bundleDest -Force

Write-Host "Backup created at: $backup"
Write-Host "Copied MediaPipe browser bundle to: $bundleDest"
Write-Host "Applying Expo Metro compatibility fix..."

$content = Get-Content $target -Raw

$oldImport = @'
import {
  FaceLandmarker,
  FilesetResolver,
} from '@mediapipe/tasks-vision';
'@

$newLoader = @'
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
'@

if ($content.Contains($oldImport)) {
  $content = $content.Replace($oldImport, $newLoader)
}
elseif ($content -notmatch 'loadMediaPipeVisionModule') {
  throw "Could not find the static @mediapipe/tasks-vision import to replace."
}

$oldInit = @'
        const origin = window.location.origin;

        const vision =
          await FilesetResolver.forVisionTasks(
            `${origin}/mediapipe/wasm`
          );
'@

$newInit = @'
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
'@

if ($content.Contains($oldInit)) {
  $content = $content.Replace($oldInit, $newInit)
}
elseif ($content -notmatch 'await loadMediaPipeVisionModule') {
  throw "Could not find the MediaPipe initialization block to update."
}

Set-Content -Path $target -Value $content -Encoding UTF8

Write-Host "Updated: $target"
Write-Host ""
Write-Host "Checking that Metro will not bundle the MediaPipe package directly..."

$updated = Get-Content $target -Raw

if ($updated -match "from '@mediapipe/tasks-vision'") {
  throw "Static MediaPipe import is still present."
}

if ($updated -notmatch '@metro-ignore') {
  throw "Metro-ignore runtime import was not added."
}

if (-not (Test-Path $bundleDest)) {
  throw "Local MediaPipe browser bundle was not copied."
}

Write-Host "Metro compatibility patch looks correct."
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

  $exportDir = Join-Path $project 'dist-face-step3b2c-metro-fix-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."
  npx expo export --platform web --output-dir dist-face-step3b2c-metro-fix-check
  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed after Metro compatibility fix.'
  }

  $exportedBundle =
    Join-Path $exportDir 'mediapipe\vision_bundle.mjs'

  if (-not (Test-Path $exportedBundle)) {
    throw "MediaPipe browser bundle was not copied into the web export."
  }

  Write-Host ""
  Write-Host "SecureVote Step 3B.2C Metro compatibility fix installed successfully."
  Write-Host "MediaPipe now loads at runtime from the local public folder."
  Write-Host "The package is no longer parsed by Metro during bundling."
  Write-Host "Existing voting, ballot, blockchain and admin code was not changed."
  Write-Host ""
  Write-Host "Exported MediaPipe bundle:"
  Get-Item $exportedBundle | Select-Object FullName, Length
}
finally {
  Pop-Location
}
