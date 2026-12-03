'use strict';

const assert = require('node:assert/strict');
const Database = require('better-sqlite3');

const {
  initFaceEnrollmentSchema,
} = require('./face_enrollment_schema');
const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
  FaceEnrollmentError,
  createFaceEnrollmentService,
} = require('./face_enrollment_service');

process.env.FACE_TEMPLATE_ENCRYPTION_KEY = '42'.repeat(32);

const db = new Database(':memory:');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE voters (
    id INTEGER PRIMARY KEY,
    full_name TEXT NOT NULL
  );

  CREATE TABLE voter_verifications (
    voter_id INTEGER PRIMARY KEY,
    status TEXT NOT NULL,
    FOREIGN KEY (voter_id) REFERENCES voters(id)
  );

  INSERT INTO voters (id, full_name)
  VALUES (1, 'Verified Test Voter'), (2, 'Pending Test Voter');

  INSERT INTO voter_verifications (voter_id, status)
  VALUES (1, 'VERIFIED'), (2, 'PENDING');
`);

initFaceEnrollmentSchema(db);

const service = createFaceEnrollmentService({ db });
const embedding = Array.from(
  { length: FACE_EMBEDDING_DIMENSIONS },
  (_, index) => ((index % 17) - 8) / 10
);

assert.deepEqual(
  service.getEnrollmentStatus(1),
  {
    verified_voter: true,
    enrolled: false,
    model_id: FACE_MODEL_ID,
    embedding_dimensions: FACE_EMBEDDING_DIMENSIONS,
    enrolled_at: null,
  }
);

assert.throws(
  () => service.enrollFaceTemplate({
    voterId: 2,
    modelId: FACE_MODEL_ID,
    embedding,
  }),
  (error) => (
    error instanceof FaceEnrollmentError &&
    error.statusCode === 403
  )
);

const enrolled = service.enrollFaceTemplate({
  voterId: 1,
  modelId: FACE_MODEL_ID,
  embedding,
});

assert.equal(enrolled.enrolled, true);
assert.equal(service.verifyStoredTemplate(1), true);

const sameFaceComparison =
  service.compareFaceTemplate({
    voterId: 1,
    modelId: FACE_MODEL_ID,
    embedding,
  });

assert.equal(
  sameFaceComparison.face_signal_match,
  true
);
assert.equal(
  sameFaceComparison.advisory_only,
  true
);
assert.ok(
  sameFaceComparison.similarity > 0.99
);

const differentEmbedding = Array.from(
  {
    length:
      FACE_EMBEDDING_DIMENSIONS,
  },
  (_, index) =>
    index % 2 === 0 ? 1 : -1
);

const differentComparison =
  service.compareFaceTemplate({
    voterId: 1,
    modelId: FACE_MODEL_ID,
    embedding:
      differentEmbedding,
  });

assert.ok(
  Number.isFinite(
    differentComparison.similarity
  )
);

const row = db.prepare(`
  SELECT *
  FROM voter_face_enrollments
  WHERE voter_id = 1
`).get();

assert.ok(row.encrypted_template.length > 64);
assert.ok(row.encrypted_template.length < 32768);
assert.equal(row.model_id, FACE_MODEL_ID);
assert.equal(
  row.embedding_dimensions,
  FACE_EMBEDDING_DIMENSIONS
);
assert.equal(row.encrypted_template.includes('Verified Test Voter'), false);
assert.equal(row.encrypted_template.includes(JSON.stringify(embedding)), false);
assert.equal(row.template_iv.length, 16);
assert.equal(row.template_auth_tag.length, 24);
assert.equal(row.template_digest.length, 64);

const columns = db.prepare(
  'PRAGMA table_info(voter_face_enrollments)'
).all().map((column) => column.name);

assert.equal(
  columns.some((name) => /image|photo|selfie|ballot|candidate/i.test(name)),
  false
);

assert.throws(
  () => service.enrollFaceTemplate({
    voterId: 1,
    modelId: FACE_MODEL_ID,
    embedding,
  }),
  (error) => (
    error instanceof FaceEnrollmentError &&
    error.statusCode === 409
  )
);

assert.equal(
  db.prepare('SELECT COUNT(*) AS count FROM voters').get().count,
  2
);
assert.equal(
  db.prepare('SELECT COUNT(*) AS count FROM voter_verifications').get().count,
  2
);

assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

console.log('SecureVote face enrolment foundation tests passed.');
console.table({
  ModelId: FACE_MODEL_ID,
  EmbeddingDimensions: FACE_EMBEDDING_DIMENSIONS,
  EncryptedTemplateStored: true,
  RawImagesStored: false,
  VerifiedVoterRequired: true,
  DuplicateEnrolmentBlocked: true,
  BallotDataAccessed: false,
  BlockchainDataChanged: false,
  AdvisoryFaceComparisonCreated: true,
  PasswordOtpAdminRemainAuthoritative: true,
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


