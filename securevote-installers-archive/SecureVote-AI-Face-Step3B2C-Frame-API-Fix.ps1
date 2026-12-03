$ErrorActionPreference = 'Stop'

$project = 'C:\dev\voting-app'
$target = Join-Path $project 'src\screens\FaceEnrollmentScreen.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3b2c-frame-api-fix-$stamp"

if (-not (Test-Path $project)) {
  throw "SecureVote frontend not found at $project"
}

if (-not (Test-Path $target)) {
  throw "FaceEnrollmentScreen.js not found at $target"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $target $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Fixing MediaPipe VIDEO frame-processing call..."

$content = Get-Content $target -Raw

$oldCall = @'
          const result =
            landmarker.detectForVideo(video);
'@

$newCall = @'
          const result =
            landmarker.detectForVideo(
              video,
              now
            );
'@

if (-not $content.Contains($oldCall)) {
  if ($content -match 'detectForVideo\(\s*video\s*,\s*now\s*\)') {
    Write-Host "Timestamp fix is already present."
  }
  else {
    throw "Could not find the expected detectForVideo(video) call."
  }
}
else {
  $content = $content.Replace($oldCall, $newCall)
}

$oldCatch = @'
        } catch (error) {
          setLiveMessage(
            'AI frame processing paused. Keep your face visible while SecureVote retries.'
          );
        }
'@

$newCatch = @'
        } catch (error) {
          const frameError =
            error?.message ||
            'Unknown MediaPipe frame-processing error.';

          setLiveMessage(
            `AI frame error: ${frameError}`
          );
        }
'@

if ($content.Contains($oldCatch)) {
  $content = $content.Replace($oldCatch, $newCatch)
}

Set-Content -Path $target -Value $content -Encoding UTF8

Write-Host "Updated: $target"
Write-Host ""
Write-Host "Verifying the fix..."

$updated = Get-Content $target -Raw

if ($updated -notmatch 'detectForVideo\(\s*video\s*,\s*now\s*\)') {
  throw "Timestamped detectForVideo call was not installed."
}

Write-Host "MediaPipe frame timestamp is now supplied."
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

  $exportDir = Join-Path $project 'dist-face-step3b2c-frame-api-fix-check'

  if (Test-Path $exportDir) {
    Remove-Item $exportDir -Recurse -Force
  }

  Write-Host "Compiling SecureVote web frontend..."
  npx expo export --platform web --output-dir dist-face-step3b2c-frame-api-fix-check

  if ($LASTEXITCODE -ne 0) {
    throw 'Expo web export failed after MediaPipe frame API fix.'
  }

  Write-Host ""
  Write-Host "SecureVote Step 3B.2C frame-processing fix installed successfully."
  Write-Host "detectForVideo now receives a monotonic frame timestamp."
  Write-Host "If MediaPipe still throws, the exact frame error will now be shown on the screen."
  Write-Host "Voting, ballot, blockchain, OTP and admin code were not modified."
}
finally {
  Pop-Location
}
