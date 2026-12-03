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