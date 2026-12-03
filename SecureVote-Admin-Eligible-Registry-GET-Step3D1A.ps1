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

$adminRoutesPath = Join-Path $BackendRoot 'admin_routes.js'
$databasePath = Join-Path $BackendRoot 'voting.db'

foreach ($requiredPath in @(
  $adminRoutesPath,
  $databasePath,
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
    throw 'The backend is running on port 4000. Stop it with Ctrl+C before running Step 3D1A.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "admin-eligible-get-step3d1a-$timestamp"
$reportRoot = Join-Path $ReportBase "admin-eligible-get-step3d1a-$timestamp"

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null
Copy-Item -LiteralPath $adminRoutesPath -Destination (Join-Path $backupRoot 'admin_routes.js') -Force

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$routeSource = @'
  // GET /api/admin/eligible-voters
  router.get(
    '/eligible-voters',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const validation =
        eligibleVoterListQuerySchema.safeParse(req.query);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const { status, q } = validation.data;
        const searchPattern = `%${q}%`;

        const overviewRow = db.prepare(`
          SELECT
            COUNT(*) AS total,
            SUM(
              CASE WHEN eligibility_status = 'ELIGIBLE'
              THEN 1 ELSE 0 END
            ) AS eligible,
            SUM(
              CASE WHEN eligibility_status = 'SUSPENDED'
              THEN 1 ELSE 0 END
            ) AS suspended,
            SUM(
              CASE WHEN eligibility_status = 'REVOKED'
              THEN 1 ELSE 0 END
            ) AS revoked,
            SUM(
              CASE WHEN claimed_by_voter_id IS NOT NULL
              THEN 1 ELSE 0 END
            ) AS claimed,
            SUM(
              CASE WHEN claimed_by_voter_id IS NULL
              THEN 1 ELSE 0 END
            ) AS unclaimed
          FROM eligible_voters
        `).get();

        const rows = db.prepare(`
          SELECT
            registry.id,
            registry.voter_id,
            registry.full_name,
            registry.date_of_birth,
            registry.state,
            registry.constituency,
            registry.eligibility_status,
            registry.identity_reference_status,
            registry.claimed_by_voter_id,
            registry.claimed_at,
            registry.created_at,
            registry.updated_at,
            verification.status
              AS account_verification_status
          FROM eligible_voters AS registry
          LEFT JOIN voter_verifications AS verification
            ON verification.voter_id =
               registry.claimed_by_voter_id
          WHERE
            (
              ? = 'ALL' OR
              registry.eligibility_status = ?
            )
            AND
            (
              ? = '' OR
              registry.voter_id LIKE ? COLLATE NOCASE OR
              registry.full_name LIKE ? COLLATE NOCASE OR
              registry.constituency LIKE ? COLLATE NOCASE
            )
          ORDER BY registry.id DESC
          LIMIT 100
        `).all(
          status,
          status,
          q,
          searchPattern,
          searchPattern,
          searchPattern
        );

        return res.json({
          overview: {
            total: Number(overviewRow.total || 0),
            eligible: Number(overviewRow.eligible || 0),
            suspended: Number(overviewRow.suspended || 0),
            revoked: Number(overviewRow.revoked || 0),
            claimed: Number(overviewRow.claimed || 0),
            unclaimed: Number(overviewRow.unclaimed || 0),
          },
          eligible_voters: rows,
        });
      } catch (err) {
        console.error(
          'eligible-voter registry list error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to load the eligible-voter registry.',
        });
      }
    }
  );

'@

$readOnlyCheck = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
try {
  const quickRows = db.pragma('quick_check');
  const quick = quickRows.length ? Object.values(quickRows[0])[0] : null;
  const foreignKeyErrors = db.pragma('foreign_key_check').length;
  const chain = verifyBallotChain(db);
  const overview = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN eligibility_status = 'ELIGIBLE' THEN 1 ELSE 0 END) AS eligible,
      SUM(CASE WHEN eligibility_status = 'SUSPENDED' THEN 1 ELSE 0 END) AS suspended,
      SUM(CASE WHEN eligibility_status = 'REVOKED' THEN 1 ELSE 0 END) AS revoked,
      SUM(CASE WHEN claimed_by_voter_id IS NOT NULL THEN 1 ELSE 0 END) AS claimed,
      SUM(CASE WHEN claimed_by_voter_id IS NULL THEN 1 ELSE 0 END) AS unclaimed
    FROM eligible_voters
  `).get();
  const visibleRows = db.prepare(`
    SELECT COUNT(*) AS count
    FROM (
      SELECT registry.id
      FROM eligible_voters AS registry
      LEFT JOIN voter_verifications AS verification
        ON verification.voter_id = registry.claimed_by_voter_id
      WHERE ('ALL' = 'ALL' OR registry.eligibility_status = 'ALL')
      ORDER BY registry.id DESC
      LIMIT 100
    )
  `).get().count;
  console.log(JSON.stringify({
    quick,
    foreignKeyErrors,
    chain,
    overview: {
      total: Number(overview.total || 0),
      eligible: Number(overview.eligible || 0),
      suspended: Number(overview.suspended || 0),
      revoked: Number(overview.revoked || 0),
      claimed: Number(overview.claimed || 0),
      unclaimed: Number(overview.unclaimed || 0),
    },
    visibleRows: Number(visibleRows),
  }));
} finally {
  db.close();
}
'@

try {
  Push-Location $BackendRoot
  try {
    Write-Step 'Checking the existing manual validation section...'
    $source = [System.IO.File]::ReadAllText($adminRoutesPath, $utf8Strict)

    if (-not $source.Contains('const eligibleVoterListQuerySchema = z')) {
      throw 'The eligible-voter list validation schema is missing. Add the earlier manual validation section first.'
    }

    $insertMarker = '  // GET /api/admin/voters/verification'
    $installedMarker = '  // GET /api/admin/eligible-voters'

    if (-not $source.Contains($installedMarker)) {
      if (([regex]::Matches($source, [regex]::Escape($insertMarker))).Count -ne 1) {
        throw 'The voter-verification route marker was not found exactly once.'
      }

      Write-Step 'Adding the protected eligible-voter registry GET endpoint...'
      $source = $source.Replace(
        $insertMarker,
        $routeSource + $insertMarker
      )
      [System.IO.File]::WriteAllText($adminRoutesPath, $source, $utf8NoBom)
    } else {
      Write-Step 'The eligible-voter GET endpoint is already present; verifying it safely...'
    }

    $installedSource = [System.IO.File]::ReadAllText($adminRoutesPath, $utf8Strict)
    foreach ($requiredMarker in @(
      "'/eligible-voters'",
      'eligibleVoterListQuerySchema.safeParse(req.query)',
      "requireAdministratorRole('ELECTION_ADMIN')",
      'identity_reference_status',
      'eligible_voters: rows'
    )) {
      if (-not $installedSource.Contains($requiredMarker)) {
        throw "Installed endpoint marker is missing: $requiredMarker"
      }
    }

    Write-Step 'Checking JavaScript syntax...'
    & node --check $adminRoutesPath
    if ($LASTEXITCODE -ne 0) {
      throw 'admin_routes.js syntax check failed.'
    }

    Write-Step 'Testing the registry query and database integrity read-only...'
    $checkOutput = & node -e $readOnlyCheck
    if ($LASTEXITCODE -ne 0) {
      throw "Read-only registry verification failed: $checkOutput"
    }
    $check = $checkOutput | ConvertFrom-Json

    if (
      $check.quick -ne 'ok' -or
      $check.foreignKeyErrors -ne 0 -or
      -not $check.chain.valid -or
      $check.overview.total -ne 2 -or
      $check.overview.claimed -ne 2 -or
      $check.visibleRows -ne 2
    ) {
      throw 'The protected database verification did not produce the expected result.'
    }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    protected_get_endpoint_added = $true
    administrator_authentication_required = $true
    election_admin_role_required = $true
    eligible_voter_rows_visible = $check.visibleRows
    registry_total = $check.overview.total
    registry_claimed = $check.overview.claimed
    database_modified_by_verification = $false
    ballot_chain_valid = $check.chain.valid
    ballots_checked = $check.chain.ballotsChecked
    foreign_key_errors = $check.foreignKeyErrors
    sqlite_quick_check = $check.quick
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 6 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'admin-eligible-get-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ADMIN ELIGIBLE-REGISTRY GET ENDPOINT PASSED." -ForegroundColor Green
  Write-Host 'Protected GET endpoint added: True'
  Write-Host 'Administrator authentication required: True'
  Write-Host 'ELECTION_ADMIN role required: True'
  Write-Host "Eligible-voter rows available: $($check.visibleRows)"
  Write-Host 'Live database modified by verification: False'
  Write-Host "Ballot chain valid: $($check.chain.valid)"
  Write-Host "Ballots checked: $($check.chain.ballotsChecked)"
  Write-Host "Foreign-key errors: $($check.foreignKeyErrors)"
  Write-Host "SQLite quick check: $($check.quick)"
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nStep 3D1A failed. Restoring admin_routes.js..." -ForegroundColor Yellow
  try {
    Copy-Item -LiteralPath (Join-Path $backupRoot 'admin_routes.js') -Destination $adminRoutesPath -Force
    Write-Host 'Previous admin_routes.js restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
