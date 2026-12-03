[CmdletBinding()]
param(
  [string]$BackendRoot = 'C:\dev\backend',
  [string]$BackupBase = 'C:\dev\securevote-backups',
  [string]$ReportBase = 'C:\dev\securevote-reports'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step {
  param([string]$Message)
  Write-Host "`n$Message" -ForegroundColor Cyan
}

function Get-ProtectedHashes {
  param([string]$Root, [string[]]$RelativePaths)

  $hashes = @{}
  foreach ($relativePath in $RelativePaths) {
    $fullPath = Join-Path $Root $relativePath
    if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
      throw "Protected backend file is missing: $fullPath"
    }

    $hashes[$relativePath] = (Get-FileHash -LiteralPath $fullPath -Algorithm SHA256).Hash
  }

  return $hashes
}

function Restore-BackendCleanup {
  param(
    [string]$ArchiveRoot,
    [string[]]$RelativePaths,
    [string]$GitIgnoreBackup,
    [string]$GitIgnorePath
  )

  Write-Host "`nRestoring the previous backend state..." -ForegroundColor Yellow

  for ($index = $RelativePaths.Count - 1; $index -ge 0; $index--) {
    $relativePath = $RelativePaths[$index]
    $archivedPath = Join-Path $ArchiveRoot $relativePath
    $originalPath = Join-Path $BackendRoot $relativePath

    if (Test-Path -LiteralPath $archivedPath) {
      $originalParent = Split-Path -Parent $originalPath
      if (-not (Test-Path -LiteralPath $originalParent)) {
        New-Item -ItemType Directory -Path $originalParent -Force | Out-Null
      }

      if (Test-Path -LiteralPath $originalPath) {
        throw "Rollback cannot restore '$relativePath' because the original path exists."
      }

      Move-Item -LiteralPath $archivedPath -Destination $originalPath -Force
    }
  }

  if (Test-Path -LiteralPath $GitIgnoreBackup) {
    Copy-Item -LiteralPath $GitIgnoreBackup -Destination $GitIgnorePath -Force
  }
}

if (-not (Test-Path -LiteralPath $BackendRoot -PathType Container)) {
  throw "SecureVote backend was not found at: $BackendRoot"
}

$requiredPaths = @(
  '.env',
  'voting.db',
  'voting.db-shm',
  'voting.db-wal',
  'node_modules',
  'package.json',
  'package-lock.json',
  'server.js',
  'db.js',
  'auth.js',
  'ballot_integrity.js'
)

foreach ($relativePath in $requiredPaths) {
  $requiredPath = Join-Path $BackendRoot $relativePath
  if (-not (Test-Path -LiteralPath $requiredPath)) {
    throw "Required backend item is missing: $requiredPath"
  }
}

$packageJson = Get-Content -LiteralPath (Join-Path $BackendRoot 'package.json') -Raw |
  ConvertFrom-Json

if ($packageJson.name -ne 'backend' -or $packageJson.scripts.start -ne 'node server.js') {
  throw "The selected folder does not look like the SecureVote backend: $BackendRoot"
}

$tcpCommand = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue
if ($tcpCommand) {
  $backendListener = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
  if ($backendListener) {
    throw 'The backend is still listening on port 4000. Stop it with Ctrl+C, then run this script again.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "backend-cleanup-step1b-$timestamp"
$archiveRoot = Join-Path $backupRoot 'removed-from-active-project'
$reportRoot = Join-Path $ReportBase "backend-cleanup-step1b-$timestamp"
$gitIgnorePath = Join-Path $BackendRoot '.gitignore'
$gitIgnoreBackup = Join-Path $backupRoot 'gitignore-before-cleanup.txt'

New-Item -ItemType Directory -Path $archiveRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

if (Test-Path -LiteralPath $gitIgnorePath) {
  Copy-Item -LiteralPath $gitIgnorePath -Destination $gitIgnoreBackup -Force
} else {
  New-Item -ItemType File -Path $gitIgnoreBackup -Force | Out-Null
  New-Item -ItemType File -Path $gitIgnorePath -Force | Out-Null
}

$protectedFiles = @(
  '.env',
  'voting.db',
  'voting.db-shm',
  'voting.db-wal',
  'server.js',
  'db.js',
  'auth.js',
  'ballot_integrity.js',
  'admin_routes.js',
  'blockchain_routes.js',
  'blockchain_service.js',
  'face_enrollment_routes.js',
  'face_enrollment_service.js'
)

$cleanupCandidates = @(
  '.venv',
  'server.js.bak',
  'server-before-closed-election-dashboard.js',
  'server-before-vote-status-endpoint.js',
  'voting.before-phone-otp-2026-08-28.db',
  'voting.before-private-ballots.db',
  'voting.before-registration-login-update.db-shm',
  'voting.before-registration-login-update.db-wal',
  'test_admin.js',
  'test_admin_management.js',
  'test_blockchain.js',
  'test_elections.js',
  'test_face_enrollment.js',
  'test_login.js',
  'test_me.js',
  'test_register.js',
  'test_results.js',
  'test_vote.js'
)

$movedPaths = New-Object System.Collections.Generic.List[string]
$beforeHashes = Get-ProtectedHashes -Root $BackendRoot -RelativePaths $protectedFiles

try {
  Write-Step 'Archiving obsolete backend items and unsafe legacy tests...'
  foreach ($relativePath in $cleanupCandidates) {
    $sourcePath = Join-Path $BackendRoot $relativePath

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

  Write-Step 'Improving backend .gitignore...'
  $ignoreEntries = @(
    '.venv/',
    '*.bak',
    'server-before-*',
    'voting.before-*',
    'coverage/',
    '*.log'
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
    $addition = "`r`n# SecureVote local/generated backend files`r`n" +
      (($missingEntries | ForEach-Object { "$_`r`n" }) -join '')
    [System.IO.File]::AppendAllText($gitIgnorePath, $addition, $utf8NoBom)
  }

  $movedPaths |
    Set-Content -LiteralPath (Join-Path $backupRoot 'archived-items.txt') -Encoding UTF8

  Write-Step 'Confirming protected backend files were not modified...'
  $afterHashes = Get-ProtectedHashes -Root $BackendRoot -RelativePaths $protectedFiles
  foreach ($relativePath in $protectedFiles) {
    if ($beforeHashes[$relativePath] -ne $afterHashes[$relativePath]) {
      throw "Protected backend file changed unexpectedly: $relativePath"
    }
  }
  Write-Host 'Protected .env, database, WAL, server, face and blockchain files are unchanged.' -ForegroundColor Green

  Write-Step 'Checking active JavaScript syntax...'
  Push-Location $BackendRoot
  try {
    $activeJavaScriptFiles = Get-ChildItem -LiteralPath $BackendRoot -File -Filter '*.js'
    foreach ($file in $activeJavaScriptFiles) {
      & node --check $file.FullName
      if ($LASTEXITCODE -ne 0) {
        throw "JavaScript syntax verification failed: $($file.Name)"
      }
    }

    Write-Step 'Checking SQLite integrity, foreign keys and ballot hash chain read-only...'
    $databaseCheck = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');

const db = new Database('voting.db', {
  readonly: true,
  fileMustExist: true,
});

try {
  const quickRows = db.pragma('quick_check');
  const quickValue = quickRows.length > 0
    ? Object.values(quickRows[0])[0]
    : null;
  const foreignKeyErrors = db.pragma('foreign_key_check');
  const chain = verifyBallotChain(db);

  const result = {
    sqliteQuickCheck: quickValue,
    foreignKeyErrors: foreignKeyErrors.length,
    ballotChainValid: chain.valid,
    ballotsChecked: chain.ballotsChecked,
    totalBallots: chain.totalBallots,
  };

  console.log(JSON.stringify(result));

  if (quickValue !== 'ok' || foreignKeyErrors.length !== 0 || !chain.valid) {
    process.exitCode = 2;
  }
} finally {
  db.close();
}
'@

    $databaseCheckOutput = & node -e $databaseCheck
    if ($LASTEXITCODE -ne 0) {
      throw "Read-only database verification failed: $databaseCheckOutput"
    }
  } finally {
    Pop-Location
  }

  $databaseResult = $databaseCheckOutput | ConvertFrom-Json
  $databaseResult | ConvertTo-Json -Depth 4 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'database-verification.json') -Encoding UTF8

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    backend_root = $BackendRoot
    backup_root = $backupRoot
    report_root = $reportRoot
    archived_items = @($movedPaths)
    protected_files_unchanged = $true
    javascript_syntax_passed = $true
    sqlite_quick_check = $databaseResult.sqliteQuickCheck
    foreign_key_errors = $databaseResult.foreignKeyErrors
    ballot_chain_valid = $databaseResult.ballotChainValid
    ballots_checked = $databaseResult.ballotsChecked
  }

  $result | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'cleanup-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE BACKEND CLEANUP PASSED." -ForegroundColor Green
  Write-Host "Ballot chain valid: $($databaseResult.ballotChainValid)"
  Write-Host "Ballots checked: $($databaseResult.ballotsChecked)"
  Write-Host "Foreign-key errors: $($databaseResult.foreignKeyErrors)"
  Write-Host "SQLite quick check: $($databaseResult.sqliteQuickCheck)"
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
  Write-Host 'The active database, WAL, .env, server, face and blockchain files were not changed.'
} catch {
  try {
    Restore-BackendCleanup `
      -ArchiveRoot $archiveRoot `
      -RelativePaths @($movedPaths) `
      -GitIgnoreBackup $gitIgnoreBackup `
      -GitIgnorePath $gitIgnorePath
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }

  Write-Host "`nBackend cleanup failed. Previous files were restored where possible." -ForegroundColor Red
  Write-Host "Backup: $backupRoot"
  throw
}
