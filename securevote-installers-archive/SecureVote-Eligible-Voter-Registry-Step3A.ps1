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

if (-not (Test-Path -LiteralPath $BackendRoot -PathType Container)) {
  throw "SecureVote backend was not found at: $BackendRoot"
}

$requiredPaths = @(
  '.env',
  'voting.db',
  'node_modules',
  'package.json',
  'server.js',
  'db.js',
  'ballot_integrity.js'
)

foreach ($relativePath in $requiredPaths) {
  if (-not (Test-Path -LiteralPath (Join-Path $BackendRoot $relativePath))) {
    throw "Required backend item is missing: $relativePath"
  }
}

$packageJson = Get-Content -LiteralPath (Join-Path $BackendRoot 'package.json') -Raw |
  ConvertFrom-Json

if ($packageJson.name -ne 'backend' -or $packageJson.scripts.start -ne 'node server.js') {
  throw "The selected folder does not look like the SecureVote backend."
}

$tcpCommand = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue
if ($tcpCommand) {
  $listener = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
  if ($listener) {
    throw 'The backend is still running on port 4000. Stop it with Ctrl+C before running Step 3A.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "eligible-voter-registry-step3a-$timestamp"
$reportRoot = Join-Path $ReportBase "eligible-voter-registry-step3a-$timestamp"
$serverPath = Join-Path $BackendRoot 'server.js'
$registryPath = Join-Path $BackendRoot 'eligible_voter_registry.js'

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

$registryExisted = Test-Path -LiteralPath $registryPath -PathType Leaf
Copy-Item -LiteralPath $serverPath -Destination (Join-Path $backupRoot 'server.js') -Force

if ($registryExisted) {
  Copy-Item -LiteralPath $registryPath -Destination (Join-Path $backupRoot 'eligible_voter_registry.js') -Force
}

$databaseFiles = @('voting.db', 'voting.db-shm', 'voting.db-wal')
$databasePresence = @{}
foreach ($databaseFile in $databaseFiles) {
  $sourcePath = Join-Path $BackendRoot $databaseFile
  $databasePresence[$databaseFile] = Test-Path -LiteralPath $sourcePath -PathType Leaf
  if ($databasePresence[$databaseFile]) {
    Copy-Item -LiteralPath $sourcePath -Destination (Join-Path $backupRoot $databaseFile) -Force
  }
}

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$registrySource = @'
// eligible_voter_registry.js
// Administrator-controlled eligibility records, separate from voter accounts.

const ELIGIBILITY_STATUSES = Object.freeze([
  'ELIGIBLE',
  'SUSPENDED',
  'REVOKED',
]);

const IDENTITY_REFERENCE_STATUSES = Object.freeze([
  'NOT_UPLOADED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
]);

function initEligibleVoterRegistry(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS eligible_voters (
      id                         INTEGER PRIMARY KEY AUTOINCREMENT,
      voter_id                   TEXT    NOT NULL COLLATE NOCASE UNIQUE
        CHECK (length(trim(voter_id)) BETWEEN 3 AND 30),
      full_name                  TEXT    NOT NULL
        CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
      date_of_birth              TEXT    NOT NULL
        CHECK (
          length(date_of_birth) = 10 AND
          date_of_birth GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        ),
      state                      TEXT    NOT NULL
        CHECK (length(trim(state)) BETWEEN 2 AND 100),
      constituency               TEXT    NOT NULL
        CHECK (length(trim(constituency)) BETWEEN 2 AND 100),
      eligibility_status         TEXT    NOT NULL DEFAULT 'ELIGIBLE'
        CHECK (eligibility_status IN ('ELIGIBLE', 'SUSPENDED', 'REVOKED')),
      identity_reference_status  TEXT    NOT NULL DEFAULT 'NOT_UPLOADED'
        CHECK (
          identity_reference_status IN (
            'NOT_UPLOADED',
            'PENDING',
            'VERIFIED',
            'REJECTED'
          )
        ),
      claimed_by_voter_id        INTEGER UNIQUE,
      claimed_at                 TEXT,
      created_by                 INTEGER,
      created_at                 TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at                 TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CHECK (
        (claimed_by_voter_id IS NULL AND claimed_at IS NULL) OR
        (claimed_by_voter_id IS NOT NULL AND claimed_at IS NOT NULL)
      ),

      FOREIGN KEY (claimed_by_voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (created_by)
        REFERENCES administrators(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_eligible_voters_status_constituency
      ON eligible_voters(eligibility_status, constituency, voter_id);

    CREATE INDEX IF NOT EXISTS
      idx_eligible_voters_reference_status
      ON eligible_voters(identity_reference_status, voter_id);

    CREATE TRIGGER IF NOT EXISTS
      update_eligible_voter_timestamp
      AFTER UPDATE ON eligible_voters
      FOR EACH ROW
      WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE eligible_voters
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = NEW.id;
    END;
  `);
}

module.exports = {
  ELIGIBILITY_STATUSES,
  IDENTITY_REFERENCE_STATUSES,
  initEligibleVoterRegistry,
};
'@

$countScript = @'
const Database = require('better-sqlite3');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });

function tableExists(name) {
  return Boolean(db.prepare(`
    SELECT 1 FROM sqlite_master
    WHERE type = 'table' AND name = ?
  `).get(name));
}

function count(name) {
  if (!tableExists(name)) return null;
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM ${name}`).get().count);
}

try {
  console.log(JSON.stringify({
    voters: count('voters'),
    ballots: count('ballots'),
    participation: count('voter_election_participation'),
    faceEnrollments: count('voter_face_enrollments'),
    blockchainAnchors: count('blockchain_ballot_anchors'),
    auditEntries: count('administrator_audit_log'),
  }));
} finally {
  db.close();
}
'@

function Restore-Step3A {
  Copy-Item -LiteralPath (Join-Path $backupRoot 'server.js') -Destination $serverPath -Force

  if ($registryExisted) {
    Copy-Item -LiteralPath (Join-Path $backupRoot 'eligible_voter_registry.js') -Destination $registryPath -Force
  } elseif (Test-Path -LiteralPath $registryPath) {
    Remove-Item -LiteralPath $registryPath -Force
  }

  foreach ($databaseFile in $databaseFiles) {
    $activePath = Join-Path $BackendRoot $databaseFile
    $backupPath = Join-Path $backupRoot $databaseFile

    if ($databasePresence[$databaseFile]) {
      Copy-Item -LiteralPath $backupPath -Destination $activePath -Force
    } elseif (Test-Path -LiteralPath $activePath) {
      Remove-Item -LiteralPath $activePath -Force
    }
  }
}

try {
  Push-Location $BackendRoot
  try {
    Write-Step 'Recording protected database row counts...'
    $beforeOutput = & node -e $countScript
    if ($LASTEXITCODE -ne 0) {
      throw 'Could not read the protected database baseline.'
    }
    $beforeCounts = $beforeOutput | ConvertFrom-Json

    Write-Step 'Installing the eligible-voter registry schema...'
    [System.IO.File]::WriteAllText($registryPath, $registrySource + "`n", $utf8NoBom)

    $serverSource = [System.IO.File]::ReadAllText($serverPath, $utf8Strict)
    $dbImportMarker = "const { db } = require('./db');"
    $appMarker = "const app = express();"

    if (([regex]::Matches($serverSource, [regex]::Escape($dbImportMarker))).Count -ne 1) {
      throw 'The expected database import marker was not found exactly once in server.js.'
    }
    if (([regex]::Matches($serverSource, [regex]::Escape($appMarker))).Count -ne 1) {
      throw 'The expected Express application marker was not found exactly once in server.js.'
    }

    $registryImport = @'
const {
  initEligibleVoterRegistry,
} = require('./eligible_voter_registry');
'@

    $serverSource = $serverSource.Replace(
      $dbImportMarker,
      $dbImportMarker + "`r`n" + $registryImport
    )
    $serverSource = $serverSource.Replace(
      $appMarker,
      $appMarker + "`r`n`r`ninitEligibleVoterRegistry(db);"
    )
    [System.IO.File]::WriteAllText($serverPath, $serverSource, $utf8NoBom)

    & node --check $registryPath
    if ($LASTEXITCODE -ne 0) { throw 'eligible_voter_registry.js syntax check failed.' }
    & node --check $serverPath
    if ($LASTEXITCODE -ne 0) { throw 'server.js syntax check failed.' }

    $initializeScript = @'
const { db } = require('./db');
const { initEligibleVoterRegistry } = require('./eligible_voter_registry');
try {
  initEligibleVoterRegistry(db);
  const columns = db.pragma('table_info(eligible_voters)');
  const indexes = db.pragma('index_list(eligible_voters)');
  console.log(JSON.stringify({ columns: columns.length, indexes: indexes.length }));
} finally {
  db.close();
}
'@

    $initializeOutput = & node -e $initializeScript
    if ($LASTEXITCODE -ne 0) {
      throw "Eligible-voter schema initialization failed: $initializeOutput"
    }
    $schemaResult = $initializeOutput | ConvertFrom-Json

    if ($schemaResult.columns -ne 13) {
      throw "Expected 13 eligible-voter columns, found $($schemaResult.columns)."
    }

    Write-Step 'Testing registry constraints in an isolated in-memory database...'
    $constraintScript = @'
const Database = require('better-sqlite3');
const { initEligibleVoterRegistry } = require('./eligible_voter_registry');
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE voters (id INTEGER PRIMARY KEY);
  CREATE TABLE administrators (id INTEGER PRIMARY KEY);
`);
initEligibleVoterRegistry(db);

const insert = db.prepare(`
  INSERT INTO eligible_voters (
    voter_id, full_name, date_of_birth, state, constituency
  ) VALUES (?, ?, ?, ?, ?)
`);

insert.run('DEMO-VOTER-001', 'Demo Eligible Voter', '2000-01-01', 'Karnataka', 'Demo Constituency');

let duplicateBlocked = false;
try {
  insert.run('demo-voter-001', 'Duplicate', '2000-01-01', 'Karnataka', 'Demo Constituency');
} catch (error) {
  duplicateBlocked = error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

let invalidStatusBlocked = false;
try {
  db.prepare(`
    UPDATE eligible_voters SET eligibility_status = 'INVALID' WHERE id = 1
  `).run();
} catch (error) {
  invalidStatusBlocked = error.code === 'SQLITE_CONSTRAINT_CHECK';
}

console.log(JSON.stringify({ duplicateBlocked, invalidStatusBlocked }));
db.close();

if (!duplicateBlocked || !invalidStatusBlocked) process.exitCode = 2;
'@

    $constraintOutput = & node -e $constraintScript
    if ($LASTEXITCODE -ne 0) {
      throw "Registry constraint test failed: $constraintOutput"
    }
    $constraintResult = $constraintOutput | ConvertFrom-Json

    Write-Step 'Verifying live database integrity and unchanged election data...'
    $verifyScript = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
try {
  const quickRows = db.pragma('quick_check');
  const quick = quickRows.length ? Object.values(quickRows[0])[0] : null;
  const foreignKeys = db.pragma('foreign_key_check');
  const chain = verifyBallotChain(db);
  const eligible = Number(db.prepare('SELECT COUNT(*) AS count FROM eligible_voters').get().count);
  console.log(JSON.stringify({ quick, foreignKeyErrors: foreignKeys.length, chain, eligible }));
  if (quick !== 'ok' || foreignKeys.length !== 0 || !chain.valid || eligible !== 0) {
    process.exitCode = 2;
  }
} finally {
  db.close();
}
'@

    $verifyOutput = & node -e $verifyScript
    if ($LASTEXITCODE -ne 0) {
      throw "Live database verification failed: $verifyOutput"
    }
    $verification = $verifyOutput | ConvertFrom-Json

    $afterOutput = & node -e $countScript
    if ($LASTEXITCODE -ne 0) { throw 'Could not read post-install database counts.' }
    $afterCounts = $afterOutput | ConvertFrom-Json

    foreach ($property in @('voters', 'ballots', 'participation', 'faceEnrollments', 'blockchainAnchors', 'auditEntries')) {
      if ($beforeCounts.$property -ne $afterCounts.$property) {
        throw "Protected row count changed unexpectedly: $property"
      }
    }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    eligible_voter_table_created = $true
    eligible_voter_rows = $verification.eligible
    existing_voters_unchanged = $true
    ballots_unchanged = $true
    face_enrollments_unchanged = $true
    blockchain_anchors_unchanged = $true
    audit_entries_unchanged = $true
    duplicate_voter_id_blocked = $constraintResult.duplicateBlocked
    invalid_status_blocked = $constraintResult.invalidStatusBlocked
    ballot_chain_valid = $verification.chain.valid
    ballots_checked = $verification.chain.ballotsChecked
    foreign_key_errors = $verification.foreignKeyErrors
    sqlite_quick_check = $verification.quick
    registration_enforcement_enabled = $false
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 6 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'eligible-voter-registry-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ELIGIBLE-VOTER REGISTRY FOUNDATION PASSED." -ForegroundColor Green
  Write-Host 'Eligible-voter table created: True'
  Write-Host 'Eligible-voter rows added in this step: 0'
  Write-Host 'Existing voters and protected records unchanged: True'
  Write-Host "Duplicate Voter ID blocked: $($constraintResult.duplicateBlocked)"
  Write-Host "Invalid eligibility status blocked: $($constraintResult.invalidStatusBlocked)"
  Write-Host "Ballot chain valid: $($verification.chain.valid)"
  Write-Host "Ballots checked: $($verification.chain.ballotsChecked)"
  Write-Host "Foreign-key errors: $($verification.foreignKeyErrors)"
  Write-Host "SQLite quick check: $($verification.quick)"
  Write-Host 'Registration enforcement enabled: False'
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nStep 3A failed. Restoring server files and the exact database snapshot..." -ForegroundColor Yellow
  try {
    Restore-Step3A
    Write-Host 'Previous server and database state restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
