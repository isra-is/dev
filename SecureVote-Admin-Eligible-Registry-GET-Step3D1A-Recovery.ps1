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

$adminRoutesPath = Join-Path $BackendRoot 'admin_routes.js'

foreach ($requiredPath in @(
  $adminRoutesPath,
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
    throw 'The backend is running on port 4000. Stop it with Ctrl+C before running recovery.'
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path $BackupBase "admin-eligible-get-recovery-$timestamp"
$reportRoot = Join-Path $ReportBase "admin-eligible-get-recovery-$timestamp"

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null
Copy-Item -LiteralPath $adminRoutesPath -Destination (Join-Path $backupRoot 'admin_routes.js') -Force

$utf8Strict = New-Object System.Text.UTF8Encoding($false, $true)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

$databaseCheck = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
try {
  const quickRows = db.pragma('quick_check');
  const quick = quickRows.length ? Object.values(quickRows[0])[0] : null;
  const foreignKeyErrors = db.pragma('foreign_key_check').length;
  const chain = verifyBallotChain(db);
  const registryRows = Number(
    db.prepare('SELECT COUNT(*) AS count FROM eligible_voters').get().count
  );
  const claimedRows = Number(db.prepare(`
    SELECT COUNT(*) AS count
    FROM eligible_voters
    WHERE claimed_by_voter_id IS NOT NULL
  `).get().count);
  console.log(JSON.stringify({
    quick,
    foreignKeyErrors,
    chain,
    registryRows,
    claimedRows,
  }));
} finally {
  db.close();
}
'@

try {
  Push-Location $BackendRoot
  try {
    Write-Step 'Inspecting the duplicate eligible-voter GET endpoints...'
    $source = [System.IO.File]::ReadAllText($adminRoutesPath, $utf8Strict)
    $marker = '// GET /api/admin/eligible-voters'

    $first = $source.IndexOf($marker)
    $second = if ($first -ge 0) {
      $source.IndexOf($marker, $first + $marker.Length)
    } else {
      -1
    }
    $third = if ($second -ge 0) {
      $source.IndexOf($marker, $second + $marker.Length)
    } else {
      -1
    }

    if ($first -lt 0 -or $second -lt 0 -or $third -ge 0) {
      throw 'Recovery expected exactly two eligible-voter GET endpoint markers.'
    }

    $firstCopy = $source.Substring($first, $second - $first)
    $secondCopy = $source.Substring($second)

    if (-not $firstCopy.Contains('overviewRow.revoked || 0')) {
      throw 'The first endpoint does not match the known incomplete copy.'
    }

    if ($firstCopy.Contains('eligible_voters: rows')) {
      throw 'The first endpoint looks complete; recovery stopped rather than deleting it.'
    }

    if (-not $secondCopy.Contains('eligible_voters: rows')) {
      throw 'The second endpoint is not the complete verified copy.'
    }

    Write-Step 'Removing only the first incomplete endpoint copy...'
    $repaired = $source.Substring(0, $first) + $source.Substring($second)

    if (([regex]::Matches($repaired, [regex]::Escape($marker))).Count -ne 1) {
      throw 'Recovery did not leave exactly one endpoint.'
    }

    foreach ($requiredMarker in @(
      "'/eligible-voters'",
      'eligibleVoterListQuerySchema.safeParse(req.query)',
      "requireAdministratorRole('ELECTION_ADMIN')",
      'identity_reference_status',
      'eligible_voters: rows'
    )) {
      if (-not $repaired.Contains($requiredMarker)) {
        throw "The retained endpoint is missing: $requiredMarker"
      }
    }

    [System.IO.File]::WriteAllText($adminRoutesPath, $repaired, $utf8NoBom)

    Write-Step 'Checking repaired JavaScript syntax...'
    & node --check $adminRoutesPath
    if ($LASTEXITCODE -ne 0) {
      throw 'Repaired admin_routes.js syntax check failed.'
    }

    Write-Step 'Checking the protected database read-only...'
    $checkOutput = & node -e $databaseCheck
    if ($LASTEXITCODE -ne 0) {
      throw "Read-only database check failed: $checkOutput"
    }
    $check = $checkOutput | ConvertFrom-Json

    if (
      $check.quick -ne 'ok' -or
      $check.foreignKeyErrors -ne 0 -or
      -not $check.chain.valid -or
      $check.registryRows -ne 2 -or
      $check.claimedRows -ne 2
    ) {
      throw 'The database verification did not produce the expected protected state.'
    }
  } finally {
    Pop-Location
  }

  $result = [ordered]@{
    completed_at = (Get-Date).ToString('o')
    incomplete_duplicate_removed = $true
    complete_endpoint_preserved = $true
    endpoint_copies_after_repair = 1
    administrator_authentication_required = $true
    election_admin_role_required = $true
    database_modified = $false
    registry_rows = $check.registryRows
    claimed_registry_rows = $check.claimedRows
    ballot_chain_valid = $check.chain.valid
    ballots_checked = $check.chain.ballotsChecked
    foreign_key_errors = $check.foreignKeyErrors
    sqlite_quick_check = $check.quick
    backup_root = $backupRoot
    report_root = $reportRoot
  }

  $result | ConvertTo-Json -Depth 6 |
    Set-Content -LiteralPath (Join-Path $reportRoot 'admin-eligible-get-recovery-result.json') -Encoding UTF8

  Write-Host "`nSECUREVOTE ADMIN ELIGIBLE-REGISTRY GET RECOVERY PASSED." -ForegroundColor Green
  Write-Host 'Incomplete duplicate removed: True'
  Write-Host 'Complete protected endpoint preserved: True'
  Write-Host 'Endpoint copies after repair: 1'
  Write-Host 'Administrator authentication required: True'
  Write-Host 'ELECTION_ADMIN role required: True'
  Write-Host 'Live database modified: False'
  Write-Host "Registry rows preserved: $($check.registryRows)"
  Write-Host "Ballot chain valid: $($check.chain.valid)"
  Write-Host "Ballots checked: $($check.chain.ballotsChecked)"
  Write-Host "Foreign-key errors: $($check.foreignKeyErrors)"
  Write-Host "SQLite quick check: $($check.quick)"
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  Write-Host "`nRecovery failed. Restoring the exact previous admin_routes.js..." -ForegroundColor Yellow
  try {
    Copy-Item -LiteralPath (Join-Path $backupRoot 'admin_routes.js') -Destination $adminRoutesPath -Force
    Write-Host 'Previous admin_routes.js restored.' -ForegroundColor Yellow
  } catch {
    Write-Host "Automatic restoration needs attention: $($_.Exception.Message)" -ForegroundColor Red
  }
  Write-Host "Backup: $backupRoot" -ForegroundColor Red
  throw
}
