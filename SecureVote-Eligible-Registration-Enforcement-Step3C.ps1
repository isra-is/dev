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

$serverPath = Join-Path $BackendRoot 'server.js'
$registryPath = Join-Path $BackendRoot 'eligible_voter_registry.js'
$registrationPath = Join-Path $BackendRoot 'eligible_voter_registration.js'

foreach ($requiredPath in @(
  $serverPath,
  $registryPath,
  (Join-Path $BackendRoot 'voting.db'),
  (Join-Path $BackendRoot 'node_modules'),
  (Join-Path $BackendRoot 'ballot_integrity.js')
)) {
  if (-not (Test-Path -LiteralPath $requiredPath)) {
    throw "Required SecureVote item is missing: $requiredPath"
  }
}

$tcpCommand = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue
if ($tcpCommand) {
  $listener = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
  if ($listener) {
    throw 'The backend is running on port 4000. Stop it with Ctrl+C before running Step 3C.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "eligible-registration-step3c-$timestamp"
$reportRoot = Join-Path $ReportBase "eligible-registration-step3c-$timestamp"

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

Copy-Item -LiteralPath $serverPath -Destination (Join-Path $backupRoot 'server.js') -Force
$registrationExisted = Test-Path -LiteralPath $registrationPath -PathType Leaf
if ($registrationExisted) {
  Copy-Item -LiteralPath $registrationPath -Destination (Join-Path $backupRoot 'eligible_voter_registration.js') -Force
}

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$registrationSource = @'
// eligible_voter_registration.js
// Atomically verifies official eligibility, creates an account and claims the identity.

function normalizeIdentityText(value) {
  return String(value)
    .normalize('NFKC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLocaleLowerCase('en');
}

function identityMatches(record, request) {
  return (
    normalizeIdentityText(record.full_name) ===
      normalizeIdentityText(request.full_name) &&
    record.date_of_birth === request.date_of_birth &&
    normalizeIdentityText(record.state) ===
      normalizeIdentityText(request.state) &&
    normalizeIdentityText(record.constituency) ===
      normalizeIdentityText(request.constituency)
  );
}

function createEligibleVoterRegistrationTransaction(db) {
  const findEligibleVoter = db.prepare(`
    SELECT
      id,
      voter_id,
      full_name,
      date_of_birth,
      state,
      constituency,
      eligibility_status,
      claimed_by_voter_id
    FROM eligible_voters
    WHERE voter_id = ? COLLATE NOCASE
  `);

  const insertVoter = db.prepare(`
    INSERT INTO voters (
      full_name,
      email,
      phone_e164,
      voter_id,
      date_of_birth,
      password_hash,
      state,
      constituency
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const claimEligibleVoter = db.prepare(`
    UPDATE eligible_voters
    SET
      claimed_by_voter_id = ?,
      claimed_at = CURRENT_TIMESTAMP
    WHERE id = ?
      AND eligibility_status = 'ELIGIBLE'
      AND claimed_by_voter_id IS NULL
  `);

  const register = db.transaction((request) => {
    const eligibleVoter = findEligibleVoter.get(request.voter_id);

    if (
      !eligibleVoter ||
      eligibleVoter.eligibility_status !== 'ELIGIBLE'
    ) {
      return { registered: false, reason: 'NOT_ELIGIBLE' };
    }

    if (eligibleVoter.claimed_by_voter_id !== null) {
      return { registered: false, reason: 'ALREADY_CLAIMED' };
    }

    if (!identityMatches(eligibleVoter, request)) {
      return { registered: false, reason: 'IDENTITY_MISMATCH' };
    }

    const result = insertVoter.run(
      request.full_name,
      request.email || null,
      request.phone_e164,
      request.voter_id,
      request.date_of_birth,
      request.password_hash,
      request.state,
      request.constituency
    );

    const voterId = Number(result.lastInsertRowid);
    const claim = claimEligibleVoter.run(voterId, eligibleVoter.id);

    if (claim.changes !== 1) {
      throw new Error('Eligible voter identity could not be claimed.');
    }

    return { registered: true, voterId };
  });

  return (request) => register.immediate(request);
}

module.exports = {
  normalizeIdentityText,
  identityMatches,
  createEligibleVoterRegistrationTransaction,
};
'@

$newRegisterRoute = @'
// POST /api/register
app.post('/api/register', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');

    const validation =
      registerSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(
        res,
        validation.error
      );
    }

    const {
      full_name,
      email,
      phone_e164,
      voter_id,
      date_of_birth,
      password,
      state,
      constituency,
    } = validation.data;

    const password_hash = await bcrypt.hash(
      password,
      12
    );

    try {
      const result = registerEligibleVoter({
        full_name,
        email,
        phone_e164,
        voter_id,
        date_of_birth,
        password_hash,
        state,
        constituency,
      });

      if (!result.registered) {
        if (result.reason === 'ALREADY_CLAIMED') {
          return res.status(409).json({
            error: 'This voter identity is already linked to an account.',
          });
        }

        return res.status(403).json({
          error:
            'Registration details could not be verified against the eligible-voter register.',
        });
      }

      return res.status(201).json({
        id: result.voterId,
        full_name,
        email: email || null,
        phone_e164,
        state,
        constituency,
        verification_status: 'PENDING',
      });
    } catch (err) {
      if (
        err?.code ===
        'SQLITE_CONSTRAINT_UNIQUE'
      ) {
        return res.status(409).json({
          error:
            'An account is already registered with one or more of these details.',
        });
      }

      throw err;
    }
  } catch (err) {
    console.error('register error:', err);

    return res.status(500).json({
      error: 'Server error.',
    });
  }
});


'@

function Restore-Step3C {
  Copy-Item -LiteralPath (Join-Path $backupRoot 'server.js') -Destination $serverPath -Force
  if ($registrationExisted) {
    Copy-Item -LiteralPath (Join-Path $backupRoot 'eligible_voter_registration.js') -Destination $registrationPath -Force
  } elseif (Test-Path -LiteralPath $registrationPath) {
    Remove-Item -LiteralPath $registrationPath -Force
  }
}

try {
  Push-Location $BackendRoot
  try {
    Write-Step 'Recording the protected live database state read-only...'
    $baselineScript = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
function count(table) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count);
}
try {
  console.log(JSON.stringify({
    voters: count('voters'),
    eligible: count('eligible_voters'),
    claimed: Number(db.prepare(`
      SELECT COUNT(*) AS count FROM eligible_voters
      WHERE claimed_by_voter_id IS NOT NULL
    `).get().count),
    ballots: count('ballots'),
    face: count('voter_face_enrollments'),
    anchors: count('blockchain_ballot_anchors'),
    audit: count('administrator_audit_log'),
    chain: verifyBallotChain(db),
  }));
} finally {
  db.close();
}
'@
    $beforeOutput = & node -e $baselineScript
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the live database baseline.' }
    $before = $beforeOutput | ConvertFrom-Json

    if ($before.eligible -ne 2 -or $before.claimed -ne 2) {
      throw 'Step 3C expects the two Step 3B demo identities to be present and claimed.'
    }

    Write-Step 'Installing eligible-voter registration enforcement...'
    [System.IO.File]::WriteAllText($registrationPath, $registrationSource + "`n", $utf8NoBom)

    $serverSource = [System.IO.File]::ReadAllText($serverPath, $utf8Strict)
    $dbImportMarker = "const { db } = require('./db');"
    $registryInitMarker = 'initEligibleVoterRegistry(db);'
    $routeStartMarker = '// POST /api/register'
    $routeEndMarker = '// POST /api/login'

    foreach ($marker in @($dbImportMarker, $registryInitMarker, $routeStartMarker)) {
      if (([regex]::Matches($serverSource, [regex]::Escape($marker))).Count -ne 1) {
        throw "Expected server marker was not found exactly once: $marker"
      }
    }

    $registrationImport = @'
const {
  createEligibleVoterRegistrationTransaction,
} = require('./eligible_voter_registration');
'@

    $serverSource = $serverSource.Replace(
      $dbImportMarker,
      $dbImportMarker + "`r`n" + $registrationImport
    )
    $serverSource = $serverSource.Replace(
      $registryInitMarker,
      $registryInitMarker + "`r`n`r`n" +
        'const registerEligibleVoter =' + "`r`n" +
        '  createEligibleVoterRegistrationTransaction(db);'
    )

    $routeStart = $serverSource.IndexOf($routeStartMarker)
    $routeEnd = $serverSource.IndexOf($routeEndMarker)
    if ($routeStart -lt 0 -or $routeEnd -le $routeStart) {
      throw 'Could not isolate the existing registration route.'
    }
    $serverSource =
      $serverSource.Substring(0, $routeStart) +
      $newRegisterRoute +
      $serverSource.Substring($routeEnd)

    [System.IO.File]::WriteAllText($serverPath, $serverSource, $utf8NoBom)

    & node --check $registrationPath
    if ($LASTEXITCODE -ne 0) { throw 'eligible_voter_registration.js syntax check failed.' }
    & node --check $serverPath
    if ($LASTEXITCODE -ne 0) { throw 'server.js syntax check failed.' }

    Write-Step 'Testing registration decisions in an isolated in-memory database...'
    $testScript = @'
const Database = require('better-sqlite3');
const { initEligibleVoterRegistry } = require('./eligible_voter_registry');
const { createEligibleVoterRegistrationTransaction } = require('./eligible_voter_registration');

const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE administrators (id INTEGER PRIMARY KEY);
  CREATE TABLE voters (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    email TEXT UNIQUE,
    phone_e164 TEXT NOT NULL UNIQUE,
    voter_id TEXT NOT NULL COLLATE NOCASE UNIQUE,
    date_of_birth TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    state TEXT NOT NULL,
    constituency TEXT NOT NULL
  );
`);
initEligibleVoterRegistry(db);

const addEligible = db.prepare(`
  INSERT INTO eligible_voters (
    voter_id, full_name, date_of_birth, state, constituency, eligibility_status
  ) VALUES (?, ?, ?, ?, ?, ?)
`);
addEligible.run('SV-DEMO-001', 'Demo Person', '2000-01-01', 'Karnataka', 'Demo North', 'ELIGIBLE');
addEligible.run('SV-DEMO-002', 'Second Person', '1999-02-02', 'Karnataka', 'Demo North', 'SUSPENDED');

const register = createEligibleVoterRegistrationTransaction(db);
const base = {
  voter_id: 'SV-DEMO-001',
  full_name: 'Demo Person',
  date_of_birth: '2000-01-01',
  state: 'Karnataka',
  constituency: 'Demo North',
  email: 'demo@example.test',
  phone_e164: '+919000000001',
  password_hash: 'test-hash',
};

const unknown = register({ ...base, voter_id: 'SV-UNKNOWN-999' });
const mismatch = register({ ...base, date_of_birth: '2001-01-01' });
const suspended = register({ ...base, voter_id: 'SV-DEMO-002', full_name: 'Second Person', date_of_birth: '1999-02-02' });
const success = register(base);
const repeat = register(base);
const claimed = db.prepare(`
  SELECT claimed_by_voter_id FROM eligible_voters WHERE voter_id = 'SV-DEMO-001'
`).get();

const result = {
  unknownBlocked: unknown.reason === 'NOT_ELIGIBLE',
  mismatchBlocked: mismatch.reason === 'IDENTITY_MISMATCH',
  suspendedBlocked: suspended.reason === 'NOT_ELIGIBLE',
  exactMatchAccepted: success.registered === true,
  repeatBlocked: repeat.reason === 'ALREADY_CLAIMED',
  identityClaimed: claimed.claimed_by_voter_id === success.voterId,
  votersCreated: Number(db.prepare('SELECT COUNT(*) AS count FROM voters').get().count),
};

console.log(JSON.stringify(result));
db.close();

if (
  !result.unknownBlocked ||
  !result.mismatchBlocked ||
  !result.suspendedBlocked ||
  !result.exactMatchAccepted ||
  !result.repeatBlocked ||
  !result.identityClaimed ||
  result.votersCreated !== 1
) process.exitCode = 2;
'@

    $testOutput = & node -e $testScript
    if ($LASTEXITCODE -ne 0) { throw "Isolated registration test failed: $testOutput" }
    $tests = $testOutput | ConvertFrom-Json

    Write-Step 'Confirming that the live database was not modified...'
    $afterOutput = & node -e $baselineScript
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the live database after installation.' }
    $after = $afterOutput | ConvertFrom-Json

    foreach ($property in @('voters', 'eligible', 'claimed', 'ballots', 'face', 'anchors', 'audit')) {
      if ($before.$property -ne $after.$property) {
        throw "Protected live database count changed unexpectedly: $property"
      }
    }
    if (-not $after.chain.valid) { throw 'The live ballot chain is not valid.' }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    registration_enforcement_enabled = $true
    unlisted_voter_blocked = $tests.unknownBlocked
    identity_mismatch_blocked = $tests.mismatchBlocked
    suspended_voter_blocked = $tests.suspendedBlocked
    exact_registry_match_accepted = $tests.exactMatchAccepted
    second_account_for_identity_blocked = $tests.repeatBlocked
    registry_claim_is_atomic = $tests.identityClaimed
    live_voters_unchanged = ($before.voters -eq $after.voters)
    live_eligible_records_unchanged = ($before.eligible -eq $after.eligible)
    ballot_chain_valid = $after.chain.valid
    ballots_checked = $after.chain.ballotsChecked
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 6 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'eligible-registration-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ELIGIBLE REGISTRATION ENFORCEMENT PASSED." -ForegroundColor Green
  Write-Host "Unlisted Voter ID blocked: $($tests.unknownBlocked)"
  Write-Host "Identity detail mismatch blocked: $($tests.mismatchBlocked)"
  Write-Host "Suspended identity blocked: $($tests.suspendedBlocked)"
  Write-Host "Exact registry match accepted: $($tests.exactMatchAccepted)"
  Write-Host "Second account for same identity blocked: $($tests.repeatBlocked)"
  Write-Host "Account creation and registry claim atomic: $($tests.identityClaimed)"
  Write-Host 'Live voters and registry records unchanged during tests: True'
  Write-Host "Ballot chain valid: $($after.chain.valid)"
  Write-Host "Ballots checked: $($after.chain.ballotsChecked)"
  Write-Host 'Registration enforcement enabled: True'
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nStep 3C failed. Restoring the previous registration code..." -ForegroundColor Yellow
  try {
    Restore-Step3C
    Write-Host 'Previous registration code restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
