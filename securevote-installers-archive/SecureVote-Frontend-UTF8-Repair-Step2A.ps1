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

function Test-SuspiciousEncoding {
  param([string]$Text)

  return (
    $Text.IndexOf([char]0x00C2) -ge 0 -or
    $Text.IndexOf([char]0x00C3) -ge 0 -or
    $Text.IndexOf([char]0x00E2) -ge 0
  )
}

function Repair-MojibakeLine {
  param(
    [string]$Line,
    [System.Text.Encoding]$Windows1252,
    [System.Text.Encoding]$Utf8Strict
  )

  $result = $Line

  for ($attempt = 0; $attempt -lt 3; $attempt++) {
    if (-not (Test-SuspiciousEncoding -Text $result)) {
      break
    }

    try {
      $bytes = $Windows1252.GetBytes($result)
      $candidate = $Utf8Strict.GetString($bytes)
    } catch {
      break
    }

    if ($candidate -eq $result) {
      break
    }

    $result = $candidate
  }

  return $result
}

if (-not (Test-Path -LiteralPath $ProjectRoot -PathType Container)) {
  throw "SecureVote frontend was not found at: $ProjectRoot"
}

$requiredPaths = @(
  'package.json',
  'package-lock.json',
  'App.js',
  'src\screens\AdminBlockchainScreen.js',
  'src\screens\AdminDashboardScreen.js',
  'src\screens\CandidatesScreen.js',
  'src\screens\RegisterScreen.js'
)

foreach ($relativePath in $requiredPaths) {
  $requiredPath = Join-Path $ProjectRoot $relativePath
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required frontend file is missing: $requiredPath"
  }
}

$packageJson = Get-Content -LiteralPath (Join-Path $ProjectRoot 'package.json') -Raw |
  ConvertFrom-Json

if ($packageJson.name -ne 'voting-app' -or -not $packageJson.dependencies.expo) {
  throw "The selected folder does not look like SecureVote: $ProjectRoot"
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "frontend-utf8-repair-step2a-$timestamp"
$reportRoot = Join-Path $ReportBase "frontend-utf8-repair-step2a-$timestamp"
$exportRoot = Join-Path $reportRoot 'web-export'

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

$targetFiles = @(
  'src\screens\AdminBlockchainScreen.js',
  'src\screens\AdminDashboardScreen.js',
  'src\screens\CandidatesScreen.js',
  'src\screens\RegisterScreen.js'
)

foreach ($relativePath in $targetFiles) {
  $sourcePath = Join-Path $ProjectRoot $relativePath
  $backupPath = Join-Path $backupRoot $relativePath
  $backupParent = Split-Path -Parent $backupPath
  New-Item -ItemType Directory -Path $backupParent -Force | Out-Null
  Copy-Item -LiteralPath $sourcePath -Destination $backupPath -Force
}

$windows1252 = [System.Text.Encoding]::GetEncoding(
  1252,
  [System.Text.EncoderFallback]::ExceptionFallback,
  [System.Text.DecoderFallback]::ExceptionFallback
)
$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$repairs = New-Object System.Collections.Generic.List[object]

try {
  Write-Step 'Repairing corrupted UTF-8 display text...'

  foreach ($relativePath in $targetFiles) {
    $fullPath = Join-Path $ProjectRoot $relativePath
    $text = [System.IO.File]::ReadAllText($fullPath, $utf8Strict)
    $lines = [regex]::Split($text, '(?<=\n)')
    $changedLines = 0

    for ($index = 0; $index -lt $lines.Count; $index++) {
      $originalLine = $lines[$index]
      if (-not (Test-SuspiciousEncoding -Text $originalLine)) {
        continue
      }

      $repairedLine = Repair-MojibakeLine `
        -Line $originalLine `
        -Windows1252 $windows1252 `
        -Utf8Strict $utf8Strict

      if ($repairedLine -ne $originalLine) {
        $lines[$index] = $repairedLine
        $changedLines += 1
        $repairs.Add([ordered]@{
          file = $relativePath
          line = $index + 1
        })
      }
    }

    if ($changedLines -gt 0) {
      [System.IO.File]::WriteAllText($fullPath, ($lines -join ''), $utf8NoBom)
      Write-Host "Repaired $changedLines line(s): $relativePath" -ForegroundColor Green
    } else {
      Write-Host "No repair needed: $relativePath" -ForegroundColor DarkGray
    }
  }

  Write-Step 'Checking for remaining corrupted encoding markers...'
  $remaining = New-Object System.Collections.Generic.List[string]
  $scanFiles = @((Join-Path $ProjectRoot 'App.js'))
  $scanFiles += Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'src') -Recurse -File -Filter '*.js' |
    ForEach-Object { $_.FullName }

  foreach ($scanFile in $scanFiles) {
    $scanText = [System.IO.File]::ReadAllText($scanFile, $utf8Strict)
    if (Test-SuspiciousEncoding -Text $scanText) {
      $remaining.Add($scanFile)
    }
  }

  if ($remaining.Count -gt 0) {
    throw "Suspicious encoding markers remain in: $($remaining -join ', ')"
  }

  if ($repairs.Count -ne 12) {
    throw "Expected to repair 12 damaged lines, but repaired $($repairs.Count). The source may have changed, so no assumptions will be made."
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
    repaired_lines = $repairs.Count
    repaired_files = @($targetFiles)
    remaining_corruption_markers = 0
    javascript_syntax_passed = $true
    expo_doctor_passed = $true
    web_export_passed = $true
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'utf8-repair-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE UTF-8 REPAIR PASSED." -ForegroundColor Green
  Write-Host "Damaged lines repaired: $($repairs.Count)"
  Write-Host 'Remaining corruption markers: 0'
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
  Write-Host 'Authentication, voting, face, database and blockchain logic were not changed.'
} catch {
  Write-Host "`nUTF-8 repair failed. Restoring the previous frontend files..." -ForegroundColor Yellow

  foreach ($relativePath in $targetFiles) {
    $backupPath = Join-Path $backupRoot $relativePath
    $originalPath = Join-Path $ProjectRoot $relativePath
    if (Test-Path -LiteralPath $backupPath -PathType Leaf) {
      Copy-Item -LiteralPath $backupPath -Destination $originalPath -Force
    }
  }

  Write-Host "Previous files restored. Backup: $backupRoot" -ForegroundColor Red
  throw
}
