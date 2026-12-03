param([string]$Root='C:\dev\voting-app')
$ErrorActionPreference='Stop'
$manifestPath=Join-Path $PSScriptRoot 'manifest.json'
function FileHash([string]$Path) {
  if (!(Test-Path -LiteralPath $Path -PathType Leaf)) { return $null }
  return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}
try {
  if (!(Test-Path -LiteralPath (Join-Path $Root 'package.json'))) { throw "App not found at $Root" }
  if (!(Get-Command node -ErrorAction SilentlyContinue)) { throw 'Install Node.js before continuing.' }
  if (Get-NetTCPConnection -State Listen -LocalPort 8081 -ErrorAction SilentlyContinue) { throw 'Stop Expo using Ctrl+C in its terminal, then run this installer again.' }
  $manifest=Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
  $expected=@('App.js','public/tutorial/candidates.mp4','public/tutorial/face.mp4','public/tutorial/login.mp4','public/tutorial/otp.mp4','public/tutorial/receipt.mp4','public/tutorial/register.mp4','public/tutorial/review.mp4','src/accessibility/AccessibilitySettings.js','src/accessibility/CameraGuidance.js','src/accessibility/EntryGuide.js','src/accessibility/FaceCheckCopy.js','src/accessibility/GuideCopy.js','src/accessibility/GuidedFaceCheck.js','src/accessibility/InPageReading.js','src/accessibility/NarrationPlan.js','src/accessibility/SimpleHelpCopy.js','src/accessibility/SimpleHelpPanel.js','src/accessibility/VoiceEngine.js','src/accessibility/VoterAssistanceCopy.js','src/accessibility/VoterAssistancePolicy.js','src/accessibility/useVoterAssistance.js','src/screens/CandidatesScreen.js')
  if ($manifest.files.Count -ne $expected.Count) { throw 'Incomplete update package. Extract the entire ZIP again.' }
  foreach ($guard in $manifest.guards) {
    if ($guard.allowed -notcontains (FileHash (Join-Path $Root $guard.path))) { throw "Prerequisite differs: $($guard.path). This update requires the reviewed guided voice and session-lock updates. No project files changed." }
  }
  $planned=@()
  foreach ($item in $manifest.files) {
    if ($expected -notcontains $item.path) { throw 'Unexpected path in update package.' }
    $payload=Join-Path $PSScriptRoot ('release/'+$item.path)
    if ((FileHash $payload) -ne $item.new) { throw "Incomplete or changed update file: $($item.path)" }
    $target=Join-Path $Root $item.path
    $before=FileHash $target
    if ($item.allowed -notcontains $before) { throw "Your file differs from the reviewed versions: $($item.path). No project files changed." }
    $planned+=@{path=$item.path;new=$item.new;before=$before;existed=($null -ne $before)}
  }
  if (@($planned | Where-Object {$_.before -ne $_.new}).Count -eq 0) { Write-Host 'This simplified voter help update is already installed.' -ForegroundColor Green; return }
  & node (Join-Path $PSScriptRoot 'validate-install.cjs') $Root $PSScriptRoot
  if ($LASTEXITCODE -ne 0) { throw 'JavaScript validation failed. No project files changed.' }
  $backup=Join-Path $Root ('SecureVote-Simple-Voter-Help-Backups/'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'-'+[guid]::NewGuid().ToString('N').Substring(0,8))
  New-Item -ItemType Directory -Path $backup -Force | Out-Null
  foreach ($item in $planned) {
    $target=Join-Path $Root $item.path
    if ((FileHash $target) -ne $item.before) { throw "File changed during validation: $($item.path). No project files changed." }
    if ($item.existed) {
      $saved=Join-Path $backup ('files/'+$item.path)
      New-Item -ItemType Directory -Path (Split-Path $saved) -Force | Out-Null
      Copy-Item -LiteralPath $target -Destination $saved
    }
  }
  $planned | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $backup 'restore.json') -Encoding UTF8
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'Restore-Simple-Voter-Help.ps1') -Destination $backup
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'README.md') -Destination $backup
  try {
    foreach ($item in $planned) {
      $target=Join-Path $Root $item.path
      New-Item -ItemType Directory -Path (Split-Path $target) -Force | Out-Null
      Copy-Item -LiteralPath (Join-Path $PSScriptRoot ('release/'+$item.path)) -Destination $target -Force
    }
    foreach ($item in $planned) {
      if ((FileHash (Join-Path $Root $item.path)) -ne $item.new) { throw 'Installed file verification failed.' }
    }
  } catch {
    $failure=$_
    foreach ($item in $planned) {
      $target=Join-Path $Root $item.path
      if ($item.existed) { Copy-Item -LiteralPath (Join-Path $backup ('files/'+$item.path)) -Destination $target -Force }
      elseif (Test-Path -LiteralPath $target) { Remove-Item -LiteralPath $target }
    }
    throw $failure
  }
  Write-Host 'Installed. Restart Expo: npx expo start --web --clear' -ForegroundColor Green
  Write-Host "Backup and restore script: $backup"
} catch {
  Write-Host ('STOPPED: '+$_.Exception.Message) -ForegroundColor Red
  throw
}
