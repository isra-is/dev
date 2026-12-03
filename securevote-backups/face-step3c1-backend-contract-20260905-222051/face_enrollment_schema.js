'use strict';

function initFaceEnrollmentSchema(db) {
  if (!db || typeof db.exec !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_face_enrollments (
      voter_id              INTEGER PRIMARY KEY,
      model_id              TEXT NOT NULL
        CHECK (model_id = 'SECUREVOTE_FACE_EMBEDDING_V1'),
      embedding_dimensions  INTEGER NOT NULL
        CHECK (embedding_dimensions = 128),
      encrypted_template    TEXT NOT NULL
        CHECK (length(encrypted_template) BETWEEN 64 AND 8192),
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

module.exports = {
  initFaceEnrollmentSchema,
};
