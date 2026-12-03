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
