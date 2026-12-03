$ErrorActionPreference = 'Stop'

$backend = 'C:\dev\backend'
$backupRoot = 'C:\dev\securevote-backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = Join-Path $backupRoot "face-step3c1-backend-contract-$stamp"

$schemaPath = Join-Path $backend 'face_enrollment_schema.js'
$servicePath = Join-Path $backend 'face_enrollment_service.js'
$routesPath = Join-Path $backend 'face_enrollment_routes.js'
$testPath = Join-Path $backend 'test_face_enrollment.js'

foreach ($path in @($schemaPath, $servicePath, $routesPath, $testPath)) {
  if (-not (Test-Path $path)) {
    throw "Required SecureVote backend file not found: $path"
  }
}

New-Item -ItemType Directory -Path $backup -Force | Out-Null

Copy-Item $schemaPath $backup -Force
Copy-Item $servicePath $backup -Force
Copy-Item $routesPath $backup -Force
Copy-Item $testPath $backup -Force

# Best-effort backup of local SQLite database files while backend is stopped.
$dbBackup = Join-Path $backup 'database-files'
New-Item -ItemType Directory -Path $dbBackup -Force | Out-Null

$dbFiles = Get-ChildItem $backend -Recurse -File -ErrorAction SilentlyContinue |
  Where-Object {
    $_.FullName -notmatch '\\node_modules\\' -and
    $_.Name -match '\.(db|sqlite|sqlite3)(-wal|-shm)?$'
  }

foreach ($file in $dbFiles) {
  $safeName = $file.FullName.Substring($backend.Length).TrimStart('\') -replace '[\\/:*?"<>|]', '_'
  Copy-Item $file.FullName (Join-Path $dbBackup $safeName) -Force
}

Write-Host "Backup created at: $backup"
Write-Host "Updating SecureVote face embedding contract to Human FaceRes (1024 dimensions)..."

# -------------------------------------------------------------------
# 1. Update service constants.
# -------------------------------------------------------------------
$service = Get-Content $servicePath -Raw

if ($service -notmatch "const FACE_MODEL_ID = 'SECUREVOTE_FACE_EMBEDDING_V1';") {
  if ($service -match "const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';") {
    Write-Host "Service model id is already updated."
  } else {
    throw 'Could not find the expected legacy FACE_MODEL_ID constant.'
  }
} else {
  $service = $service.Replace(
    "const FACE_MODEL_ID = 'SECUREVOTE_FACE_EMBEDDING_V1';",
    "const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';"
  )
}

if ($service -notmatch 'const FACE_EMBEDDING_DIMENSIONS = 128;') {
  if ($service -match 'const FACE_EMBEDDING_DIMENSIONS = 1024;') {
    Write-Host "Service embedding dimensions are already updated."
  } else {
    throw 'Could not find the expected legacy embedding dimension constant.'
  }
} else {
  $service = $service.Replace(
    'const FACE_EMBEDDING_DIMENSIONS = 128;',
    'const FACE_EMBEDDING_DIMENSIONS = 1024;'
  )
}

Set-Content -Path $servicePath -Value $service -Encoding UTF8

# -------------------------------------------------------------------
# 2. Replace schema initializer with safe empty-legacy migration.
#    It refuses to destroy any existing biometric rows.
# -------------------------------------------------------------------
$schema = @'
'use strict';

const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const MAX_ENCRYPTED_TEMPLATE_LENGTH = 32768;

function createCurrentFaceEnrollmentTable(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_face_enrollments (
      voter_id              INTEGER PRIMARY KEY,
      model_id              TEXT NOT NULL
        CHECK (model_id = '${FACE_MODEL_ID}'),
      embedding_dimensions  INTEGER NOT NULL
        CHECK (embedding_dimensions = ${FACE_EMBEDDING_DIMENSIONS}),
      encrypted_template    TEXT NOT NULL
        CHECK (
          length(encrypted_template)
          BETWEEN 64 AND ${MAX_ENCRYPTED_TEMPLATE_LENGTH}
        ),
      template_iv           TEXT NOT NULL
        CHECK (length(template_iv) = 16),
      template_auth_tag     TEXT NOT NULL
        CHECK (length(template_auth_tag) = 24),
      template_digest       TEXT NOT NULL
        CHECK (length(template_digest) = 64),
      enrolled_at           TEXT NOT NULL,

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_voter_face_enrollments_enrolled
      ON voter_face_enrollments(enrolled_at DESC);
  `);
}

function currentTableDefinition(db) {
  return db.prepare(`
    SELECT sql
    FROM sqlite_master
    WHERE type = 'table'
      AND name = 'voter_face_enrollments'
  `).get();
}

function tableMatchesCurrentContract(tableSql) {
  const compact = String(tableSql || '')
    .replace(/\s+/g, ' ');

  const dimensionPattern = new RegExp(
    `embedding_dimensions\\s*=\\s*${FACE_EMBEDDING_DIMENSIONS}`
  );

  return (
    compact.includes(FACE_MODEL_ID) &&
    dimensionPattern.test(compact) &&
    compact.includes(
      `BETWEEN 64 AND ${MAX_ENCRYPTED_TEMPLATE_LENGTH}`
    )
  );
}

function initFaceEnrollmentSchema(db) {
  if (!db || typeof db.exec !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  const existing = currentTableDefinition(db);

  if (
    existing &&
    !tableMatchesCurrentContract(existing.sql)
  ) {
    const countRow = db.prepare(`
      SELECT COUNT(*) AS count
      FROM voter_face_enrollments
    `).get();

    if (Number(countRow?.count || 0) > 0) {
      throw new Error(
        'Legacy face enrolment rows exist. Automatic migration was refused to avoid destroying biometric data.'
      );
    }

    db.exec(`
      DROP TABLE voter_face_enrollments;
    `);
  }

  createCurrentFaceEnrollmentTable(db);
}

module.exports = {
  initFaceEnrollmentSchema,
};
'@

Set-Content -Path $schemaPath -Value $schema -Encoding UTF8

# -------------------------------------------------------------------
# 3. Strengthen the isolated test for the new contract and migration.
# -------------------------------------------------------------------
$test = Get-Content $testPath -Raw

$assertMarker = @'
assert.ok(row.encrypted_template.length > 64);
assert.equal(row.encrypted_template.includes('Verified Test Voter'), false);
'@

$assertReplacement = @'
assert.ok(row.encrypted_template.length > 64);
assert.ok(row.encrypted_template.length < 32768);
assert.equal(row.model_id, FACE_MODEL_ID);
assert.equal(
  row.embedding_dimensions,
  FACE_EMBEDDING_DIMENSIONS
);
assert.equal(row.encrypted_template.includes('Verified Test Voter'), false);
'@

if ($test.Contains($assertMarker)) {
  $test = $test.Replace($assertMarker, $assertReplacement)
} elseif ($test -notmatch 'row\.embedding_dimensions') {
  throw 'Could not add new face-template contract assertions.'
}

$closeMarker = @'
console.table({
  EncryptedTemplateStored: true,
  RawImagesStored: false,
  VerifiedVoterRequired: true,
  DuplicateEnrolmentBlocked: true,
  BallotDataAccessed: false,
  BlockchainDataChanged: false,
});

db.close();
'@

$closeReplacement = @'
console.table({
  ModelId: FACE_MODEL_ID,
  EmbeddingDimensions: FACE_EMBEDDING_DIMENSIONS,
  EncryptedTemplateStored: true,
  RawImagesStored: false,
  VerifiedVoterRequired: true,
  DuplicateEnrolmentBlocked: true,
  BallotDataAccessed: false,
  BlockchainDataChanged: false,
});

// Verify that an EMPTY Step 3A legacy table migrates safely.
const legacyDb = new Database(':memory:');
legacyDb.pragma('foreign_keys = ON');

legacyDb.exec(`
  CREATE TABLE voters (
    id INTEGER PRIMARY KEY
  );

  CREATE TABLE voter_face_enrollments (
    voter_id INTEGER PRIMARY KEY,
    model_id TEXT NOT NULL
      CHECK (model_id = 'SECUREVOTE_FACE_EMBEDDING_V1'),
    embedding_dimensions INTEGER NOT NULL
      CHECK (embedding_dimensions = 128),
    encrypted_template TEXT NOT NULL
      CHECK (length(encrypted_template) BETWEEN 64 AND 8192),
    template_iv TEXT NOT NULL
      CHECK (length(template_iv) = 16),
    template_auth_tag TEXT NOT NULL
      CHECK (length(template_auth_tag) = 24),
    template_digest TEXT NOT NULL
      CHECK (length(template_digest) = 64),
    enrolled_at TEXT NOT NULL,
    FOREIGN KEY (voter_id) REFERENCES voters(id)
  );
`);

initFaceEnrollmentSchema(legacyDb);

const migratedSql = legacyDb.prepare(`
  SELECT sql
  FROM sqlite_master
  WHERE type = 'table'
    AND name = 'voter_face_enrollments'
`).get().sql;

assert.equal(
  migratedSql.includes(FACE_MODEL_ID),
  true
);
assert.equal(
  migratedSql.includes(
    `embedding_dimensions = ${FACE_EMBEDDING_DIMENSIONS}`
  ),
  true
);

legacyDb.close();
db.close();
'@

if ($test.Contains($closeMarker)) {
  $test = $test.Replace($closeMarker, $closeReplacement)
} elseif ($test -notmatch 'EMPTY Step 3A legacy table migrates safely') {
  throw 'Could not add the legacy schema migration test.'
}

Set-Content -Path $testPath -Value $test -Encoding UTF8

Write-Host ""
Write-Host "Checking JavaScript syntax..."

foreach ($path in @($schemaPath, $servicePath, $routesPath, $testPath)) {
  Write-Host "Checking: $([System.IO.Path]::GetFileName($path))"
  node --check $path
  if ($LASTEXITCODE -ne 0) {
    throw "JavaScript syntax check failed: $path"
  }
}

Write-Host ""
Write-Host "Running isolated face-enrolment tests..."
Push-Location $backend
try {
  node .\test_face_enrollment.js
  if ($LASTEXITCODE -ne 0) {
    throw 'SecureVote face-enrolment tests failed.'
  }
}
finally {
  Pop-Location
}

Write-Host ""
Write-Host "SecureVote Step 3C.1 backend face-template contract installed successfully."
Write-Host "Model ID: SECUREVOTE_HUMAN_FACERES_V1"
Write-Host "Embedding dimensions: 1024"
Write-Host "Encrypted-template storage limit: 32768 characters"
Write-Host "Legacy EMPTY Step 3A table migration: tested"
Write-Host "Legacy NON-EMPTY table protection: automatic migration refused"
Write-Host "Raw image fields added: False"
Write-Host "Voting / ballot / blockchain code changed: False"
Write-Host ""
Write-Host "Next: restart the SecureVote backend so the live database schema can migrate safely."
