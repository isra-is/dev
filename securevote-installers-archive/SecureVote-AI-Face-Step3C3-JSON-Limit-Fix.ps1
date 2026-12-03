$ErrorActionPreference = 'Stop'

$backend = 'C:\dev\backend'
$serverPath = Join-Path $backend 'server.js'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3c3-json-limit-fix-$stamp"

if (-not (Test-Path $serverPath)) {
  throw "SecureVote server.js not found at $serverPath"
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null
Copy-Item $serverPath $backup -Force

Write-Host "Backup created at: $backup"
Write-Host "Updating SecureVote JSON request limit for encrypted FaceRes enrolment..."

$content = Get-Content $serverPath -Raw

$oldBlock = @'
app.use(
  express.json({
    limit: '10kb',
    strict: true,
  })
);
'@

$newBlock = @'
app.use(
  express.json({
    // 64 KB keeps the API bounded while allowing the
    // 1024-value Human FaceRes enrolment payload.
    limit: '64kb',
    strict: true,
  })
);
'@

if ($content.Contains($oldBlock)) {
  $content = $content.Replace($oldBlock, $newBlock)
}
elseif ($content -match "limit:\s*'64kb'") {
  Write-Host "JSON limit is already set to 64kb."
}
else {
  throw "Could not find the expected 10kb express.json configuration."
}

Set-Content -Path $serverPath -Value $content -Encoding UTF8

Write-Host "Updated: $serverPath"
Write-Host ""
Write-Host "Checking JavaScript syntax..."

node --check $serverPath

if ($LASTEXITCODE -ne 0) {
  throw 'server.js syntax check failed.'
}

Write-Host ""
Write-Host "Running isolated face-enrolment tests..."

Push-Location $backend
try {
  node .\test_face_enrollment.js

  if ($LASTEXITCODE -ne 0) {
    throw 'Face enrolment tests failed.'
  }
}
finally {
  Pop-Location
}

$sampleEmbedding = 0..1023 | ForEach-Object {
  [Math]::Round((($_ % 37) - 18) / 19.0, 8)
}

$samplePayload = @{
  model_id = 'SECUREVOTE_HUMAN_FACERES_V1'
  embedding = $sampleEmbedding
} | ConvertTo-Json -Compress -Depth 5

$sampleBytes = [Text.Encoding]::UTF8.GetByteCount($samplePayload)
$limitBytes = 64 * 1024

Write-Host ""
Write-Host "Representative FaceRes JSON payload bytes: $sampleBytes"
Write-Host "Configured JSON limit bytes: $limitBytes"

if ($sampleBytes -ge $limitBytes) {
  throw 'Representative FaceRes payload does not fit within the configured limit.'
}

Write-Host ""
Write-Host "SecureVote Step 3C.3 JSON body-limit fix installed successfully."
Write-Host "Previous limit: 10kb"
Write-Host "New bounded limit: 64kb"
Write-Host "Face enrolment rate limiter remains unchanged."
Write-Host "Voting / ballot / blockchain / OTP / admin logic changed: False"
Write-Host ""
Write-Host "Next: restart the SecureVote backend and retry the one-time enrolment once."
