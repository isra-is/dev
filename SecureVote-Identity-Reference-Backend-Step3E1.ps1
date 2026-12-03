param(
  [string]$BackendRoot = "C:\dev\backend"
)

$ErrorActionPreference = 'Stop'

function Write-Utf8NoBom {
  param(
    [string]$Path,
    [string]$Content
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Replace-ExactlyOnce {
  param(
    [string]$Text,
    [string]$Old,
    [string]$New,
    [string]$Description
  )

  $parts = $Text.Split(
    @($Old),
    [System.StringSplitOptions]::None
  )

  if ($parts.Count -ne 2) {
    throw "Expected marker was not found exactly once: $Description"
  }

  return $parts[0] + $New + $parts[1]
}

function Run-NodeCheck {
  param([string]$Path)

  & node --check $Path
  if ($LASTEXITCODE -ne 0) {
    throw "JavaScript syntax check failed: $Path"
  }
}

$requiredFiles = @(
  'server.js',
  'admin_routes.js',
  'eligible_voter_registry.js',
  'face_enrollment_service.js',
  'ballot_integrity.js',
  'voting.db',
  'package.json'
)

foreach ($relativePath in $requiredFiles) {
  $fullPath = Join-Path $BackendRoot $relativePath
  if (-not (Test-Path -LiteralPath $fullPath)) {
    throw "Required backend item is missing: $fullPath"
  }
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupRoot = Join-Path `
  'C:\dev\securevote-backups' `
  "identity-reference-backend-step3e1-$timestamp"
$reportRoot = Join-Path `
  'C:\dev\securevote-reports' `
  "identity-reference-backend-step3e1-$timestamp"

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path $reportRoot -Force | Out-Null

$serverPath = Join-Path $BackendRoot 'server.js'
$adminRoutesPath = Join-Path $BackendRoot 'admin_routes.js'
$schemaPath = Join-Path $BackendRoot 'identity_reference_schema.js'
$servicePath = Join-Path $BackendRoot 'identity_reference_service.js'

$managedPaths = @(
  $serverPath,
  $adminRoutesPath,
  $schemaPath,
  $servicePath
)

$originallyPresent = @{}
foreach ($path in $managedPaths) {
  $originallyPresent[$path] = Test-Path -LiteralPath $path
  if ($originallyPresent[$path]) {
    Copy-Item `
      -LiteralPath $path `
      -Destination $backupRoot `
      -Force
  }
}

$schemaCreatedByInstaller = $false

try {
  Write-Host "Backup created at: $backupRoot"
  Write-Host ''
  Write-Host 'Checking that the backend is stopped...'

  $listening = Get-NetTCPConnection `
    -LocalPort 4000 `
    -State Listen `
    -ErrorAction SilentlyContinue

  if ($listening) {
    throw 'Port 4000 is still listening. Stop the SecureVote backend with Ctrl+C and run this installer again.'
  }

  Push-Location $BackendRoot

  $beforeState = @'
const Database = require('better-sqlite3');
const db = new Database('voting.db', {
  readonly: true,
  fileMustExist: true,
});

function count(table) {
  return Number(
    db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count
  );
}

try {
  const state = {
    voters: count('voters'),
    eligible_voters: count('eligible_voters'),
    ballots: count('ballots'),
    administrators: count('administrators'),
    audit_entries: count('administrator_audit_log'),
  };
  process.stdout.write(JSON.stringify(state));
} finally {
  db.close();
}
'@ | node | ConvertFrom-Json

  Write-Host ''
  Write-Host 'Creating the encrypted identity-reference modules...'

  $schemaSource = @'
'use strict';

const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const MAX_ENCRYPTED_TEMPLATE_LENGTH = 32768;

function initIdentityReferenceSchema(db) {
  if (!db || typeof db.exec !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS eligible_voter_identity_references (
      eligible_voter_id      INTEGER PRIMARY KEY,
      model_id               TEXT NOT NULL
        CHECK (model_id = '${FACE_MODEL_ID}'),
      embedding_dimensions   INTEGER NOT NULL
        CHECK (embedding_dimensions = ${FACE_EMBEDDING_DIMENSIONS}),
      encrypted_template     TEXT NOT NULL
        CHECK (
          length(encrypted_template)
          BETWEEN 64 AND ${MAX_ENCRYPTED_TEMPLATE_LENGTH}
        ),
      template_iv            TEXT NOT NULL
        CHECK (length(template_iv) = 16),
      template_auth_tag      TEXT NOT NULL
        CHECK (length(template_auth_tag) = 24),
      template_digest        TEXT NOT NULL
        CHECK (length(template_digest) = 64),
      uploaded_by            INTEGER NOT NULL,
      created_at             TEXT NOT NULL,
      updated_at             TEXT NOT NULL,

      FOREIGN KEY (eligible_voter_id)
        REFERENCES eligible_voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (uploaded_by)
        REFERENCES administrators(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_identity_references_updated
      ON eligible_voter_identity_references(updated_at DESC);
  `);
}

module.exports = {
  initIdentityReferenceSchema,
};
'@

  $serviceSource = @'
'use strict';

const {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} = require('node:crypto');

const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const DEFAULT_DUPLICATE_THRESHOLD = 0.92;

class IdentityReferenceError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'IdentityReferenceError';
    this.statusCode = statusCode;
  }
}

function readEncryptionKey() {
  const configured = process.env.FACE_TEMPLATE_ENCRYPTION_KEY;

  if (
    typeof configured !== 'string' ||
    !/^[0-9a-fA-F]{64}$/.test(configured)
  ) {
    throw new Error(
      'FACE_TEMPLATE_ENCRYPTION_KEY must contain exactly 64 hexadecimal characters.'
    );
  }

  return Buffer.from(configured, 'hex');
}

function readDuplicateThreshold() {
  const configured = process.env.IDENTITY_REFERENCE_DUPLICATE_THRESHOLD;

  if (configured === undefined || configured === '') {
    return DEFAULT_DUPLICATE_THRESHOLD;
  }

  const value = Number(configured);
  if (!Number.isFinite(value) || value < 0.8 || value > 0.99) {
    throw new Error(
      'IDENTITY_REFERENCE_DUPLICATE_THRESHOLD must be between 0.8 and 0.99.'
    );
  }

  return value;
}

function normalizeEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new IdentityReferenceError(
      400,
      `The identity reference must contain exactly ${FACE_EMBEDDING_DIMENSIONS} face values.`
    );
  }

  const values = embedding.map((value) => Number(value));
  if (
    values.some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 10
    )
  ) {
    throw new IdentityReferenceError(
      400,
      'The identity reference contains an invalid face value.'
    );
  }

  const magnitude = Math.sqrt(
    values.reduce((total, value) => total + (value * value), 0)
  );

  if (!Number.isFinite(magnitude) || magnitude < 0.000001) {
    throw new IdentityReferenceError(
      400,
      'The identity reference face descriptor is empty or invalid.'
    );
  }

  return values.map(
    (value) => Number((value / magnitude).toFixed(8))
  );
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < FACE_EMBEDDING_DIMENSIONS; index += 1) {
    const valueA = Number(a[index]);
    const valueB = Number(b[index]);
    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }

  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  if (!Number.isFinite(denominator) || denominator < 0.000001) {
    throw new Error('Stored identity reference could not be compared.');
  }

  return Math.max(-1, Math.min(1, dot / denominator));
}

function makeAdditionalData(eligibleVoterId) {
  return Buffer.from(
    `securevote:identity-reference:v1:eligible-voter:${eligibleVoterId}`,
    'utf8'
  );
}

function encryptTemplate({ eligibleVoterId, embedding, capturedAt, key }) {
  const plaintext = Buffer.from(
    JSON.stringify({
      version: 1,
      model_id: FACE_MODEL_ID,
      embedding,
      captured_at: capturedAt,
    }),
    'utf8'
  );

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(makeAdditionalData(eligibleVoterId));

  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);

  return {
    encryptedTemplate: ciphertext.toString('base64'),
    templateIv: iv.toString('base64'),
    templateAuthTag: cipher.getAuthTag().toString('base64'),
    templateDigest: createHmac('sha256', key)
      .update(plaintext)
      .digest('hex'),
  };
}

function decryptTemplate({ eligibleVoterId, row, key }) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(row.template_iv, 'base64')
  );

  decipher.setAAD(makeAdditionalData(eligibleVoterId));
  decipher.setAuthTag(Buffer.from(row.template_auth_tag, 'base64'));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(row.encrypted_template, 'base64')),
    decipher.final(),
  ]);

  const expected = Buffer.from(row.template_digest, 'hex');
  const actual = createHmac('sha256', key)
    .update(plaintext)
    .digest();

  if (
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  ) {
    throw new Error(
      'The encrypted identity reference failed integrity verification.'
    );
  }

  const parsed = JSON.parse(plaintext.toString('utf8'));
  if (
    parsed.version !== 1 ||
    parsed.model_id !== FACE_MODEL_ID ||
    !Array.isArray(parsed.embedding) ||
    parsed.embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new Error('Stored identity reference has an unsupported format.');
  }

  return parsed;
}

function createIdentityReferenceService({ db }) {
  if (!db || typeof db.prepare !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  const encryptionKey = readEncryptionKey();
  const duplicateThreshold = readDuplicateThreshold();

  const findEligibleVoter = db.prepare(`
    SELECT id, voter_id, eligibility_status, identity_reference_status
    FROM eligible_voters
    WHERE id = ?
  `);

  const findReference = db.prepare(`
    SELECT
      eligible_voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      uploaded_by,
      created_at,
      updated_at
    FROM eligible_voter_identity_references
    WHERE eligible_voter_id = ?
  `);

  const listOtherReferences = db.prepare(`
    SELECT
      eligible_voter_id,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest
    FROM eligible_voter_identity_references
    WHERE eligible_voter_id <> ?
  `);

  const upsertReference = db.prepare(`
    INSERT INTO eligible_voter_identity_references (
      eligible_voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      uploaded_by,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(eligible_voter_id) DO UPDATE SET
      model_id = excluded.model_id,
      embedding_dimensions = excluded.embedding_dimensions,
      encrypted_template = excluded.encrypted_template,
      template_iv = excluded.template_iv,
      template_auth_tag = excluded.template_auth_tag,
      template_digest = excluded.template_digest,
      uploaded_by = excluded.uploaded_by,
      updated_at = excluded.updated_at
  `);

  const markReferenceVerified = db.prepare(`
    UPDATE eligible_voters
    SET identity_reference_status = 'VERIFIED'
    WHERE id = ?
  `);

  function setIdentityReference({
    eligibleVoterId,
    modelId,
    embedding,
    administratorId,
  }) {
    const eligibleVoter = findEligibleVoter.get(eligibleVoterId);
    if (!eligibleVoter) {
      throw new IdentityReferenceError(
        404,
        'Eligible-voter record not found.'
      );
    }

    if (eligibleVoter.eligibility_status !== 'ELIGIBLE') {
      throw new IdentityReferenceError(
        409,
        'Only an eligible voter can receive an identity reference.'
      );
    }

    if (modelId !== FACE_MODEL_ID) {
      throw new IdentityReferenceError(
        400,
        'Unsupported identity-reference face model.'
      );
    }

    const normalized = normalizeEmbedding(embedding);

    for (const row of listOtherReferences.all(eligibleVoterId)) {
      const other = decryptTemplate({
        eligibleVoterId: row.eligible_voter_id,
        row,
        key: encryptionKey,
      });

      const similarity = cosineSimilarity(other.embedding, normalized);
      if (similarity >= duplicateThreshold) {
        throw new IdentityReferenceError(
          409,
          'This face reference is already linked to another eligible Voter ID.'
        );
      }
    }

    const existing = findReference.get(eligibleVoterId);
    const capturedAt = new Date().toISOString();
    const encrypted = encryptTemplate({
      eligibleVoterId,
      embedding: normalized,
      capturedAt,
      key: encryptionKey,
    });

    upsertReference.run(
      eligibleVoterId,
      FACE_MODEL_ID,
      FACE_EMBEDDING_DIMENSIONS,
      encrypted.encryptedTemplate,
      encrypted.templateIv,
      encrypted.templateAuthTag,
      encrypted.templateDigest,
      administratorId,
      existing ? existing.created_at : capturedAt,
      capturedAt
    );

    markReferenceVerified.run(eligibleVoterId);

    return {
      replaced: Boolean(existing),
      reference: {
        eligible_voter_id: Number(eligibleVoterId),
        voter_id: eligibleVoter.voter_id,
        identity_reference_status: 'VERIFIED',
        model_id: FACE_MODEL_ID,
        embedding_dimensions: FACE_EMBEDDING_DIMENSIONS,
        updated_at: capturedAt,
      },
    };
  }

  function verifyStoredReference(eligibleVoterId) {
    const row = findReference.get(eligibleVoterId);
    if (!row) {
      return false;
    }

    decryptTemplate({
      eligibleVoterId,
      row,
      key: encryptionKey,
    });
    return true;
  }

  return {
    duplicateThreshold,
    setIdentityReference,
    verifyStoredReference,
  };
}

module.exports = {
  IdentityReferenceError,
  createIdentityReferenceService,
};
'@

  Write-Utf8NoBom -Path $schemaPath -Content $schemaSource
  Write-Utf8NoBom -Path $servicePath -Content $serviceSource

  Write-Host 'Connecting the administrator API...'

  $adminText = [System.IO.File]::ReadAllText($adminRoutesPath)

  if ($adminText.Contains('identityReferenceUploadSchema')) {
    throw 'Identity-reference API markers already exist in admin_routes.js.'
  }

  $adminText = Replace-ExactlyOnce `
    -Text $adminText `
    -Old "const { z } = require('zod');" `
    -New @"
const { z } = require('zod');
const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');
const {
  IdentityReferenceError,
} = require('./identity_reference_service');
"@ `
    -Description 'administrator imports'

  $adminText = Replace-ExactlyOnce `
    -Text $adminText `
    -Old 'const eligibleVoterStatusSchema = z' `
    -New @'
const identityReferenceUploadSchema = z
  .object({
    model_id: z.literal(FACE_MODEL_ID),
    embedding: z
      .array(
        z.number().finite().min(-10).max(10)
      )
      .length(FACE_EMBEDDING_DIMENSIONS),
  })
  .strict();

const eligibleVoterStatusSchema = z
'@ `
    -Description 'identity-reference request schema position'

  $adminText = Replace-ExactlyOnce `
    -Text $adminText `
    -Old @'
function createAdminRouter({
  db,
  verifyBallotChain,
}) {
'@ `
    -New @'
function createAdminRouter({
  db,
  verifyBallotChain,
  identityReferenceService,
}) {
  if (!identityReferenceService) {
    throw new TypeError(
      'The identity-reference service is required.'
    );
  }
'@ `
    -Description 'administrator router dependencies'

  $identityRoute = @'
  const saveIdentityReference = db.transaction(({
    eligibleVoterId,
    modelId,
    embedding,
    adminId,
    adminRole,
  }) => {
    const result = identityReferenceService.setIdentityReference({
      eligibleVoterId,
      modelId,
      embedding,
      administratorId: adminId,
    });

    appendAdminAuditEntry({
      adminId,
      adminRole,
      action: result.replaced
        ? 'ELIGIBLE_VOTER_IDENTITY_REFERENCE_REPLACED'
        : 'ELIGIBLE_VOTER_IDENTITY_REFERENCE_SET',
      resourceType: 'ELIGIBLE_VOTER_IDENTITY_REFERENCE',
      resourceId: eligibleVoterId,
      outcome: 'SUCCESS',
      details: {
        voter_id: result.reference.voter_id,
        model_id: result.reference.model_id,
        embedding_dimensions:
          result.reference.embedding_dimensions,
      },
    });

    return result;
  });

  // POST /api/admin/eligible-voters/:registryId/identity-reference
  // The browser extracts the face descriptor locally. Raw photographs
  // are never accepted or retained by this endpoint.
  router.post(
    '/eligible-voters/:registryId/identity-reference',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const eligibleVoterId = parsePositiveId(req.params.registryId);
      if (eligibleVoterId === null) {
        return res.status(400).json({
          error: 'Invalid eligible-voter registry ID.',
        });
      }

      const validation = identityReferenceUploadSchema.safeParse(req.body);
      if (!validation.success) {
        return sendValidationError(res, validation.error);
      }

      try {
        const result = saveIdentityReference.immediate({
          eligibleVoterId,
          modelId: validation.data.model_id,
          embedding: validation.data.embedding,
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
        });

        return res.status(result.replaced ? 200 : 201).json({
          message: result.replaced
            ? 'Identity reference replaced securely.'
            : 'Identity reference stored securely.',
          raw_photo_stored: false,
          identity_reference: result.reference,
        });
      } catch (err) {
        if (err instanceof IdentityReferenceError) {
          return res.status(err.statusCode).json({
            error: err.message,
          });
        }

        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Identity-reference service is temporarily busy. Please try again.',
          });
        }

        console.error('identity-reference storage error:', err);
        return res.status(500).json({
          error: 'Unable to store the identity reference.',
        });
      }
    }
  );

'@

  $adminText = Replace-ExactlyOnce `
    -Text $adminText `
    -Old '// GET /api/admin/eligible-voters' `
    -New ($identityRoute + '// GET /api/admin/eligible-voters') `
    -Description 'eligible-voter GET route'

  Write-Utf8NoBom -Path $adminRoutesPath -Content $adminText

  Write-Host 'Connecting backend startup...'

  $serverText = [System.IO.File]::ReadAllText($serverPath)

  if ($serverText.Contains('initIdentityReferenceSchema')) {
    throw 'Identity-reference startup markers already exist in server.js.'
  }

  $serverText = Replace-ExactlyOnce `
    -Text $serverText `
    -Old @'
const {
  initEligibleVoterRegistry,
} = require('./eligible_voter_registry');
'@ `
    -New @'
const {
  initEligibleVoterRegistry,
} = require('./eligible_voter_registry');
const {
  initIdentityReferenceSchema,
} = require('./identity_reference_schema');
const {
  createIdentityReferenceService,
} = require('./identity_reference_service');
'@ `
    -Description 'identity-reference startup imports'

  $serverText = Replace-ExactlyOnce `
    -Text $serverText `
    -Old 'initEligibleVoterRegistry(db);' `
    -New @'
initEligibleVoterRegistry(db);
initIdentityReferenceSchema(db);

const identityReferenceService =
  createIdentityReferenceService({ db });
'@ `
    -Description 'identity-reference startup initialization'

  $serverText = Replace-ExactlyOnce `
    -Text $serverText `
    -Old @'
  createAdminRouter({
    db,
    verifyBallotChain,
  })
'@ `
    -New @'
  createAdminRouter({
    db,
    verifyBallotChain,
    identityReferenceService,
  })
'@ `
    -Description 'administrator router startup call'

  Write-Utf8NoBom -Path $serverPath -Content $serverText

  Write-Host ''
  Write-Host 'Checking JavaScript syntax...'
  Run-NodeCheck $schemaPath
  Run-NodeCheck $servicePath
  Run-NodeCheck $adminRoutesPath
  Run-NodeCheck $serverPath

  Write-Host ''
  Write-Host 'Testing encryption and duplicate-face protection in memory...'

  $isolatedTest = @'
process.env.FACE_TEMPLATE_ENCRYPTION_KEY = '11'.repeat(32);

const Database = require('better-sqlite3');
const { initEligibleVoterRegistry } = require('./eligible_voter_registry');
const { initIdentityReferenceSchema } = require('./identity_reference_schema');
const {
  createIdentityReferenceService,
  IdentityReferenceError,
} = require('./identity_reference_service');
const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`
  CREATE TABLE voters (id INTEGER PRIMARY KEY);
  CREATE TABLE administrators (id INTEGER PRIMARY KEY);
  INSERT INTO administrators (id) VALUES (1);
`);

initEligibleVoterRegistry(db);
initIdentityReferenceSchema(db);

db.prepare(`
  INSERT INTO eligible_voters (
    voter_id, full_name, date_of_birth, state, constituency
  ) VALUES (?, ?, ?, ?, ?)
`).run('4DM23IC101', 'First Demo', '2000-01-01', 'Karnataka', 'Mangalore');

db.prepare(`
  INSERT INTO eligible_voters (
    voter_id, full_name, date_of_birth, state, constituency
  ) VALUES (?, ?, ?, ?, ?)
`).run('4DM23IC102', 'Second Demo', '2000-01-01', 'Karnataka', 'Mangalore');

const service = createIdentityReferenceService({ db });
const first = Array(FACE_EMBEDDING_DIMENSIONS).fill(0);
first[0] = 1;

const second = Array(FACE_EMBEDDING_DIMENSIONS).fill(0);
second[1] = 1;

const stored = service.setIdentityReference({
  eligibleVoterId: 1,
  modelId: FACE_MODEL_ID,
  embedding: first,
  administratorId: 1,
});

if (stored.replaced || !service.verifyStoredReference(1)) {
  throw new Error('Encrypted reference storage test failed.');
}

const row = db.prepare(`
  SELECT encrypted_template
  FROM eligible_voter_identity_references
  WHERE eligible_voter_id = 1
`).get();

if (!row || row.encrypted_template.includes('embedding')) {
  throw new Error('Identity reference was not encrypted.');
}

let duplicateBlocked = false;
try {
  service.setIdentityReference({
    eligibleVoterId: 2,
    modelId: FACE_MODEL_ID,
    embedding: first,
    administratorId: 1,
  });
} catch (error) {
  duplicateBlocked =
    error instanceof IdentityReferenceError &&
    error.statusCode === 409;
}

if (!duplicateBlocked) {
  throw new Error('Duplicate face reference was not blocked.');
}

service.setIdentityReference({
  eligibleVoterId: 2,
  modelId: FACE_MODEL_ID,
  embedding: second,
  administratorId: 1,
});

const verified = db.prepare(`
  SELECT COUNT(*) AS count
  FROM eligible_voters
  WHERE identity_reference_status = 'VERIFIED'
`).get();

if (Number(verified.count) !== 2) {
  throw new Error('Reference status update test failed.');
}

db.close();
console.log('Isolated identity-reference tests passed.');
'@

  $isolatedTest | node
  if ($LASTEXITCODE -ne 0) {
    throw 'Isolated identity-reference tests failed.'
  }

  Write-Host ''
  Write-Host 'Installing the empty identity-reference table...'

  $schemaExistedBefore = @'
const Database = require('better-sqlite3');
const db = new Database('voting.db', { readonly: true, fileMustExist: true });
try {
  const row = db.prepare(`
    SELECT 1 AS present
    FROM sqlite_master
    WHERE type = 'table'
      AND name = 'eligible_voter_identity_references'
  `).get();
  process.stdout.write(row ? 'true' : 'false');
} finally {
  db.close();
}
'@ | node

  $installSchema = @'
const Database = require('better-sqlite3');
const { initIdentityReferenceSchema } = require('./identity_reference_schema');
const db = new Database('voting.db', { fileMustExist: true });
try {
  db.pragma('foreign_keys = ON');
  db.transaction(() => initIdentityReferenceSchema(db))();
} finally {
  db.close();
}
'@

  $installSchema | node
  if ($LASTEXITCODE -ne 0) {
    throw 'Live identity-reference schema installation failed.'
  }

  $schemaCreatedByInstaller = ($schemaExistedBefore.Trim() -eq 'false')

  Write-Host 'Verifying live data and database integrity read-only...'

  $afterJson = @'
const Database = require('better-sqlite3');
const { verifyBallotChain } = require('./ballot_integrity');
const db = new Database('voting.db', {
  readonly: true,
  fileMustExist: true,
});

function count(table) {
  return Number(
    db.prepare(`SELECT COUNT(*) AS count FROM ${table}`).get().count
  );
}

try {
  const quickCheck = db.pragma('quick_check', { simple: true });
  const foreignKeys = db.pragma('foreign_key_check');
  const ballot = verifyBallotChain(db);
  const state = {
    voters: count('voters'),
    eligible_voters: count('eligible_voters'),
    ballots: count('ballots'),
    administrators: count('administrators'),
    audit_entries: count('administrator_audit_log'),
    identity_references: count('eligible_voter_identity_references'),
    quick_check: quickCheck,
    foreign_key_errors: foreignKeys.length,
    ballot_chain_valid: ballot.valid,
    ballots_checked: ballot.ballotsChecked,
  };
  process.stdout.write(JSON.stringify(state));
} finally {
  db.close();
}
'@ | node

  if ($LASTEXITCODE -ne 0) {
    throw 'Live database verification failed.'
  }

  $afterState = $afterJson | ConvertFrom-Json

  foreach ($name in @(
    'voters',
    'eligible_voters',
    'ballots',
    'administrators',
    'audit_entries'
  )) {
    if ([int64]$beforeState.$name -ne [int64]$afterState.$name) {
      throw "Protected live row count changed unexpectedly: $name"
    }
  }

  if ([int64]$afterState.identity_references -ne 0) {
    throw 'The foundation step must not add a live identity reference.'
  }

  if (
    $afterState.quick_check -ne 'ok' -or
    [int64]$afterState.foreign_key_errors -ne 0 -or
    -not [bool]$afterState.ballot_chain_valid
  ) {
    throw 'Database integrity verification failed.'
  }

  $report = [ordered]@{
    step = '3E1'
    passed = $true
    installed_at = (Get-Date).ToString('o')
    encrypted_reference_table = $true
    identity_reference_rows_added = 0
    raw_photo_storage = $false
    face_model = 'SECUREVOTE_HUMAN_FACERES_V1'
    embedding_dimensions = 1024
    duplicate_reference_blocked = $true
    administrator_authentication_required = $true
    election_admin_role_required = $true
    protected_rows_unchanged = $true
    ballot_chain_valid = [bool]$afterState.ballot_chain_valid
    ballots_checked = [int64]$afterState.ballots_checked
    foreign_key_errors = [int64]$afterState.foreign_key_errors
    sqlite_quick_check = $afterState.quick_check
  }

  $reportPath = Join-Path $reportRoot 'summary.json'
  Write-Utf8NoBom `
    -Path $reportPath `
    -Content ($report | ConvertTo-Json -Depth 4)

  Pop-Location

  Write-Host ''
  Write-Host 'SECUREVOTE IDENTITY-REFERENCE BACKEND FOUNDATION PASSED.'
  Write-Host 'Encrypted identity-reference table created: True'
  Write-Host 'Raw ID-card photographs stored: False'
  Write-Host 'Live identity references added in this step: 0'
  Write-Host 'Administrator authentication required: True'
  Write-Host 'ELECTION_ADMIN role required: True'
  Write-Host 'Duplicate face reference blocked: True'
  Write-Host 'Existing voters, registry, ballots and audit rows unchanged: True'
  Write-Host "Ballot chain valid: $($afterState.ballot_chain_valid)"
  Write-Host "Ballots checked: $($afterState.ballots_checked)"
  Write-Host "Foreign-key errors: $($afterState.foreign_key_errors)"
  Write-Host "SQLite quick check: $($afterState.quick_check)"
  Write-Host 'Face-enrolment enforcement enabled: False'
  Write-Host "Recoverable backup: $backupRoot"
  Write-Host "Verification report: $reportRoot"
} catch {
  if ((Get-Location).Path -eq $BackendRoot) {
    Pop-Location
  }

  Write-Host ''
  Write-Host 'Step 3E1 failed. Restoring the previous backend files...'

  foreach ($path in $managedPaths) {
    $name = Split-Path $path -Leaf
    $backupPath = Join-Path $backupRoot $name

    if ($originallyPresent[$path]) {
      Copy-Item `
        -LiteralPath $backupPath `
        -Destination $path `
        -Force
    } elseif (Test-Path -LiteralPath $path) {
      Remove-Item -LiteralPath $path -Force
    }
  }

  if ($schemaCreatedByInstaller) {
    Push-Location $BackendRoot
    @'
const Database = require('better-sqlite3');
const db = new Database('voting.db', { fileMustExist: true });
try {
  const row = db.prepare(`
    SELECT COUNT(*) AS count
    FROM eligible_voter_identity_references
  `).get();
  if (Number(row.count) === 0) {
    db.exec(`
      DROP TABLE eligible_voter_identity_references;
    `);
  }
} finally {
  db.close();
}
'@ | node
    Pop-Location
  }

  Write-Host 'Previous backend files restored.'
  Write-Host "Backup: $backupRoot"
  throw
}
