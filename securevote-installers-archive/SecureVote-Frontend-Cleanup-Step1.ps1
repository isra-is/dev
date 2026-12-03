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

function Restore-Cleanup {
  param(
    [string]$ArchiveRoot,
    [string[]]$RelativePaths,
    [string]$GitIgnoreBackup,
    [string]$GitIgnorePath
  )

  Write-Host "`nRestoring the previous frontend state..." -ForegroundColor Yellow

  for ($index = $RelativePaths.Count - 1; $index -ge 0; $index--) {
    $relativePath = $RelativePaths[$index]
    $archivedPath = Join-Path $ArchiveRoot $relativePath
    $originalPath = Join-Path $ProjectRoot $relativePath

    if (Test-Path -LiteralPath $archivedPath) {
      $originalParent = Split-Path -Parent $originalPath
      if (-not (Test-Path -LiteralPath $originalParent)) {
        New-Item -ItemType Directory -Path $originalParent -Force | Out-Null
      }

      if (Test-Path -LiteralPath $originalPath) {
        throw "Rollback cannot restore '$relativePath' because the original path exists. Backup: $ArchiveRoot"
      }

      Move-Item -LiteralPath $archivedPath -Destination $originalPath -Force
    }
  }

  if (Test-Path -LiteralPath $GitIgnoreBackup) {
    Copy-Item -LiteralPath $GitIgnoreBackup -Destination $GitIgnorePath -Force
  }
}

$requiredPaths = @(
  'package.json',
  'package-lock.json',
  'app.json',
  'App.js',
  'index.js',
  'src',
  'assets',
  'public'
)

if (-not (Test-Path -LiteralPath $ProjectRoot -PathType Container)) {
  throw "SecureVote frontend was not found at: $ProjectRoot"
}

foreach ($relativePath in $requiredPaths) {
  $requiredPath = Join-Path $ProjectRoot $relativePath
  if (-not (Test-Path -LiteralPath $requiredPath)) {
    throw "Required frontend item is missing: $requiredPath"
  }
}

$packageJsonPath = Join-Path $ProjectRoot 'package.json'
$packageJson = Get-Content -LiteralPath $packageJsonPath -Raw | ConvertFrom-Json

if ($packageJson.name -ne 'voting-app' -or -not $packageJson.dependencies.expo) {
  throw "The selected folder does not look like the SecureVote Expo frontend: $ProjectRoot"
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "frontend-cleanup-step1-$timestamp"
$archiveRoot = Join-Path $backupRoot 'removed-from-active-project'
$reportRoot = Join-Path $ReportBase "frontend-cleanup-step1-$timestamp"
$exportRoot = Join-Path $reportRoot 'web-export'
$gitIgnorePath = Join-Path $ProjectRoot '.gitignore'
$gitIgnoreBackup = Join-Path $backupRoot 'gitignore-before-cleanup.txt'

New-Item -ItemType Directory -Path $archiveRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

if (Test-Path -LiteralPath $gitIgnorePath) {
  Copy-Item -LiteralPath $gitIgnorePath -Destination $gitIgnoreBackup -Force
} else {
  New-Item -ItemType File -Path $gitIgnoreBackup -Force | Out-Null
  New-Item -ItemType File -Path $gitIgnorePath -Force | Out-Null
}

$cleanupCandidates = @(
  '.venv',
  'candidate-feature-backup-20260830-225338',
  'SecureVote-Admin-Frontend-Step1.ps1',
  'step3b1_patch.js',
  'public\face-embedding-test.html',
  'src\theme.js'
)

$movedPaths = New-Object System.Collections.Generic.List[string]

try {
  Write-Step 'Checking that the unused theme file is not imported...'
  $themeFile = Join-Path $ProjectRoot 'src\theme.js'
  if (Test-Path -LiteralPath $themeFile) {
    $sourceFiles = Get-ChildItem -LiteralPath (Join-Path $ProjectRoot 'src') -Recurse -File -Filter '*.js'
    $sourceFiles += Get-Item -LiteralPath (Join-Path $ProjectRoot 'App.js')
    $themePattern = '(?:from\s+[''"](?:\.\./|\./)*theme[''"]|require\([''"](?:\.\./|\./)*theme[''"]\))'
    $themeImport = $sourceFiles | Where-Object { $_.FullName -ne $themeFile } |
      Select-String -Pattern $themePattern -CaseSensitive

    if ($themeImport) {
      Write-Host 'src\theme.js is now referenced, so it will be kept.' -ForegroundColor Yellow
      $cleanupCandidates = $cleanupCandidates | Where-Object { $_ -ne 'src\theme.js' }
    }
  }

  Write-Step 'Moving unnecessary items into the recoverable backup...'
  foreach ($relativePath in $cleanupCandidates) {
    $sourcePath = Join-Path $ProjectRoot $relativePath

    if (-not (Test-Path -LiteralPath $sourcePath)) {
      Write-Host "Already absent: $relativePath" -ForegroundColor DarkGray
      continue
    }

    $destinationPath = Join-Path $archiveRoot $relativePath
    $destinationParent = Split-Path -Parent $destinationPath
    if (-not (Test-Path -LiteralPath $destinationParent)) {
      New-Item -ItemType Directory -Path $destinationParent -Force | Out-Null
    }

    Move-Item -LiteralPath $sourcePath -Destination $destinationPath -Force
    $movedPaths.Add($relativePath)
    Write-Host "Archived: $relativePath" -ForegroundColor Green
  }

  Write-Step 'Improving .gitignore...'
  $ignoreEntries = @(
    '.venv/',
    '.env',
    '.env.*',
    '!.env.example',
    'dist-*/',
    'candidate-feature-backup-*/',
    '*_patch.js',
    '*-before-*.js'
  )

  $gitIgnoreText = Get-Content -LiteralPath $gitIgnorePath -Raw
  $missingEntries = @()

  foreach ($entry in $ignoreEntries) {
    $entryPattern = '(?m)^' + [regex]::Escape($entry) + '\s*$'
    if ($gitIgnoreText -notmatch $entryPattern) {
      $missingEntries += $entry
    }
  }

  if ($missingEntries.Count -gt 0) {
    $utf8NoBom = New-Object System.Text.UTF8Encoding($false)
    $addition = "`r`n# SecureVote local/generated files`r`n" +
      (($missingEntries | ForEach-Object { "$_`r`n" }) -join '')
    [System.IO.File]::AppendAllText($gitIgnorePath, $addition, $utf8NoBom)
  }

  $movedPaths | Set-Content -LiteralPath (Join-Path $backupRoot 'archived-items.txt') -Encoding UTF8

  Write-Step 'Running Expo Doctor...'
  Push-Location $ProjectRoot
  try {
    & npx expo-doctor
    if ($LASTEXITCODE -ne 0) {
      throw "Expo Doctor failed with exit code $LASTEXITCODE."
    }

    Write-Step 'Compiling the SecureVote web frontend...'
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
    backup_root = $backupRoot
    report_root = $reportRoot
    archived_items = @($movedPaths)
    expo_doctor_passed = $true
    web_export_passed = $true
    active_source_deleted = $false
  }

  $result | ConvertTo-Json -Depth 4 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'cleanup-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE FRONTEND CLEANUP PASSED." -ForegroundColor Green
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
  Write-Host 'No active SecureVote screen, asset, face model, or configuration file was deleted.'
} catch {
  try {
    Restore-Cleanup `
      -ArchiveRoot $archiveRoot `
      -RelativePaths @($movedPaths) `
      -GitIgnoreBackup $gitIgnoreBackup `
      -GitIgnorePath $gitIgnorePath
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }

  Write-Host "`nCleanup failed. The previous files were restored where possible." -ForegroundColor Red
  Write-Host "Backup: $backupRoot"
  throw
}
