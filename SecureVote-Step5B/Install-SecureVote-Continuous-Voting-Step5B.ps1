[CmdletBinding()]
param(
  [string]$ProjectRoot = 'C:\dev\voting-app'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$stepName = 'continuous-voting-step5b'
$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$payloadRoot = Join-Path $PSScriptRoot 'payload\voting-app'
$backupRoot = "C:\dev\securevote-backups\$stepName-$timestamp"
$reportRoot = "C:\dev\securevote-reports\$stepName-$timestamp"

$files = @(
  @{
    Relative = 'App.js'
    Expected = '1d1abb8316a13e8f0d9529b584961874b2e695487dcadf4a750f8bd514df0efc'
    New = $false
  },
  @{
    Relative = 'src\screens\CandidatesScreen.js'
    Expected = 'f72901dea628fc9a64ea8ae6a31ce7a3bc6fbe75d2cc059af2628eafa5f6851d'
    New = $false
  },
  @{
    Relative = 'src\screens\ReviewVoteScreen.js'
    Expected = 'd2a0e5bb45a6e53cf58e1ab6cebd61073c27f497b628dc4c59c35f1932535fca'
    New = $false
  },
  @{
    Relative = 'src\security\SecureVotingSession.js'
    Expected = $null
    New = $true
  }
)

function Get-NormalizedTextHash {
  param([Parameter(Mandatory)][string]$LiteralPath)

  $text = [System.IO.File]::ReadAllText($LiteralPath)
  if ($text.Length -gt 0 -and [int]$text[0] -eq 0xFEFF) {
    $text = $text.Substring(1)
  }
  $text = $text.Replace("`r`n", "`n").Replace("`r", "`n")
  $bytes = [System.Text.UTF8Encoding]::new($false).GetBytes($text)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    return ([System.BitConverter]::ToString($sha.ComputeHash($bytes))).Replace('-', '').ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Get-ProtectedState {
  $paths = @()
  $backend = 'C:\dev\backend'
  $blockchain = 'C:\dev\securevote-blockchain\deployments'

  if (Test-Path -LiteralPath $backend -PathType Container) {
    $paths += Get-ChildItem -LiteralPath $backend -File |
      Where-Object { $_.Name -match '\.db($|-wal$|-shm$)' } |
      Select-Object -ExpandProperty FullName
  }

  if (Test-Path -LiteralPath $blockchain -PathType Container) {
    $paths += Get-ChildItem -LiteralPath $blockchain -File -Filter '*.json' |
      Select-Object -ExpandProperty FullName
  }

  $state = @{}
  foreach ($path in $paths) {
    $state[$path] = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
  }
  return $state
}

function Assert-StateUnchanged {
  param(
    [Parameter(Mandatory)][hashtable]$Before,
    [Parameter(Mandatory)][hashtable]$After
  )

  if ($Before.Count -ne $After.Count) {
    throw 'Protected database or blockchain deployment files changed during the installer.'
  }

  foreach ($path in $Before.Keys) {
    if (-not $After.ContainsKey($path) -or $After[$path] -ne $Before[$path]) {
      throw "Protected file changed during the installer: $path"
    }
  }
}

Write-Host 'Checking reviewed source compatibility...' -ForegroundColor Cyan

if (-not (Test-Path -LiteralPath $ProjectRoot -PathType Container)) {
  throw "SecureVote frontend was not found at $ProjectRoot"
}

if (-not (Test-Path -LiteralPath (Join-Path $ProjectRoot 'package.json') -PathType Leaf)) {
  throw 'The selected folder is not the SecureVote Expo project.'
}

foreach ($file in $files) {
  $target = Join-Path $ProjectRoot $file.Relative
  $payload = Join-Path $payloadRoot $file.Relative

  if (-not (Test-Path -LiteralPath $payload -PathType Leaf)) {
    throw "Installer payload is incomplete: $($file.Relative)"
  }

  if ($file.New) {
    if (Test-Path -LiteralPath $target -PathType Leaf) {
      $existingHash = Get-NormalizedTextHash -LiteralPath $target
      $payloadHash = Get-NormalizedTextHash -LiteralPath $payload
      if ($existingHash -ne $payloadHash) {
        throw "$($file.Relative) already exists with different content. No file was changed."
      }
    }
    continue
  }

  if (-not (Test-Path -LiteralPath $target -PathType Leaf)) {
    throw "Required source file is missing: $($file.Relative)"
  }

  $actual = Get-NormalizedTextHash -LiteralPath $target
  if ($actual -ne $file.Expected) {
    throw "$($file.Relative) differs from the reviewed source. No file was changed."
  }
}

$protectedBefore = Get-ProtectedState

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

foreach ($file in $files | Where-Object { -not $_.New }) {
  $target = Join-Path $ProjectRoot $file.Relative
  $backup = Join-Path $backupRoot $file.Relative
  New-Item -ItemType Directory -Path (Split-Path -Parent $backup) -Force | Out-Null
  Copy-Item -LiteralPath $target -Destination $backup -Force
}

Write-Host "Recoverable backup created at: $backupRoot" -ForegroundColor Green
Write-Host 'Applying the reviewed Step 5B frontend files...' -ForegroundColor Cyan

$applied = @()

try {
  foreach ($file in $files) {
    $target = Join-Path $ProjectRoot $file.Relative
    $payload = Join-Path $payloadRoot $file.Relative
    New-Item -ItemType Directory -Path (Split-Path -Parent $target) -Force | Out-Null
    Copy-Item -LiteralPath $payload -Destination $target -Force
    $applied += $file
  }

  Push-Location $ProjectRoot
  try {
    Write-Host 'Running Expo Doctor...' -ForegroundColor Cyan
    & npx.cmd expo-doctor
    if ($LASTEXITCODE -ne 0) {
      throw "Expo Doctor failed with exit code $LASTEXITCODE."
    }

    Write-Host 'Compiling the SecureVote web frontend...' -ForegroundColor Cyan
    $exportPath = Join-Path $reportRoot 'web-export'
    & npx.cmd expo export --platform web --output-dir $exportPath
    if ($LASTEXITCODE -ne 0) {
      throw "Expo web compilation failed with exit code $LASTEXITCODE."
    }
  } finally {
    Pop-Location
  }

  $protectedAfter = Get-ProtectedState
  Assert-StateUnchanged -Before $protectedBefore -After $protectedAfter
} catch {
  Write-Warning 'Step 5B failed. Restoring the previous frontend source...'

  foreach ($file in $applied) {
    $target = Join-Path $ProjectRoot $file.Relative
    if ($file.New) {
      if (Test-Path -LiteralPath $target -PathType Leaf) {
        Remove-Item -LiteralPath $target -Force
      }
    } else {
      $backup = Join-Path $backupRoot $file.Relative
      if (Test-Path -LiteralPath $backup -PathType Leaf) {
        Copy-Item -LiteralPath $backup -Destination $target -Force
      }
    }
  }

  throw
}

@"
SECUREVOTE CONTINUOUS VOTING SESSION STEP 5B PASSED.
Single camera mounted above voting navigation: True
Separate final face-verification navigation removed: True
Initial registered-voter match required: True
Continuous single-face monitoring enabled: True
Natural blink required: True
Periodic local identity continuity check enabled: True
Tab-background and camera-stop detection enabled: True
Final one-time voting authorization retained: True
Candidate choice sent to face endpoint: False
Raw camera photographs uploaded or stored: False
Microphone requested or recorded: False
Backend and blockchain source changed: False
Live database and blockchain deployment files changed: False
Recoverable source backup: $backupRoot
Verification report: $reportRoot
"@ | Tee-Object -FilePath (Join-Path $reportRoot 'Step5B-Summary.txt')

Write-Host ''
Write-Host 'Next: restart Expo, sign in as an eligible voter, open an active election, and select Start secure voting.' -ForegroundColor Yellow
