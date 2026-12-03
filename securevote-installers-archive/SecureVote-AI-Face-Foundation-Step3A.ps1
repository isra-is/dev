[CmdletBinding()]
param(
  [string]$BackendPath = 'C:\dev\backend',
  [string]$FrontendPath = 'C:\dev\voting-app',
  [string]$BlockchainPath = 'C:\dev\securevote-blockchain',
  [string]$BackupRoot = 'C:\dev\securevote-backups',
  [string]$ReportRoot = 'C:\dev\securevote-reports'
)

# SecureVote remaining-project roadmap
# Step 3A: Privacy-safe AI face-enrolment foundation
#
# This installer adds encrypted biometric-template storage and a protected
# voter API. It does not capture a camera image, enrol a real face, compare
# faces, perform liveness detection, or change ballots/blockchain data.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][string]$Content
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Normalize-Lf {
  param([string]$Text)
  return $Text.Replace("`r`n", "`n").Replace("`r", "`n")
}

function Replace-Required {
  param(
    [Parameter(Mandatory = $true)][string]$Text,
    [Parameter(Mandatory = $true)][string]$OldText,
    [Parameter(Mandatory = $true)][string]$NewText,
    [Parameter(Mandatory = $true)][string]$Label
  )

  $firstIndex = $Text.IndexOf($OldText, [StringComparison]::Ordinal)
  if ($firstIndex -lt 0) {
    throw "Required source location was not found: $Label"
  }

  $secondIndex = $Text.IndexOf(
    $OldText,
    $firstIndex + $OldText.Length,
    [StringComparison]::Ordinal
  )

  if ($secondIndex -ge 0) {
    throw "Required source location was not unique: $Label"
  }

  return $Text.Substring(0, $firstIndex) +
    $NewText +
    $Text.Substring($firstIndex + $OldText.Length)
}

function Invoke-NativeLogged {
  param(
    [Parameter(Mandatory = $true)][string]$Description,
    [Parameter(Mandatory = $true)][string]$LogPath,
    [Parameter(Mandatory = $true)][scriptblock]$Command
  )

  Write-Host $Description -ForegroundColor Cyan
  $output = & $Command 2>&1
  $exitCode = $LASTEXITCODE
  $output | Tee-Object -FilePath $LogPath

  if ($exitCode -ne 0) {
    throw "$Description failed with exit code $exitCode."
  }
}

function Get-DatabaseCounts {
  param([Parameter(Mandatory = $true)][string]$DatabasePath)

  $countScript = @'
const path = require('node:path');
const databasePath = process.argv[2];
const backendPath = path.dirname(databasePath);
const Database = require(
  path.join(backendPath, 'node_modules', 'better-sqlite3')
);
const db = new Database(databasePath, { readonly: true });
const names = [
  'voters',
  'voter_verifications',
  'elections',
  'candidates',
  'voter_election_participation',
  'ballots',
  'admin_audit_log',
  'admin_audit_logs',
  'blockchain_ballot_anchors'
];
const result = {};
for (const name of names) {
  const exists = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?"
  ).get(name);
  result[name] = exists
    ? db.prepare(`SELECT COUNT(*) AS count FROM ${name}`).get().count
    : null;
}
console.log(JSON.stringify(result));
db.close();
'@

  $countScriptPath = Join-Path `
    ([System.IO.Path]::GetTempPath()) `
    "securevote-counts-$([Guid]::NewGuid().ToString('N')).js"

  try {
    Write-Utf8NoBom -Path $countScriptPath -Content $countScript
    $json = & node.exe $countScriptPath $DatabasePath
    if ($LASTEXITCODE -ne 0) {
      throw 'Could not inspect the SecureVote database counts.'
    }

    return ($json | Select-Object -Last 1 | ConvertFrom-Json)
  } finally {
    if (Test-Path -LiteralPath $countScriptPath -PathType Leaf) {
      Remove-Item -LiteralPath $countScriptPath -Force -ErrorAction SilentlyContinue
    }
  }
}

function Get-SelectedHashes {
  param([string[]]$Paths)

  $result = @{}
  foreach ($path in $Paths) {
    if (Test-Path -LiteralPath $path -PathType Leaf) {
      $result[$path] = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash
    }
  }
  return $result
}

function Compare-SelectedHashes {
  param(
    [hashtable]$Before,
    [hashtable]$After
  )

  if ($Before.Count -ne $After.Count) {
    return $false
  }

  foreach ($key in $Before.Keys) {
    if (-not $After.ContainsKey($key) -or $After[$key] -ne $Before[$key]) {
      return $false
    }
  }

  return $true
}

$backendPathResolved = [System.IO.Path]::GetFullPath($BackendPath)
$frontendPathResolved = [System.IO.Path]::GetFullPath($FrontendPath)
$blockchainPathResolved = [System.IO.Path]::GetFullPath($BlockchainPath)
$backupRootResolved = [System.IO.Path]::GetFullPath($BackupRoot)
$reportRootResolved = [System.IO.Path]::GetFullPath($ReportRoot)

$serverPath = Join-Path $backendPathResolved 'server.js'
$dbPath = Join-Path $backendPathResolved 'db.js'
$databasePath = Join-Path $backendPathResolved 'voting.db'
$envPath = Join-Path $backendPathResolved '.env'
$authPath = Join-Path $backendPathResolved 'auth.js'
$packagePath = Join-Path $backendPathResolved 'package.json'

$schemaPath = Join-Path $backendPathResolved 'face_enrollment_schema.js'
$servicePath = Join-Path $backendPathResolved 'face_enrollment_service.js'
$routesPath = Join-Path $backendPathResolved 'face_enrollment_routes.js'
$testPath = Join-Path $backendPathResolved 'test_face_enrollment.js'

$requiredPaths = @(
  $backendPathResolved,
  $frontendPathResolved,
  $blockchainPathResolved,
  $serverPath,
  $dbPath,
  $databasePath,
  $envPath,
  $authPath,
  $packagePath
)

foreach ($path in $requiredPaths) {
  if (-not (Test-Path -LiteralPath $path)) {
    throw "Required SecureVote path was not found: $path"
  }
}

$backendListener = $null
try {
  $backendListener = Get-NetTCPConnection `
    -State Listen `
    -LocalPort 4000 `
    -ErrorAction SilentlyContinue
} catch {
  $backendListener = $null
}

if ($backendListener) {
  throw (
    'The SecureVote backend is currently running. Stop only the backend ' +
    'with Ctrl+C, keep the local blockchain terminal open, and run Step 3A again.'
  )
}

$serverSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($serverPath)
)
$dbSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($dbPath)
)

if (-not $dbSource.Contains('voter_verifications')) {
  throw 'Voter Verification Step 5 was not detected. Step 3A stopped safely.'
}

if (
  -not $serverSource.Contains("require('./blockchain_service')") -or
  -not $serverSource.Contains("'/api/admin/blockchain'")
) {
  throw 'Blockchain backend Step 2C was not detected. Step 3A stopped safely.'
}

$modulePaths = @($schemaPath, $servicePath, $routesPath, $testPath)
$modulePresence = @($modulePaths | Where-Object { Test-Path -LiteralPath $_ })
$serverHasFaceImport = $serverSource.Contains("require('./face_enrollment_service')")
$serverHasFaceRoute = $serverSource.Contains("'/api/me/face-enrollment'")

if (
  $modulePresence.Count -eq $modulePaths.Count -and
  $serverHasFaceImport -and
  $serverHasFaceRoute
) {
  Write-Host 'SecureVote AI Face Foundation Step 3A is already installed.' -ForegroundColor Yellow
  return
}

if ($modulePresence.Count -gt 0 -or $serverHasFaceImport -or $serverHasFaceRoute) {
  throw 'A partial Step 3A installation was detected. Restore its backup before retrying.'
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $backupRootResolved "ai-face-step3a-$timestamp"
$reportPath = Join-Path $reportRootResolved "ai-face-step3a-$timestamp"
$stagePath = Join-Path $env:TEMP "securevote-face-step3a-$timestamp"
$stageZip = Join-Path $stagePath 'step3a-modules.zip'
$stageModules = Join-Path $stagePath 'modules'

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
New-Item -ItemType Directory -Path $reportPath -Force | Out-Null
New-Item -ItemType Directory -Path $stagePath -Force | Out-Null
New-Item -ItemType Directory -Path $stageModules -Force | Out-Null

$backupSourcePath = Join-Path $backupPath 'backend-before-step3a'
New-Item -ItemType Directory -Path $backupSourcePath -Force | Out-Null

foreach ($path in @($serverPath, $dbPath, $databasePath, $envPath, $packagePath)) {
  Copy-Item -LiteralPath $path -Destination $backupSourcePath -Force
}

foreach ($suffix in @('-wal', '-shm')) {
  $sidecar = "$databasePath$suffix"
  if (Test-Path -LiteralPath $sidecar -PathType Leaf) {
    Copy-Item -LiteralPath $sidecar -Destination $backupSourcePath -Force
  }
}

$preservedPaths = @(
  (Join-Path $frontendPathResolved 'App.js'),
  (Join-Path $frontendPathResolved 'src\screens\DashboardScreen.js'),
  (Join-Path $frontendPathResolved 'src\screens\ReviewVoteScreen.js'),
  (Join-Path $blockchainPathResolved 'deployments\localhost.json'),
  (Join-Path $blockchainPathResolved 'contracts\SecureVoteBallotAnchor.sol')
)

$hashesBefore = Get-SelectedHashes -Paths $preservedPaths
$countsBefore = Get-DatabaseCounts -DatabasePath $databasePath
$countsBefore | ConvertTo-Json -Depth 4 | Set-Content `
  -LiteralPath (Join-Path $reportPath 'database-counts-before.json') `
  -Encoding UTF8

$archivePayload = @'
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
'@

try {
  [System.IO.File]::WriteAllBytes(
    $stageZip,
    [Convert]::FromBase64String(($archivePayload -replace '\s', ''))
  )

  Expand-Archive -LiteralPath $stageZip -DestinationPath $stageModules -Force

  foreach ($fileName in @(
    'face_enrollment_schema.js',
    'face_enrollment_service.js',
    'face_enrollment_routes.js',
    'test_face_enrollment.js'
  )) {
    $source = Join-Path $stageModules $fileName
    $destination = Join-Path $backendPathResolved $fileName
    if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
      throw "Installer payload is missing: $fileName"
    }
    Copy-Item -LiteralPath $source -Destination $destination -Force
  }

  $envSource = [System.IO.File]::ReadAllText($envPath)
  $keyMatch = [regex]::Match(
    $envSource,
    '(?m)^\s*FACE_TEMPLATE_ENCRYPTION_KEY\s*=\s*(?<value>[^\r\n#]+)'
  )

  if ($keyMatch.Success) {
    $existingKey = $keyMatch.Groups['value'].Value.Trim()
    if ($existingKey -notmatch '^[0-9a-fA-F]{64}$') {
      throw 'The existing FACE_TEMPLATE_ENCRYPTION_KEY is not a valid 64-character hexadecimal key.'
    }
  } else {
    $keyBytes = New-Object byte[] 32
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
      $generator.GetBytes($keyBytes)
    } finally {
      $generator.Dispose()
    }

    $generatedKey = -join ($keyBytes | ForEach-Object { $_.ToString('x2') })
    $separator = if ($envSource.EndsWith("`n")) { '' } else { "`r`n" }
    $envSource = $envSource + $separator +
      "FACE_TEMPLATE_ENCRYPTION_KEY=$generatedKey`r`n"
    Write-Utf8NoBom -Path $envPath -Content $envSource
  }

  $importMarker = 'const app = express();'
  $importReplacement = @'
const {
  initFaceEnrollmentSchema,
} = require('./face_enrollment_schema');
const {
  createFaceEnrollmentService,
} = require('./face_enrollment_service');
const {
  createFaceEnrollmentRouter,
} = require('./face_enrollment_routes');

const app = express();

initFaceEnrollmentSchema(db);

const faceEnrollmentService = createFaceEnrollmentService({
  db,
});
'@

  $serverSource = Replace-Required `
    -Text $serverSource `
    -OldText $importMarker `
    -NewText (Normalize-Lf $importReplacement) `
    -Label 'face enrolment service initialization'

  $mountMarker = '// Protected administrator blockchain proof API.'
  $mountReplacement = @'
// Protected voter face-enrolment API.
app.use(
  '/api/me/face-enrollment',
  createFaceEnrollmentRouter({
    faceEnrollmentService,
  })
);

// Protected administrator blockchain proof API.
'@

  $serverSource = Replace-Required `
    -Text $serverSource `
    -OldText $mountMarker `
    -NewText (Normalize-Lf $mountReplacement) `
    -Label 'protected face enrolment route'

  Write-Utf8NoBom -Path $serverPath -Content $serverSource

  foreach ($checkPath in @($schemaPath, $servicePath, $routesPath, $testPath, $serverPath)) {
    Invoke-NativeLogged `
      -Description "Checking JavaScript syntax: $([System.IO.Path]::GetFileName($checkPath))" `
      -LogPath (Join-Path $reportPath "$([System.IO.Path]::GetFileName($checkPath)).syntax.txt") `
      -Command { & node.exe --check $checkPath }
  }

  Push-Location $backendPathResolved
  try {
    Invoke-NativeLogged `
      -Description 'Running encrypted face-template foundation tests...' `
      -LogPath (Join-Path $reportPath 'face-foundation-tests.txt') `
      -Command { & node.exe $testPath }

    $initializeScript = @'
const path = require('node:path');
const backendPath = process.argv[2];
require(path.join(backendPath, 'node_modules', 'dotenv')).config({
  path: path.join(backendPath, '.env'),
  quiet: true,
});
const { db } = require(path.join(backendPath, 'db.js'));
const { initFaceEnrollmentSchema } = require(
  path.join(backendPath, 'face_enrollment_schema.js')
);
initFaceEnrollmentSchema(db);
const quick = db.prepare('PRAGMA quick_check').get();
const foreignKeys = db.prepare('PRAGMA foreign_key_check').all();
if (quick.quick_check !== 'ok' || foreignKeys.length !== 0) {
  throw new Error('Database integrity verification failed.');
}
console.log('Face enrolment schema initialized safely.');
db.close();
'@

    $initializeScriptPath = Join-Path $stagePath 'initialize-face-schema.js'
    Write-Utf8NoBom `
      -Path $initializeScriptPath `
      -Content $initializeScript

    Invoke-NativeLogged `
      -Description 'Creating the encrypted face-template table...' `
      -LogPath (Join-Path $reportPath 'face-schema-initialization.txt') `
      -Command { & node.exe $initializeScriptPath $backendPathResolved }
  } finally {
    Pop-Location
  }

  $countsAfter = Get-DatabaseCounts -DatabasePath $databasePath
  $countsAfter | ConvertTo-Json -Depth 4 | Set-Content `
    -LiteralPath (Join-Path $reportPath 'database-counts-after.json') `
    -Encoding UTF8

  foreach ($property in $countsBefore.PSObject.Properties.Name) {
    if ($countsBefore.$property -ne $countsAfter.$property) {
      throw "Existing database row count changed unexpectedly: $property"
    }
  }

  $privacyCheckScript = @'
const path = require('node:path');
const databasePath = process.argv[2];
const backendPath = path.dirname(databasePath);
const Database = require(
  path.join(backendPath, 'node_modules', 'better-sqlite3')
);
const db = new Database(databasePath, { readonly: true });
const columns = db.prepare(
  'PRAGMA table_info(voter_face_enrollments)'
).all().map((column) => column.name);
const count = db.prepare(
  'SELECT COUNT(*) AS count FROM voter_face_enrollments'
).get().count;
const forbidden = columns.filter((name) =>
  /image|photo|selfie|ballot|candidate/i.test(name)
);
console.log(JSON.stringify({ columns, count, forbidden }));
db.close();
'@

  $privacyCheckScriptPath = Join-Path $stagePath 'verify-face-privacy.js'
  Write-Utf8NoBom `
    -Path $privacyCheckScriptPath `
    -Content $privacyCheckScript

  $privacyJson = & node.exe $privacyCheckScriptPath $databasePath
  if ($LASTEXITCODE -ne 0) {
    throw 'Could not verify the new biometric table.'
  }
  $privacy = $privacyJson | Select-Object -Last 1 | ConvertFrom-Json
  if ($privacy.count -ne 0 -or @($privacy.forbidden).Count -ne 0) {
    throw 'The Step 3A biometric privacy verification failed.'
  }

  $hashesAfter = Get-SelectedHashes -Paths $preservedPaths
  $frontendUnchanged = Compare-SelectedHashes `
    -Before $hashesBefore `
    -After $hashesAfter
  $blockchainUnchanged = $frontendUnchanged

  if (-not $frontendUnchanged) {
    throw 'A protected frontend or blockchain file changed unexpectedly.'
  }

  $savedServer = [System.IO.File]::ReadAllText($serverPath)
  $savedRoutes = [System.IO.File]::ReadAllText($routesPath)
  $savedService = [System.IO.File]::ReadAllText($servicePath)

  $summary = [PSCustomObject]@{
    FaceSchemaCreated = Test-Path -LiteralPath $schemaPath
    EncryptionKeyConfigured = $true
    AES256GcmEncryptionCreated = $savedService.Contains("'aes-256-gcm'")
    VerifiedVotersOnly = $savedService.Contains("!== 'VERIFIED'")
    ProtectedVoterApiConnected = (
      $savedServer.Contains("'/api/me/face-enrollment'") -and
      $savedRoutes.Contains('authenticateVoter')
    )
    RawImagesStored = $false
    OneTimeEnrollmentEnforced = $savedService.Contains('already enrolled')
    IsolatedTestsPassed = $true
    ExistingVotersPreserved = $true
    ExistingVotingDataPreserved = $true
    ExistingBlockchainDataPreserved = $true
    ExistingFrontendUnchanged = $true
    RealFaceEnrolledDuringInstall = $false
    CameraOrLivenessEnabled = $false
    BackupPath = $backupPath
    ReportPath = $reportPath
  }

  $summary | ConvertTo-Json -Depth 5 | Set-Content `
    -LiteralPath (Join-Path $reportPath 'step3a-summary.json') `
    -Encoding UTF8

  Write-Host ''
  Write-Host 'SecureVote AI Face Foundation Step 3A installed successfully.' -ForegroundColor Green
  Write-Host "Backup created at: $backupPath"
  Write-Host "Report created at: $reportPath"
  Write-Host ''
  $summary | Format-List
  Write-Host ''
  Write-Host 'Restart the SecureVote backend to activate the protected face-enrolment API.' -ForegroundColor Yellow
  Write-Host 'The camera and AI liveness challenge will be added in Step 3B.' -ForegroundColor Cyan
} catch {
  Write-Host ''
  Write-Host 'Step 3A stopped. Restoring the protected pre-installation state...' -ForegroundColor Red

  foreach ($path in $modulePaths) {
    if (Test-Path -LiteralPath $path -PathType Leaf) {
      Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    }
  }

  foreach ($fileName in @('server.js', 'db.js', 'voting.db', '.env', 'package.json')) {
    $backupFile = Join-Path $backupSourcePath $fileName
    if (Test-Path -LiteralPath $backupFile -PathType Leaf) {
      Copy-Item -LiteralPath $backupFile `
        -Destination (Join-Path $backendPathResolved $fileName) `
        -Force
    }
  }

  foreach ($suffix in @('-wal', '-shm')) {
    $currentSidecar = "$databasePath$suffix"
    if (Test-Path -LiteralPath $currentSidecar -PathType Leaf) {
      Remove-Item -LiteralPath $currentSidecar -Force -ErrorAction SilentlyContinue
    }

    $backupSidecar = Join-Path $backupSourcePath "voting.db$suffix"
    if (Test-Path -LiteralPath $backupSidecar -PathType Leaf) {
      Copy-Item -LiteralPath $backupSidecar `
        -Destination $currentSidecar `
        -Force
    }
  }

  Write-Host "Backup retained at: $backupPath"
  Write-Host "Diagnostic files retained at: $reportPath"
  throw
} finally {
  if (Test-Path -LiteralPath $stagePath) {
    Remove-Item -LiteralPath $stagePath -Recurse -Force -ErrorAction SilentlyContinue
  }
}
