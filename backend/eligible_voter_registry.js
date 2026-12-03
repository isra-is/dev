// eligible_voter_registry.js
// Administrator-controlled eligibility records, separate from voter accounts.

const ELIGIBILITY_STATUSES = Object.freeze([
  'ELIGIBLE',
  'SUSPENDED',
  'REVOKED',
]);

const IDENTITY_REFERENCE_STATUSES = Object.freeze([
  'NOT_UPLOADED',
  'PENDING',
  'VERIFIED',
  'REJECTED',
]);

function initEligibleVoterRegistry(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS eligible_voters (
      id                         INTEGER PRIMARY KEY AUTOINCREMENT,
      voter_id                   TEXT    NOT NULL COLLATE NOCASE UNIQUE
        CHECK (length(trim(voter_id)) BETWEEN 3 AND 30),
      full_name                  TEXT    NOT NULL
        CHECK (length(trim(full_name)) BETWEEN 2 AND 100),
      date_of_birth              TEXT    NOT NULL
        CHECK (
          length(date_of_birth) = 10 AND
          date_of_birth GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
        ),
      state                      TEXT    NOT NULL
        CHECK (length(trim(state)) BETWEEN 2 AND 100),
      constituency               TEXT    NOT NULL
        CHECK (length(trim(constituency)) BETWEEN 2 AND 100),
      eligibility_status         TEXT    NOT NULL DEFAULT 'ELIGIBLE'
        CHECK (eligibility_status IN ('ELIGIBLE', 'SUSPENDED', 'REVOKED')),
      identity_reference_status  TEXT    NOT NULL DEFAULT 'NOT_UPLOADED'
        CHECK (
          identity_reference_status IN (
            'NOT_UPLOADED',
            'PENDING',
            'VERIFIED',
            'REJECTED'
          )
        ),
      claimed_by_voter_id        INTEGER UNIQUE,
      claimed_at                 TEXT,
      created_by                 INTEGER,
      created_at                 TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at                 TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP,

      CHECK (
        (claimed_by_voter_id IS NULL AND claimed_at IS NULL) OR
        (claimed_by_voter_id IS NOT NULL AND claimed_at IS NOT NULL)
      ),

      FOREIGN KEY (claimed_by_voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (created_by)
        REFERENCES administrators(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_eligible_voters_status_constituency
      ON eligible_voters(eligibility_status, constituency, voter_id);

    CREATE INDEX IF NOT EXISTS
      idx_eligible_voters_reference_status
      ON eligible_voters(identity_reference_status, voter_id);

    CREATE TRIGGER IF NOT EXISTS
      update_eligible_voter_timestamp
      AFTER UPDATE ON eligible_voters
      FOR EACH ROW
      WHEN NEW.updated_at = OLD.updated_at
    BEGIN
      UPDATE eligible_voters
      SET updated_at = CURRENT_TIMESTAMP
      WHERE id = NEW.id;
    END;
  `);
}

module.exports = {
  ELIGIBILITY_STATUSES,
  IDENTITY_REFERENCE_STATUSES,
  initEligibleVoterRegistry,
};
