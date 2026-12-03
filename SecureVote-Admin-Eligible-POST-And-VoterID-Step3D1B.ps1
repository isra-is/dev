[CmdletBinding()]
param(
  [string]$BackendRoot = 'C:\dev\backend',
  [string]$FrontendRoot = 'C:\dev\voting-app',
  [string]$BackupBase = 'C:\dev\securevote-backups',
  [string]$ReportBase = 'C:\dev\securevote-reports'
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

function Write-Step {
  param([string]$Message)
  Write-Host "`n$Message" -ForegroundColor Cyan
}

$adminRoutesPath = Join-Path $BackendRoot 'admin_routes.js'
$serverPath = Join-Path $BackendRoot 'server.js'
$registerScreenPath = Join-Path $FrontendRoot 'src\screens\RegisterScreen.js'

foreach ($requiredPath in @(
  $adminRoutesPath,
  $serverPath,
  $registerScreenPath,
  (Join-Path $BackendRoot 'voting.db'),
  (Join-Path $BackendRoot 'node_modules'),
  (Join-Path $BackendRoot 'eligible_voter_registry.js'),
  (Join-Path $BackendRoot 'ballot_integrity.js'),
  (Join-Path $FrontendRoot 'package.json'),
  (Join-Path $FrontendRoot 'node_modules')
)) {
  if (-not (Test-Path -LiteralPath $requiredPath)) {
    throw "Required SecureVote item is missing: $requiredPath"
  }
}

$tcpCommand = Get-Command Get-NetTCPConnection -ErrorAction SilentlyContinue
if ($tcpCommand) {
  $backendListener = Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue
  if ($backendListener) {
    throw 'The backend is running on port 4000. Stop it with Ctrl+C before running Step 3D1B.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "admin-eligible-post-step3d1b-$timestamp"
$reportRoot = Join-Path $ReportBase "admin-eligible-post-step3d1b-$timestamp"
$webExport = Join-Path $reportRoot 'web-export'

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

Copy-Item -LiteralPath $adminRoutesPath -Destination (Join-Path $backupRoot 'admin_routes.js') -Force
Copy-Item -LiteralPath $serverPath -Destination (Join-Path $backupRoot 'server.js') -Force
Copy-Item -LiteralPath $registerScreenPath -Destination (Join-Path $backupRoot 'RegisterScreen.js') -Force

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$adminCreateSchema = @'
const createEligibleVoterSchema = z
  .object({
    voter_id: z
      .string()
      .trim()
      .length(10, 'Voter ID must contain exactly 10 characters.')
      .transform((value) => value.toUpperCase())
      .refine(
        (value) => /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(value),
        'Use the Voter ID format 4DM23IC024.'
      ),

    full_name: z
      .string()
      .trim()
      .min(2, 'Full name is required.')
      .max(100, 'Full name is too long.'),

    date_of_birth: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Date of birth must use YYYY-MM-DD format.'
      )
      .refine(
        isValidAdultDateOfBirth,
        'Voter must have a valid adult date of birth.'
      ),

    state: z
      .string()
      .trim()
      .min(2, 'State is required.')
      .max(100, 'State name is too long.'),

    constituency: z
      .string()
      .trim()
      .min(2, 'Constituency is required.')
      .max(100, 'Constituency name is too long.'),
  })
  .strict();

'@

$serverVoterIdSchema = @'
    voter_id: z
      .string()
      .trim()
      .length(
        10,
        'Voter ID must contain exactly 10 characters.'
      )
      .transform((value) =>
        value.toUpperCase()
      )
      .refine(
        (value) =>
          /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(
            value
          ),
        'Use the Voter ID format 4DM23IC024.'
      ),

'@

$frontendHelper = @'
const voterIdPositionRules = [
  /^\d$/,
  /^[A-Z]$/,
  /^[A-Z]$/,
  /^\d$/,
  /^\d$/,
  /^[A-Z]$/,
  /^[A-Z]$/,
  /^\d$/,
  /^\d$/,
  /^\d$/,
];

function formatVoterIdInput(value) {
  const characters = String(value)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

  let formatted = '';

  for (const character of characters) {
    const rule =
      voterIdPositionRules[formatted.length];

    if (!rule) {
      break;
    }

    if (rule.test(character)) {
      formatted += character;
    }
  }

  return formatted;
}

'@

$frontendValidation = @'
    if (
      !/^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(
        voterId.trim()
      )
    ) {
      return (
        'Enter a valid 10-character Voter ID ' +
        'in the format 4DM23IC024.'
      );
    }

'@

$frontendField = @'
                <Field
                  label="Voter ID"
                  icon="card-outline"
                  value={voterId}
                  onChangeText={(
                    value
                  ) =>
                    setVoterId(
                      formatVoterIdInput(
                        value
                      )
                    )
                  }
                  placeholder={
                    'Example: 4DM23IC024'
                  }
                  autoCapitalize="characters"
                  maxLength={10}
                />

'@

$postRoute = @'
  const addEligibleVoter = db.transaction(({
    voterId,
    fullName,
    dateOfBirth,
    state,
    constituency,
    adminId,
    adminRole,
  }) => {
    const result = db.prepare(`
      INSERT INTO eligible_voters (
        voter_id,
        full_name,
        date_of_birth,
        state,
        constituency,
        eligibility_status,
        identity_reference_status,
        created_by
      )
      VALUES (?, ?, ?, ?, ?, 'ELIGIBLE', 'NOT_UPLOADED', ?)
    `).run(
      voterId,
      fullName,
      dateOfBirth,
      state,
      constituency,
      adminId
    );

    const registryId = Number(result.lastInsertRowid);

    appendAdminAuditEntry({
      adminId,
      adminRole,
      action: 'ELIGIBLE_VOTER_ADDED',
      resourceType: 'ELIGIBLE_VOTER',
      resourceId: registryId,
      outcome: 'SUCCESS',
      details: {
        voter_id: voterId,
        state,
        constituency,
        eligibility_status: 'ELIGIBLE',
      },
    });

    return db.prepare(`
      SELECT
        id,
        voter_id,
        full_name,
        date_of_birth,
        state,
        constituency,
        eligibility_status,
        identity_reference_status,
        claimed_by_voter_id,
        claimed_at,
        created_at,
        updated_at
      FROM eligible_voters
      WHERE id = ?
    `).get(registryId);
  });

  // POST /api/admin/eligible-voters
  router.post(
    '/eligible-voters',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const validation =
        createEligibleVoterSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const value = validation.data;

        const eligibleVoter = addEligibleVoter.immediate({
          voterId: value.voter_id,
          fullName: value.full_name,
          dateOfBirth: value.date_of_birth,
          state: value.state,
          constituency: value.constituency,
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
        });

        return res.status(201).json({
          message: 'Eligible voter added successfully.',
          eligible_voter: eligibleVoter,
        });
      } catch (err) {
        if (
          err?.code === 'SQLITE_CONSTRAINT_UNIQUE'
        ) {
          return res.status(409).json({
            error:
              'This Voter ID already exists in the eligible-voter registry.',
          });
        }

        if (err?.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Eligible-voter service is temporarily busy. Please try again.',
          });
        }

        console.error(
          'eligible-voter registry create error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to add the eligible voter.',
        });
      }
    }
  );

'@

$databaseBaseline = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
function count(table) {
  return Number(db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count);
}
try {
  const quickRows = db.pragma('quick_check');
  console.log(JSON.stringify({
    voters: count('voters'),
    registry: count('eligible_voters'),
    ballots: count('ballots'),
    face: count('voter_face_enrollments'),
    anchors: count('blockchain_ballot_anchors'),
    audit: count('administrator_audit_log'),
    foreignKeyErrors: db.pragma('foreign_key_check').length,
    quick: quickRows.length ? Object.values(quickRows[0])[0] : null,
    chain: verifyBallotChain(db),
  }));
} finally {
  db.close();
}
'@

$isolatedTest = @'
const Database = require('better-sqlite3');
const { initEligibleVoterRegistry } = require('./eligible_voter_registry');
const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE voters (id INTEGER PRIMARY KEY);
  CREATE TABLE administrators (id INTEGER PRIMARY KEY);
  INSERT INTO administrators (id) VALUES (1);
`);
initEligibleVoterRegistry(db);
const insert = db.prepare(`
  INSERT INTO eligible_voters (
    voter_id, full_name, date_of_birth, state, constituency, created_by
  ) VALUES (?, ?, ?, ?, ?, ?)
`);
insert.run('4DM23IC026', 'Demo Eligible Voter', '2000-01-01', 'Karnataka', 'Demo Constituency', 1);
let duplicateBlocked = false;
try {
  insert.run('4dm23ic026', 'Duplicate Voter', '2000-01-01', 'Karnataka', 'Demo Constituency', 1);
} catch (error) {
  duplicateBlocked = error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}
const pattern = /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/;
const result = {
  validFormatAccepted: pattern.test('4DM23IC024'),
  lowercaseNeedsNormalization: !pattern.test('4dm23ic024'),
  letterInNumberPositionBlocked: !pattern.test('ADM23IC024'),
  numberInLetterPositionBlocked: !pattern.test('4D123IC024'),
  shortValueBlocked: !pattern.test('4DM23IC24'),
  duplicateBlocked,
  isolatedRows: Number(db.prepare('SELECT COUNT(*) AS count FROM eligible_voters').get().count),
};
console.log(JSON.stringify(result));
db.close();
if (
  !result.validFormatAccepted ||
  !result.lowercaseNeedsNormalization ||
  !result.letterInNumberPositionBlocked ||
  !result.numberInLetterPositionBlocked ||
  !result.shortValueBlocked ||
  !result.duplicateBlocked ||
  result.isolatedRows !== 1
) process.exitCode = 2;
'@

function Restore-Step3D1B {
  Copy-Item -LiteralPath (Join-Path $backupRoot 'admin_routes.js') -Destination $adminRoutesPath -Force
  Copy-Item -LiteralPath (Join-Path $backupRoot 'server.js') -Destination $serverPath -Force
  Copy-Item -LiteralPath (Join-Path $backupRoot 'RegisterScreen.js') -Destination $registerScreenPath -Force
}

try {
  Push-Location $BackendRoot
  try {
    Write-Step 'Recording the protected live database state read-only...'
    $beforeOutput = & node -e $databaseBaseline
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the live database baseline.' }
    $before = $beforeOutput | ConvertFrom-Json

    if (-not $before.chain.valid -or $before.registry -ne 2) {
      throw 'The expected valid Step 3D1A database state was not found.'
    }

    Write-Step 'Adding strict Voter ID validation to the admin API...'
    $adminSource = [System.IO.File]::ReadAllText($adminRoutesPath, $utf8Strict)
    $createStartMarker = 'const createEligibleVoterSchema = z'
    $statusStartMarker = 'const eligibleVoterStatusSchema = z'
    $createStart = $adminSource.IndexOf($createStartMarker)
    $statusStart = $adminSource.IndexOf($statusStartMarker, $createStart + 1)

    if ($createStart -lt 0 -or $statusStart -le $createStart) {
      throw 'Could not isolate the manually added eligible-voter creation schema.'
    }

    $adminSource =
      $adminSource.Substring(0, $createStart) +
      $adminCreateSchema +
      $adminSource.Substring($statusStart)

    $postMarker = '  // POST /api/admin/eligible-voters'
    $insertMarker = '  // GET /api/admin/voters/verification'

    if ($adminSource.Contains($postMarker)) {
      throw 'The eligible-voter POST endpoint already exists. This installer must not be run twice.'
    }
    if (([regex]::Matches($adminSource, [regex]::Escape($insertMarker))).Count -ne 1) {
      throw 'The voter-verification insertion marker was not found exactly once.'
    }
    if (([regex]::Matches($adminSource, [regex]::Escape('// GET /api/admin/eligible-voters'))).Count -ne 1) {
      throw 'Step 3D1A must contain exactly one eligible-voter GET endpoint.'
    }

    $adminSource = $adminSource.Replace(
      $insertMarker,
      $postRoute + $insertMarker
    )
    [System.IO.File]::WriteAllText($adminRoutesPath, $adminSource, $utf8NoBom)

    Write-Step 'Adding the same Voter ID rule to public registration...'
    $serverSource = [System.IO.File]::ReadAllText($serverPath, $utf8Strict)
    $serverStart = $serverSource.IndexOf('    voter_id: z')
    $serverEnd = $serverSource.IndexOf('    date_of_birth: z', $serverStart + 1)
    if ($serverStart -lt 0 -or $serverEnd -le $serverStart) {
      throw 'Could not isolate the registration Voter ID validation in server.js.'
    }
    $serverSource =
      $serverSource.Substring(0, $serverStart) +
      $serverVoterIdSchema +
      $serverSource.Substring($serverEnd)
    [System.IO.File]::WriteAllText($serverPath, $serverSource, $utf8NoBom)

    Write-Step 'Adding position-aware Voter ID entry to the registration screen...'
    $frontendSource = [System.IO.File]::ReadAllText($registerScreenPath, $utf8Strict)
    if ($frontendSource.Contains('function formatVoterIdInput(value)')) {
      throw 'The position-aware Voter ID formatter already exists. This installer must not be run twice.'
    }

    $componentMarker = 'export default function RegisterScreen'
    if (([regex]::Matches($frontendSource, [regex]::Escape($componentMarker))).Count -ne 1) {
      throw 'RegisterScreen component marker was not found exactly once.'
    }
    $frontendSource = $frontendSource.Replace(
      $componentMarker,
      $frontendHelper + $componentMarker
    )

    $newline = if ($frontendSource.Contains("`r`n")) { "`r`n" } else { "`n" }
    $validationStartMarker = '    if (' + $newline + '      !/^[A-Za-z0-9-]{6,20}$/.test('
    $mobileValidationMarker = '    if (' + $newline + '      !/^[6-9]\d{9}$/.test('
    $validationStart = $frontendSource.IndexOf($validationStartMarker)
    $mobileValidationStart = $frontendSource.IndexOf($mobileValidationMarker, $validationStart + 1)
    if ($validationStart -lt 0 -or $mobileValidationStart -le $validationStart) {
      throw 'Could not isolate the old frontend Voter ID validation block.'
    }
    $frontendSource =
      $frontendSource.Substring(0, $validationStart) +
      $frontendValidation +
      $frontendSource.Substring($mobileValidationStart)

    $oldLabel = '                  label="Voter / EPIC ID"'
    $labelPosition = $frontendSource.IndexOf($oldLabel)
    if ($labelPosition -lt 0) {
      throw 'The registration Voter ID input label was not found.'
    }
    $fieldStart = $frontendSource.LastIndexOf('                <Field', $labelPosition)
    $infoStart = $frontendSource.IndexOf('                <InfoNote', $labelPosition)
    if ($fieldStart -lt 0 -or $infoStart -le $fieldStart) {
      throw 'Could not isolate the registration Voter ID input field.'
    }
    $frontendSource =
      $frontendSource.Substring(0, $fieldStart) +
      $frontendField +
      $frontendSource.Substring($infoStart)
    $frontendSource = $frontendSource.Replace('Voter / EPIC ID', 'Voter ID')
    [System.IO.File]::WriteAllText($registerScreenPath, $frontendSource, $utf8NoBom)

    Write-Step 'Checking backend and frontend JavaScript syntax...'
    foreach ($path in @($adminRoutesPath, $serverPath, $registerScreenPath)) {
      & node --check $path
      if ($LASTEXITCODE -ne 0) { throw "JavaScript syntax check failed: $path" }
    }

    $installedAdmin = [System.IO.File]::ReadAllText($adminRoutesPath, $utf8Strict)
    $installedServer = [System.IO.File]::ReadAllText($serverPath, $utf8Strict)
    $installedFrontend = [System.IO.File]::ReadAllText($registerScreenPath, $utf8Strict)

    foreach ($marker in @(
      'ELIGIBLE_VOTER_ADDED',
      "resourceType: 'ELIGIBLE_VOTER'",
      'createEligibleVoterSchema.safeParse(req.body)',
      "requireAdministratorRole('ELECTION_ADMIN')"
    )) {
      if (-not $installedAdmin.Contains($marker)) { throw "Admin marker missing: $marker" }
    }
    foreach ($marker in @(
      '4DM23IC024',
      '^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$'
    )) {
      if (-not $installedAdmin.Contains($marker)) { throw "Admin format marker missing: $marker" }
      if (-not $installedServer.Contains($marker)) { throw "Server format marker missing: $marker" }
      if (-not $installedFrontend.Contains($marker)) { throw "Frontend format marker missing: $marker" }
    }
    if (([regex]::Matches(
      $installedAdmin,
      [regex]::Escape('// POST /api/admin/eligible-voters')
    )).Count -ne 1) {
      throw 'The protected eligible-voter POST endpoint was not installed exactly once.'
    }
    if (([regex]::Matches(
      $installedAdmin,
      [regex]::Escape('// GET /api/admin/eligible-voters')
    )).Count -ne 1) {
      throw 'The existing eligible-voter GET endpoint count changed unexpectedly.'
    }

    Write-Step 'Testing Voter ID rules and duplicate protection in memory...'
    $testOutput = & node -e $isolatedTest
    if ($LASTEXITCODE -ne 0) { throw "Isolated validation test failed: $testOutput" }
    $tests = $testOutput | ConvertFrom-Json

    Write-Step 'Confirming the live database was not modified...'
    $afterOutput = & node -e $databaseBaseline
    if ($LASTEXITCODE -ne 0) { throw 'Could not verify the live database after installation.' }
    $after = $afterOutput | ConvertFrom-Json
    foreach ($property in @('voters', 'registry', 'ballots', 'face', 'anchors', 'audit')) {
      if ($before.$property -ne $after.$property) {
        throw "Protected live database count changed unexpectedly: $property"
      }
    }
    if ($after.quick -ne 'ok' -or $after.foreignKeyErrors -ne 0 -or -not $after.chain.valid) {
      throw 'Live database integrity verification failed.'
    }
  } finally {
    Pop-Location
  }

  Push-Location $FrontendRoot
  try {
    Write-Step 'Running Expo Doctor...'
    & npx.cmd expo-doctor
    if ($LASTEXITCODE -ne 0) { throw 'Expo Doctor failed.' }

    Write-Step 'Compiling the SecureVote web frontend...'
    & npx.cmd expo export --platform web --output-dir $webExport
    if ($LASTEXITCODE -ne 0) { throw 'Expo web export failed.' }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    protected_post_endpoint_added = $true
    voter_id_format = '9AA99AA999'
    example_voter_id = '4DM23IC024'
    frontend_position_filtering = $true
    automatic_uppercase = $true
    duplicate_registry_id_blocked = $tests.duplicateBlocked
    admin_audit_action = 'ELIGIBLE_VOTER_ADDED'
    live_database_modified_by_install = $false
    existing_registry_rows = $after.registry
    ballot_chain_valid = $after.chain.valid
    ballots_checked = $after.chain.ballotsChecked
    foreign_key_errors = $after.foreignKeyErrors
    sqlite_quick_check = $after.quick
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 6 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'admin-eligible-post-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ADMIN ELIGIBLE-VOTER POST AND ID FORMAT PASSED." -ForegroundColor Green
  Write-Host 'Protected POST endpoint added: True'
  Write-Host 'Voter ID format: 9AA99AA999'
  Write-Host 'Example Voter ID: 4DM23IC024'
  Write-Host 'Automatic uppercase: True'
  Write-Host 'Frontend letter/number position filtering: True'
  Write-Host "Duplicate registry ID blocked: $($tests.duplicateBlocked)"
  Write-Host 'Audit action added: ELIGIBLE_VOTER_ADDED'
  Write-Host 'Live database modified by installation: False'
  Write-Host "Existing registry rows preserved: $($after.registry)"
  Write-Host "Ballot chain valid: $($after.chain.valid)"
  Write-Host "Ballots checked: $($after.chain.ballotsChecked)"
  Write-Host "Foreign-key errors: $($after.foreignKeyErrors)"
  Write-Host "SQLite quick check: $($after.quick)"
  Write-Host "Exported: $webExport"
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nStep 3D1B failed. Restoring backend and frontend files..." -ForegroundColor Yellow
  try {
    Restore-Step3D1B
    Write-Host 'Previous backend and frontend files restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
