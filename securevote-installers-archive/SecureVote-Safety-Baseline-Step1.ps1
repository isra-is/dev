[CmdletBinding()]
param(
  [string]$BackendPath = 'C:\dev\backend',
  [string]$FrontendPath = 'C:\dev\voting-app',
  [string]$ApiBaseUrl = 'http://localhost:4000',
  [string]$BackupRoot = 'C:\dev\securevote-backups',
  [string]$ReportRoot = 'C:\dev\securevote-reports'
)

# SecureVote remaining-project roadmap
# Step 1: Safety Baseline
#
# This script creates a separate backup and a read-only safety report.
# It does not update source files, voters, ballots, elections, or audit rows.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Test-RequiredFile {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Label
  )

  if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
    throw "$Label was not found at: $Path"
  }
}

function Get-HttpStatusCode {
  param($CaughtError)

  try {
    return [int]$CaughtError.Exception.Response.StatusCode
  } catch {
    return 0
  }
}

function Invoke-SafeWebRequest {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Uri,

    [hashtable]$Headers = @{}
  )

  try {
    $response = Invoke-WebRequest `
      -Uri $Uri `
      -Method Get `
      -Headers $Headers `
      -UseBasicParsing `
      -TimeoutSec 10

    return [PSCustomObject]@{
      StatusCode = [int]$response.StatusCode
      Headers = $response.Headers
      Error = $null
    }
  } catch {
    $responseHeaders = @{}

    try {
      if ($_.Exception.Response) {
        $responseHeaders = $_.Exception.Response.Headers
      }
    } catch {
      $responseHeaders = @{}
    }

    return [PSCustomObject]@{
      StatusCode = Get-HttpStatusCode -CaughtError $_
      Headers = $responseHeaders
      Error = $_.Exception.Message
    }
  }
}

function Get-HeaderValue {
  param(
    $Headers,
    [string]$Name
  )

  if ($null -eq $Headers) {
    return $null
  }

  try {
    $value = $Headers[$Name]

    if ($value -is [System.Array]) {
      return ($value -join ', ')
    }

    return [string]$value
  } catch {
    return $null
  }
}

$checks = [System.Collections.Generic.List[object]]::new()

function Add-SafetyCheck {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Category,

    [Parameter(Mandatory = $true)]
    [string]$Name,

    [Parameter(Mandatory = $true)]
    [bool]$Passed,

    [Parameter(Mandatory = $true)]
    [string]$Evidence,

    [ValidateSet('REQUIRED', 'INFORMATION')]
    [string]$Level = 'REQUIRED'
  )

  $checks.Add([PSCustomObject]@{
    Category = $Category
    Check = $Name
    Passed = $Passed
    Level = $Level
    Evidence = $Evidence
  })
}

$backendPathResolved = [System.IO.Path]::GetFullPath($BackendPath)
$frontendPathResolved = [System.IO.Path]::GetFullPath($FrontendPath)

if (-not (Test-Path -LiteralPath $backendPathResolved -PathType Container)) {
  throw "Backend folder was not found at: $backendPathResolved"
}

if (-not (Test-Path -LiteralPath $frontendPathResolved -PathType Container)) {
  throw "Frontend folder was not found at: $frontendPathResolved"
}

$serverPath = Join-Path $backendPathResolved 'server.js'
$dbModulePath = Join-Path $backendPathResolved 'db.js'
$databasePath = Join-Path $backendPathResolved 'voting.db'
$adminRoutesPath = Join-Path $backendPathResolved 'admin_routes.js'
$authPath = Join-Path $backendPathResolved 'auth.js'
$ballotIntegrityPath = Join-Path $backendPathResolved 'ballot_integrity.js'
$backendPackagePath = Join-Path $backendPathResolved 'package.json'
$frontendAppPath = Join-Path $frontendPathResolved 'App.js'

Test-RequiredFile -Path $serverPath -Label 'Backend server.js'
Test-RequiredFile -Path $dbModulePath -Label 'Backend db.js'
Test-RequiredFile -Path $databasePath -Label 'SecureVote database'
Test-RequiredFile -Path $adminRoutesPath -Label 'Administrator routes'
Test-RequiredFile -Path $authPath -Label 'Authentication module'
Test-RequiredFile -Path $ballotIntegrityPath -Label 'Ballot integrity module'
Test-RequiredFile -Path $backendPackagePath -Label 'Backend package.json'
Test-RequiredFile -Path $frontendAppPath -Label 'Frontend App.js'

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  throw 'Node.js is required but was not found in PATH.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $BackupRoot "safety-baseline-step1-$timestamp"
$reportPath = Join-Path $ReportRoot "safety-baseline-step1-$timestamp"
$backendBackupPath = Join-Path $backupPath 'backend'
$frontendBackupPath = Join-Path $backupPath 'voting-app'

New-Item -ItemType Directory -Path $backendBackupPath -Force | Out-Null
New-Item -ItemType Directory -Path $frontendBackupPath -Force | Out-Null
New-Item -ItemType Directory -Path $reportPath -Force | Out-Null

# Copy only project-owned source and configuration files. Generated folders and
# node_modules are deliberately excluded.
$backendFilesToCopy = @(
  'server.js',
  'db.js',
  'auth.js',
  'admin_routes.js',
  'ballot_integrity.js',
  'package.json',
  'package-lock.json',
  '.env',
  '.gitignore'
)

foreach ($relativeFile in $backendFilesToCopy) {
  $sourcePath = Join-Path $backendPathResolved $relativeFile

  if (Test-Path -LiteralPath $sourcePath -PathType Leaf) {
    Copy-Item `
      -LiteralPath $sourcePath `
      -Destination (Join-Path $backendBackupPath $relativeFile) `
      -Force
  }
}

Get-ChildItem `
  -LiteralPath $backendPathResolved `
  -File `
  -Filter 'test_*.js' `
  -ErrorAction SilentlyContinue |
  ForEach-Object {
    Copy-Item `
      -LiteralPath $_.FullName `
      -Destination (Join-Path $backendBackupPath $_.Name) `
      -Force
  }

$frontendFilesToCopy = @(
  'App.js',
  'app.json',
  'package.json',
  'package-lock.json',
  '.gitignore'
)

foreach ($relativeFile in $frontendFilesToCopy) {
  $sourcePath = Join-Path $frontendPathResolved $relativeFile

  if (Test-Path -LiteralPath $sourcePath -PathType Leaf) {
    Copy-Item `
      -LiteralPath $sourcePath `
      -Destination (Join-Path $frontendBackupPath $relativeFile) `
      -Force
  }
}

$frontendSourcePath = Join-Path $frontendPathResolved 'src'

if (Test-Path -LiteralPath $frontendSourcePath -PathType Container) {
  Copy-Item `
    -LiteralPath $frontendSourcePath `
    -Destination $frontendBackupPath `
    -Recurse `
    -Force
}

# The Node helper uses SQLite's online backup API and then opens the snapshot in
# read-only mode. It never imports db.js, so project migrations cannot run.
$snapshotPath = Join-Path $backendBackupPath 'voting.db'
$nodeHelperPath = Join-Path $env:TEMP "securevote-safety-$timestamp.js"
$nodeOutputPath = Join-Path $reportPath 'database-safety.json'

$nodeHelper = @'
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const backendPath = process.argv[2];
const sourceDatabasePath = process.argv[3];
const snapshotPath = process.argv[4];

function canonicalAuditHash(entry) {
  const canonicalEntry = JSON.stringify({
    request_id: entry.request_id,
    administrator_id: entry.administrator_id ?? null,
    administrator_role: entry.administrator_role ?? null,
    action: entry.action,
    resource_type: entry.resource_type,
    resource_id: entry.resource_id ?? null,
    outcome: entry.outcome,
    details_json: entry.details_json || '{}',
    created_at: entry.created_at,
    previous_hash: entry.previous_hash ?? null,
  });

  return crypto
    .createHash('sha256')
    .update(canonicalEntry, 'utf8')
    .digest('hex');
}

function tableExists(db, name) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type = 'table' AND name = ?
    `).get(name)
  );
}

function schemaObjectExists(db, type, name) {
  return Boolean(
    db.prepare(`
      SELECT 1
      FROM sqlite_master
      WHERE type = ? AND name = ?
    `).get(type, name)
  );
}

function countRows(db, tableName) {
  if (!tableExists(db, tableName)) {
    return null;
  }

  return db.prepare(`SELECT COUNT(*) AS count FROM ${tableName}`).get().count;
}

(async () => {
  const BetterSqlite3 = require(
    require.resolve('better-sqlite3', {
      paths: [backendPath],
    })
  );

  if (fs.existsSync(snapshotPath)) {
    fs.unlinkSync(snapshotPath);
  }

  const sourceDb = new BetterSqlite3(sourceDatabasePath, {
    readonly: true,
    fileMustExist: true,
  });

  await sourceDb.backup(snapshotPath);
  sourceDb.close();

  const db = new BetterSqlite3(snapshotPath, {
    readonly: true,
    fileMustExist: true,
  });

  db.pragma('query_only = ON');

  const integrityRows = db.pragma('integrity_check');
  const foreignKeyRows = db.pragma('foreign_key_check');

  const participationSqlRow = db.prepare(`
    SELECT sql
    FROM sqlite_master
    WHERE type = 'table'
      AND name = 'voter_election_participation'
  `).get();

  const ballotsColumns = tableExists(db, 'ballots')
    ? db.pragma('table_info(ballots)').map((column) => column.name)
    : [];

  const ballotIntegrityModule = require(
    path.join(backendPath, 'ballot_integrity.js')
  );

  const ballotChain = ballotIntegrityModule.verifyBallotChain(db);

  const auditRows = tableExists(db, 'administrator_audit_log')
    ? db.prepare(`
        SELECT
          id,
          administrator_id,
          administrator_role,
          action,
          resource_type,
          resource_id,
          outcome,
          details_json,
          request_id,
          previous_hash,
          entry_hash,
          created_at
        FROM administrator_audit_log
        ORDER BY id ASC
      `).all()
    : [];

  let expectedPreviousHash = null;
  let failedAuditEntryId = null;

  for (const entry of auditRows) {
    const expectedHash = canonicalAuditHash(entry);

    if (
      entry.previous_hash !== expectedPreviousHash ||
      entry.entry_hash !== expectedHash
    ) {
      failedAuditEntryId = entry.id;
      break;
    }

    expectedPreviousHash = entry.entry_hash;
  }

  const consistencyRows = (
    tableExists(db, 'elections') &&
    tableExists(db, 'voter_election_participation') &&
    tableExists(db, 'ballots')
  )
    ? db.prepare(`
        SELECT
          election.id,
          election.title,
          election.status,
          (
            SELECT COUNT(*)
            FROM voter_election_participation AS participation
            WHERE participation.election_id = election.id
          ) AS participation_count,
          (
            SELECT COUNT(*)
            FROM ballots AS ballot
            WHERE ballot.election_id = election.id
          ) AS ballot_count
        FROM elections AS election
        ORDER BY election.id
      `).all()
    : [];

  const missingVerificationRows = (
    tableExists(db, 'voters') &&
    tableExists(db, 'voter_verifications')
  )
    ? db.prepare(`
        SELECT COUNT(*) AS count
        FROM voters AS voter
        LEFT JOIN voter_verifications AS verification
          ON verification.voter_id = voter.id
        WHERE verification.voter_id IS NULL
      `).get().count
    : null;

  const verificationCounts = tableExists(db, 'voter_verifications')
    ? db.prepare(`
        SELECT status, COUNT(*) AS count
        FROM voter_verifications
        GROUP BY status
        ORDER BY status
      `).all()
    : [];

  const invalidVoterPasswordHashes = tableExists(db, 'voters')
    ? db.prepare(`
        SELECT COUNT(*) AS count
        FROM voters
        WHERE password_hash NOT LIKE '$2%'
           OR length(password_hash) < 50
      `).get().count
    : null;

  const invalidAdminPasswordHashes = tableExists(db, 'administrators')
    ? db.prepare(`
        SELECT COUNT(*) AS count
        FROM administrators
        WHERE password_hash NOT LIKE '$2%'
           OR length(password_hash) < 50
      `).get().count
    : null;

  const invalidOtpDigests = tableExists(db, 'voter_login_challenges')
    ? db.prepare(`
        SELECT COUNT(*) AS count
        FROM voter_login_challenges
        WHERE length(otp_digest) <> 64
      `).get().count
    : null;

  const result = {
    sqliteIntegrityOk:
      integrityRows.length === 1 && integrityRows[0].integrity_check === 'ok',
    foreignKeysValid: foreignKeyRows.length === 0,
    onePersonOneVoteConstraint: Boolean(
      participationSqlRow &&
      /PRIMARY\s+KEY\s*\(\s*voter_id\s*,\s*election_id\s*\)/i.test(
        participationSqlRow.sql
      )
    ),
    ballotPrivacySchema:
      ballotsColumns.length > 0 && !ballotsColumns.includes('voter_id'),
    ballotChain,
    auditChain: {
      valid:
        tableExists(db, 'administrator_audit_log') &&
        failedAuditEntryId === null,
      entriesChecked: auditRows.length,
      failedEntryId: failedAuditEntryId,
      latestHash:
        auditRows.length > 0
          ? auditRows[auditRows.length - 1].entry_hash
          : null,
    },
    appendOnlyAuditTriggers:
      schemaObjectExists(db, 'trigger', 'prevent_admin_audit_update') &&
      schemaObjectExists(db, 'trigger', 'prevent_admin_audit_delete'),
    voterVerification: {
      tableExists: tableExists(db, 'voter_verifications'),
      initializationTrigger: schemaObjectExists(
        db,
        'trigger',
        'initialize_voter_verification'
      ),
      missingRecords: missingVerificationRows,
      counts: verificationCounts,
    },
    passwordStorage: {
      invalidVoterHashes: invalidVoterPasswordHashes,
      invalidAdministratorHashes: invalidAdminPasswordHashes,
    },
    otpStorage: {
      invalidDigestCount: invalidOtpDigests,
    },
    electionConsistency: consistencyRows,
    counts: {
      voters: countRows(db, 'voters'),
      administrators: countRows(db, 'administrators'),
      elections: countRows(db, 'elections'),
      candidates: countRows(db, 'candidates'),
      participationRecords: countRows(db, 'voter_election_participation'),
      anonymousBallots: countRows(db, 'ballots'),
      auditEntries: countRows(db, 'administrator_audit_log'),
    },
  };

  db.close();
  process.stdout.write(JSON.stringify(result, null, 2));
})().catch((error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
'@

Set-Content `
  -LiteralPath $nodeHelperPath `
  -Value $nodeHelper `
  -Encoding UTF8

try {
  $nodeOutput = & node `
    $nodeHelperPath `
    $backendPathResolved `
    $databasePath `
    $snapshotPath 2>&1

  if ($LASTEXITCODE -ne 0) {
    throw "Database safety inspection failed: $($nodeOutput -join [Environment]::NewLine)"
  }

  $nodeOutputText = $nodeOutput -join [Environment]::NewLine
  Set-Content `
    -LiteralPath $nodeOutputPath `
    -Value $nodeOutputText `
    -Encoding UTF8

  $databaseSafety = $nodeOutputText | ConvertFrom-Json
} finally {
  Remove-Item -LiteralPath $nodeHelperPath -Force -ErrorAction SilentlyContinue
}

$serverSource = Get-Content -LiteralPath $serverPath -Raw
$dbSource = Get-Content -LiteralPath $dbModulePath -Raw
$adminRoutesSource = Get-Content -LiteralPath $adminRoutesPath -Raw
$authSource = Get-Content -LiteralPath $authPath -Raw

Add-SafetyCheck `
  -Category 'Database' `
  -Name 'SQLite database integrity' `
  -Passed ([bool]$databaseSafety.sqliteIntegrityOk) `
  -Evidence "SQLite integrity_check result: $($databaseSafety.sqliteIntegrityOk)."

Add-SafetyCheck `
  -Category 'Database' `
  -Name 'Foreign-key integrity' `
  -Passed ([bool]$databaseSafety.foreignKeysValid) `
  -Evidence "No foreign-key violations: $($databaseSafety.foreignKeysValid)."

Add-SafetyCheck `
  -Category 'Voting' `
  -Name 'One person, one vote database constraint' `
  -Passed ([bool]$databaseSafety.onePersonOneVoteConstraint) `
  -Evidence 'Participation uses a composite primary key for voter and election.'

Add-SafetyCheck `
  -Category 'Privacy' `
  -Name 'Anonymous ballot schema' `
  -Passed ([bool]$databaseSafety.ballotPrivacySchema) `
  -Evidence 'The ballots table does not contain a voter_id column.'

Add-SafetyCheck `
  -Category 'Integrity' `
  -Name 'Ballot hash chain' `
  -Passed ([bool]$databaseSafety.ballotChain.valid) `
  -Evidence "Ballots checked: $($databaseSafety.ballotChain.ballotsChecked); total ballots: $($databaseSafety.ballotChain.totalBallots)."

Add-SafetyCheck `
  -Category 'Audit' `
  -Name 'Administrator audit hash chain' `
  -Passed ([bool]$databaseSafety.auditChain.valid) `
  -Evidence "Audit entries checked: $($databaseSafety.auditChain.entriesChecked)."

Add-SafetyCheck `
  -Category 'Audit' `
  -Name 'Append-only audit triggers' `
  -Passed ([bool]$databaseSafety.appendOnlyAuditTriggers) `
  -Evidence 'Both update-prevention and delete-prevention triggers exist.'

$verificationComplete =
  [bool]$databaseSafety.voterVerification.tableExists -and
  [bool]$databaseSafety.voterVerification.initializationTrigger -and
  [int]$databaseSafety.voterVerification.missingRecords -eq 0

Add-SafetyCheck `
  -Category 'Eligibility' `
  -Name 'Voter verification coverage' `
  -Passed $verificationComplete `
  -Evidence "Missing verification records: $($databaseSafety.voterVerification.missingRecords)."

$passwordHashesValid =
  [int]$databaseSafety.passwordStorage.invalidVoterHashes -eq 0 -and
  [int]$databaseSafety.passwordStorage.invalidAdministratorHashes -eq 0

Add-SafetyCheck `
  -Category 'Authentication' `
  -Name 'Password hashes stored instead of plaintext' `
  -Passed $passwordHashesValid `
  -Evidence "Invalid voter hashes: $($databaseSafety.passwordStorage.invalidVoterHashes); invalid administrator hashes: $($databaseSafety.passwordStorage.invalidAdministratorHashes)."

Add-SafetyCheck `
  -Category 'Authentication' `
  -Name 'OTP digests have the expected length' `
  -Passed ([int]$databaseSafety.otpStorage.invalidDigestCount -eq 0) `
  -Evidence "Invalid OTP digest records: $($databaseSafety.otpStorage.invalidDigestCount)."

$allElectionCountsMatch = $true

foreach ($election in @($databaseSafety.electionConsistency)) {
  if ([int]$election.participation_count -ne [int]$election.ballot_count) {
    $allElectionCountsMatch = $false
  }
}

Add-SafetyCheck `
  -Category 'Voting' `
  -Name 'Participation and anonymous ballot counts match' `
  -Passed $allElectionCountsMatch `
  -Evidence "Elections checked: $(@($databaseSafety.electionConsistency).Count)."

Add-SafetyCheck `
  -Category 'Backend' `
  -Name 'Security middleware configured' `
  -Passed (
    $serverSource.Contains("require('helmet')") -and
    $serverSource.Contains("require('express-rate-limit')") -and
    $serverSource.Contains("limit: '10kb'") -and
    $serverSource.Contains("app.disable('x-powered-by')")
  ) `
  -Evidence 'Helmet, rate limiting, JSON size limit, and technology-header removal were inspected.'

Add-SafetyCheck `
  -Category 'Authorization' `
  -Name 'Administrator role checks configured' `
  -Passed (
    $adminRoutesSource.Contains('requireAdministratorRole') -and
    $adminRoutesSource.Contains('authenticateAdministrator')
  ) `
  -Evidence 'Administrator authentication and role middleware are present.'

Add-SafetyCheck `
  -Category 'Eligibility' `
  -Name 'Voting route checks verified status' `
  -Passed (
    $serverSource.Contains("verification_status !== 'VERIFIED'") -and
    $serverSource.Contains('voter_verifications')
  ) `
  -Evidence 'The voter election/voting flow checks the verification record.'

Add-SafetyCheck `
  -Category 'Session' `
  -Name 'Access tokens have an expiry' `
  -Passed ($authSource -match 'expiresIn') `
  -Evidence 'The authentication module contains token-expiry configuration.'

Add-SafetyCheck `
  -Category 'Database' `
  -Name 'SQLite safety pragmas configured' `
  -Passed (
    $dbSource -match 'foreign_keys\s*=\s*ON' -and
    $dbSource -match 'journal_mode\s*=\s*WAL' -and
    $dbSource -match 'busy_timeout\s*=\s*5000'
  ) `
  -Evidence 'Foreign keys, WAL mode, and busy timeout are configured.'

$gitignorePath = Join-Path $backendPathResolved '.gitignore'
$sensitiveFilesIgnored = $false

if (Test-Path -LiteralPath $gitignorePath -PathType Leaf) {
  $gitignoreSource = Get-Content -LiteralPath $gitignorePath -Raw
  $sensitiveFilesIgnored =
    $gitignoreSource -match '(?m)^\s*\.env\s*$' -and
    $gitignoreSource -match '(?m)^\s*\*\.db\s*$' -and
    $gitignoreSource -match '(?m)^\s*node_modules/?\s*$'
}

Add-SafetyCheck `
  -Category 'Secrets' `
  -Name 'Sensitive backend files are ignored' `
  -Passed $sensitiveFilesIgnored `
  -Evidence '.gitignore should exclude .env, database files, and node_modules.'

$environmentPath = Join-Path $backendPathResolved '.env'
$environmentValues = @{}

if (Test-Path -LiteralPath $environmentPath -PathType Leaf) {
  foreach ($line in Get-Content -LiteralPath $environmentPath) {
    $trimmedLine = $line.Trim()

    if (
      $trimmedLine.Length -eq 0 -or
      $trimmedLine.StartsWith('#') -or
      -not $trimmedLine.Contains('=')
    ) {
      continue
    }

    $separatorIndex = $trimmedLine.IndexOf('=')
    $key = $trimmedLine.Substring(0, $separatorIndex).Trim()
    $value = $trimmedLine.Substring($separatorIndex + 1).Trim()
    $environmentValues[$key] = $value
  }
}

$secretNames = @(
  $environmentValues.Keys |
    Where-Object { $_ -match '(SECRET|SIGNING_KEY)$' }
)

$strongSecrets = $secretNames.Count -gt 0

foreach ($secretName in $secretNames) {
  if ([Text.Encoding]::UTF8.GetByteCount([string]$environmentValues[$secretName]) -lt 32) {
    $strongSecrets = $false
  }
}

Add-SafetyCheck `
  -Category 'Secrets' `
  -Name 'Configured signing secrets are at least 32 bytes' `
  -Passed $strongSecrets `
  -Evidence "Secret variables checked without displaying values: $($secretNames.Count)."

$consoleOtpBlockedInProduction =
  $serverSource.Contains("process.env.NODE_ENV === 'production'") -and
  $serverSource.Contains('Console OTP delivery must not be used in production.')

Add-SafetyCheck `
  -Category 'OTP' `
  -Name 'Development OTP cannot run in production' `
  -Passed $consoleOtpBlockedInProduction `
  -Evidence 'The backend refuses console OTP delivery when NODE_ENV is production.'

$otpDeliveryMode = if ($environmentValues.ContainsKey('OTP_DELIVERY_MODE')) {
  [string]$environmentValues['OTP_DELIVERY_MODE']
} else {
  'console'
}

Add-SafetyCheck `
  -Category 'Roadmap' `
  -Name 'Real OTP delivery configured' `
  -Passed ($otpDeliveryMode -ne 'console') `
  -Evidence "Current delivery mode: $otpDeliveryMode. Real delivery belongs to Roadmap Step 2." `
  -Level 'INFORMATION'

$frontendScreenFiles = @(
  Get-ChildItem `
    -LiteralPath (Join-Path $frontendPathResolved 'src') `
    -Recurse `
    -File `
    -Include '*.js', '*.jsx', '*.ts', '*.tsx' `
    -ErrorAction SilentlyContinue
)

$incorrectAdminTokenMatches = @(
  $frontendScreenFiles |
    Select-String `
      -SimpleMatch 'adminAccessToken' `
      -ErrorAction SilentlyContinue
)

$correctAdminTokenMatches = @(
  $frontendScreenFiles |
    Select-String `
      -SimpleMatch 'adminToken' `
      -ErrorAction SilentlyContinue
)

Add-SafetyCheck `
  -Category 'Session' `
  -Name 'Frontend uses one administrator token key' `
  -Passed (
    $incorrectAdminTokenMatches.Count -eq 0 -and
    $correctAdminTokenMatches.Count -gt 0
  ) `
  -Evidence "adminToken references: $($correctAdminTokenMatches.Count); obsolete adminAccessToken references: $($incorrectAdminTokenMatches.Count)."

$healthRequest = Invoke-SafeWebRequest -Uri "$ApiBaseUrl/api/health"
$backendReachable = $healthRequest.StatusCode -eq 200

Add-SafetyCheck `
  -Category 'Runtime' `
  -Name 'Backend health endpoint is reachable' `
  -Passed $backendReachable `
  -Evidence "GET /api/health returned HTTP $($healthRequest.StatusCode)."

if ($backendReachable) {
  $xPoweredBy = Get-HeaderValue -Headers $healthRequest.Headers -Name 'X-Powered-By'
  $contentTypeOptions = Get-HeaderValue -Headers $healthRequest.Headers -Name 'X-Content-Type-Options'
  $contentSecurityPolicy = Get-HeaderValue -Headers $healthRequest.Headers -Name 'Content-Security-Policy'
  $referrerPolicy = Get-HeaderValue -Headers $healthRequest.Headers -Name 'Referrer-Policy'

  Add-SafetyCheck `
    -Category 'Runtime' `
    -Name 'Security headers are returned' `
    -Passed (
      [string]::IsNullOrWhiteSpace($xPoweredBy) -and
      $contentTypeOptions -eq 'nosniff' -and
      -not [string]::IsNullOrWhiteSpace($contentSecurityPolicy) -and
      -not [string]::IsNullOrWhiteSpace($referrerPolicy)
    ) `
    -Evidence 'Checked technology disclosure, MIME sniffing, content security, and referrer headers.'

  $allowedOriginRequest = Invoke-SafeWebRequest `
    -Uri "$ApiBaseUrl/api/health" `
    -Headers @{ Origin = 'http://localhost:8081' }

  $allowedOriginHeader = Get-HeaderValue `
    -Headers $allowedOriginRequest.Headers `
    -Name 'Access-Control-Allow-Origin'

  $untrustedOriginRequest = Invoke-SafeWebRequest `
    -Uri "$ApiBaseUrl/api/health" `
    -Headers @{ Origin = 'https://untrusted.example' }

  $untrustedOriginHeader = Get-HeaderValue `
    -Headers $untrustedOriginRequest.Headers `
    -Name 'Access-Control-Allow-Origin'

  Add-SafetyCheck `
    -Category 'Runtime' `
    -Name 'CORS allows the app and blocks an untrusted origin' `
    -Passed (
      $allowedOriginHeader -eq 'http://localhost:8081' -and
      [string]::IsNullOrWhiteSpace($untrustedOriginHeader)
    ) `
    -Evidence 'Local Expo web origin was allowed; an untrusted example origin received no allow-origin header.'

  $protectedEndpoints = @(
    '/api/me',
    '/api/me/elections',
    '/api/audit/ballot-chain',
    '/api/admin/me',
    '/api/admin/security/overview',
    '/api/admin/audit?limit=1',
    '/api/admin/elections',
    '/api/admin/voters/verification?status=ALL'
  )

  $endpointResults = [System.Collections.Generic.List[object]]::new()

  foreach ($endpoint in $protectedEndpoints) {
    $request = Invoke-SafeWebRequest -Uri "$ApiBaseUrl$endpoint"
    $endpointResults.Add([PSCustomObject]@{
      Endpoint = $endpoint
      StatusCode = $request.StatusCode
      Protected = $request.StatusCode -eq 401
    })
  }

  $protectedEndpointsPassed =
    @($endpointResults | Where-Object { -not $_.Protected }).Count -eq 0

  Add-SafetyCheck `
    -Category 'Authorization' `
    -Name 'Protected endpoints reject missing tokens' `
    -Passed $protectedEndpointsPassed `
    -Evidence "Protected endpoints tested: $($endpointResults.Count)."

  $endpointResults |
    ConvertTo-Json -Depth 4 |
    Set-Content `
      -LiteralPath (Join-Path $reportPath 'protected-endpoints.json') `
      -Encoding UTF8

  $activeElection = @(
    $databaseSafety.electionConsistency |
      Where-Object { $_.status -eq 'ACTIVE' } |
      Select-Object -First 1
  )

  if ($activeElection.Count -eq 1) {
    $activeElectionId = [int]$activeElection[0].id
    $resultsRequest = Invoke-SafeWebRequest `
      -Uri "$ApiBaseUrl/api/elections/$activeElectionId/results"

    Add-SafetyCheck `
      -Category 'Results' `
      -Name 'Active-election results remain locked' `
      -Passed ($resultsRequest.StatusCode -eq 403) `
      -Evidence "Active election result request returned HTTP $($resultsRequest.StatusCode)."
  }
} else {
  Add-SafetyCheck `
    -Category 'Runtime' `
    -Name 'Runtime security checks completed' `
    -Passed $false `
    -Evidence 'The backend was not reachable. Start it with npm start and run this script again.'
}

$manifestPath = Join-Path $backupPath 'manifest.sha256.txt'
$manifestLines = Get-ChildItem `
  -LiteralPath $backupPath `
  -Recurse `
  -File |
  Where-Object { $_.FullName -ne $manifestPath } |
  Sort-Object FullName |
  ForEach-Object {
    $relativePath = $_.FullName.Substring($backupPath.Length).TrimStart('\')
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    "$hash  $relativePath"
  }

Set-Content `
  -LiteralPath $manifestPath `
  -Value $manifestLines `
  -Encoding UTF8

$requiredChecks = @($checks | Where-Object { $_.Level -eq 'REQUIRED' })
$failedRequiredChecks = @($requiredChecks | Where-Object { -not $_.Passed })
$informationChecks = @($checks | Where-Object { $_.Level -eq 'INFORMATION' })
$pendingInformationChecks = @($informationChecks | Where-Object { -not $_.Passed })
$baselinePassed = $failedRequiredChecks.Count -eq 0

$summary = [PSCustomObject]@{
  GeneratedAt = (Get-Date).ToString('o')
  RoadmapStep = 'Step 1 - Safety Baseline'
  BaselinePassed = $baselinePassed
  RequiredChecksPassed = $requiredChecks.Count - $failedRequiredChecks.Count
  RequiredChecksTotal = $requiredChecks.Count
  PendingRoadmapItems = $pendingInformationChecks.Count
  BackupPath = $backupPath
  ReportPath = $reportPath
  Counts = $databaseSafety.counts
  Checks = $checks
}

$summaryJsonPath = Join-Path $reportPath 'safety-baseline-summary.json'
$summaryTextPath = Join-Path $reportPath 'safety-baseline-summary.txt'

$summary |
  ConvertTo-Json -Depth 10 |
  Set-Content -LiteralPath $summaryJsonPath -Encoding UTF8

$textLines = [System.Collections.Generic.List[string]]::new()
$textLines.Add('SecureVote - Roadmap Step 1: Safety Baseline')
$textLines.Add("Generated: $($summary.GeneratedAt)")
$textLines.Add("Baseline passed: $baselinePassed")
$textLines.Add("Required checks: $($summary.RequiredChecksPassed)/$($summary.RequiredChecksTotal)")
$textLines.Add("Pending roadmap items: $($summary.PendingRoadmapItems)")
$textLines.Add('')

foreach ($check in $checks) {
  $status = if ($check.Passed) { 'PASS' } else { 'NEEDS ATTENTION' }
  $textLines.Add("[$status] [$($check.Level)] $($check.Category) - $($check.Check)")
  $textLines.Add("  $($check.Evidence)")
}

$textLines.Add('')
$textLines.Add('Important: console OTP is development-only. Real SMS/email OTP is Roadmap Step 2.')
$textLines.Add('No voter, ballot, election, source file, or audit row was changed by this inspection.')

Set-Content `
  -LiteralPath $summaryTextPath `
  -Value $textLines `
  -Encoding UTF8

Write-Host ''
Write-Host 'SecureVote Safety Baseline Step 1 inspection completed.' -ForegroundColor Green
Write-Host ''

$summary |
  Select-Object `
    BaselinePassed, `
    RequiredChecksPassed, `
    RequiredChecksTotal, `
    PendingRoadmapItems, `
    BackupPath, `
    ReportPath |
  Format-List

if (-not $baselinePassed) {
  Write-Host 'Some required checks need attention. Send the displayed output and the summary text file before we install any fixes.' -ForegroundColor Yellow
} else {
  Write-Host 'The current development safety baseline passed. Send the displayed output so we can review it before Step 2.' -ForegroundColor Cyan
}
