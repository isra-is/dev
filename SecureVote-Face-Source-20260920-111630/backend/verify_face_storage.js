'use strict';

const Database = require('better-sqlite3');

const db = new Database(
  'C:\\dev\\backend\\voting.db',
  { readonly: true }
);

const columns = db
  .prepare(`PRAGMA table_info(voter_face_enrollments)`)
  .all();

const faceCount = db.prepare(`
  SELECT COUNT(*) AS count
  FROM voter_face_enrollments
`).get().count;

const latest = db.prepare(`
  SELECT
    model_id,
    embedding_dimensions,
    length(encrypted_template) AS encrypted_length,
    length(template_iv) AS iv_length,
    length(template_auth_tag) AS auth_tag_length,
    length(template_digest) AS digest_length,
    enrolled_at
  FROM voter_face_enrollments
  ORDER BY enrolled_at DESC
  LIMIT 1
`).get();

const ballotCount = db.prepare(`
  SELECT COUNT(*) AS count
  FROM ballots
`).get().count;

const foreignKeyErrors =
  db.prepare(`PRAGMA foreign_key_check`).all();

const rawImageColumns = columns
  .map((column) => column.name)
  .filter((name) =>
    /image|photo|selfie|frame|picture/i.test(name)
  );

const plainEmbeddingColumn = columns
  .some((column) =>
    /^embedding$/i.test(column.name)
  );

console.log('');
console.log('SecureVote encrypted face-enrolment database verification');
console.log('');

console.table({
  FaceEnrollmentRows: faceCount,
  ModelId: latest?.model_id || null,
  EmbeddingDimensions:
    latest?.embedding_dimensions || null,

  EncryptedTemplatePresent:
    Boolean(latest?.encrypted_length),

  EncryptedTemplateLength:
    latest?.encrypted_length || 0,

  AES256GCM_IV_Length:
    latest?.iv_length || 0,

  AES256GCM_AuthTag_Length:
    latest?.auth_tag_length || 0,

  IntegrityDigestLength:
    latest?.digest_length || 0,

  RawImageColumns:
    rawImageColumns.length,

  PlainEmbeddingColumn:
    plainEmbeddingColumn,

  ExistingBallots:
    ballotCount,

  ForeignKeyErrors:
    foreignKeyErrors.length,
});

console.log('');
console.log(
  'Enrolled at:',
  latest?.enrolled_at || 'Not enrolled'
);

console.log(
  'Raw image/photo columns:',
  rawImageColumns.length
    ? rawImageColumns.join(', ')
    : 'None'
);

console.log('');
console.log(
  'Encrypted template contents were intentionally NOT printed.'
);

db.close();
