// db.js - SecureVote database
// Privacy-preserving participation and anonymous ballot storage.

const Database = require('better-sqlite3');
const path = require('path');

const dbPath = path.join(__dirname, 'voting.db');
const db = new Database(dbPath);

// Improve concurrency and enforce relational integrity.
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

function migrateEmptyLegacyVotesTable() {
  const legacyTable = db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table' AND name = 'votes'
  `).get();

  if (!legacyTable) {
    return;
  }

  const result = db.prepare(`
    SELECT COUNT(*) AS count
    FROM votes
  `).get();

  if (result.count > 0) {
    throw new Error(
      'The legacy votes table contains data. Automatic migration was stopped.'
    );
  }

  db.exec('DROP TABLE votes;');

  console.log('Removed the empty legacy votes table.');
}

function migrateVoterPhoneNumber() {
  const columns = db
    .prepare('PRAGMA table_info(voters)')
    .all();

  const hasPhoneColumn = columns.some(
    (column) => column.name === 'phone_e164'
  );

  if (!hasPhoneColumn) {
    db.exec(
      'ALTER TABLE voters ADD COLUMN phone_e164 TEXT;'
    );

    console.log('Added phone_e164 to voters.');
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_voters_phone_e164
      ON voters(phone_e164)
      WHERE phone_e164 IS NOT NULL;
  `);
}

function migrateVoterDateOfBirth() {
  const columns = db
    .prepare('PRAGMA table_info(voters)')
    .all();

  const hasDateOfBirthColumn = columns.some(
    (column) => column.name === 'date_of_birth'
  );

  if (!hasDateOfBirthColumn) {
    db.exec(
      'ALTER TABLE voters ADD COLUMN date_of_birth TEXT;'
    );

    console.log('Added date_of_birth to voters.');
  }
}

function migrateOptionalVoterEmail() {
  const columns = db
    .prepare('PRAGMA table_info(voters)')
    .all();

  const emailColumn = columns.find(
    (column) => column.name === 'email'
  );

  if (!emailColumn || emailColumn.notnull === 0) {
    return;
  }

  const invalidRows = db.prepare(`
    SELECT COUNT(*) AS count
    FROM voters
    WHERE full_name IS NULL
       OR password_hash IS NULL
       OR state IS NULL
       OR constituency IS NULL
  `).get();

  if (invalidRows.count > 0) {
    throw new Error(
      'The voters table contains incomplete records. Email migration was stopped.'
    );
  }

  const temporaryTable = db.prepare(`
    SELECT name
    FROM sqlite_master
    WHERE type = 'table'
      AND name = 'voters_email_migration'
  `).get();

  if (temporaryTable) {
    throw new Error(
      'A previous email migration table exists. Migration was stopped.'
    );
  }

  const migrateEmailColumn = db.transaction(() => {
    db.exec(`
      CREATE TABLE voters_email_migration (
        id            INTEGER PRIMARY KEY AUTOINCREMENT,
        full_name     TEXT    NOT NULL,
        email         TEXT    UNIQUE,
        phone_e164    TEXT,
        voter_id      TEXT    UNIQUE,
        date_of_birth TEXT,
        state         TEXT    NOT NULL DEFAULT 'NOT_SET',
        password_hash TEXT    NOT NULL,
        constituency  TEXT    NOT NULL DEFAULT 'NOT_SET',
        created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
      );

      INSERT INTO voters_email_migration (
        id,
        full_name,
        email,
        phone_e164,
        voter_id,
        date_of_birth,
        state,
        password_hash,
        constituency,
        created_at
      )
      SELECT
        id,
        full_name,
        email,
        phone_e164,
        voter_id,
        date_of_birth,
        state,
        password_hash,
        constituency,
        created_at
      FROM voters;

      DROP TABLE voters;

      ALTER TABLE voters_email_migration
        RENAME TO voters;
    `);
  });

  db.pragma('foreign_keys = OFF');

  try {
    migrateEmailColumn();
  } finally {
    db.pragma('foreign_keys = ON');
  }

  const foreignKeyViolations = db
    .prepare('PRAGMA foreign_key_check')
    .all();

  if (foreignKeyViolations.length > 0) {
    throw new Error(
      'Foreign-key verification failed after email migration.'
    );
  }

  console.log('Made voter email optional.');
}

function migrateExistingVoterVerificationRecords() {
  const migrationName =
    'voter-verification-existing-accounts-v1';

  const migrateVerification = db.transaction(() => {
    const applied = db
      .prepare(`
        SELECT 1
        FROM schema_migrations
        WHERE name = ?
      `)
      .get(migrationName);

    if (applied) {
      return false;
    }

    db.prepare(`
      INSERT OR IGNORE INTO voter_verifications (
        voter_id,
        status,
        reviewed_by,
        reviewed_at,
        decision_reason,
        created_at
      )
      SELECT
        id,
        'VERIFIED',
        NULL,
        CURRENT_TIMESTAMP,
        'LEGACY_ACCOUNT_MIGRATION',
        created_at
      FROM voters
    `).run();

    db.prepare(`
      INSERT INTO schema_migrations (
        name
      )
      VALUES (?)
    `).run(migrationName);

    return true;
  });

  if (migrateVerification.immediate()) {
    console.log(
      'Grandfathered existing voters as verified; new registrations require review.'
    );
  }
}

function initSchema() {
  // Identity, authentication and election tables.
  db.exec(`
    CREATE TABLE IF NOT EXISTS voters (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name     TEXT    NOT NULL,
      email         TEXT    UNIQUE,
      phone_e164    TEXT,
      voter_id      TEXT    UNIQUE,
      date_of_birth TEXT,
      state         TEXT    NOT NULL DEFAULT 'NOT_SET',
      password_hash TEXT    NOT NULL,
      constituency  TEXT    NOT NULL DEFAULT 'NOT_SET',
      created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS voter_login_challenges (
      challenge_id       TEXT    PRIMARY KEY,
      voter_id           INTEGER NOT NULL,

      otp_digest         TEXT    NOT NULL
        CHECK (length(otp_digest) = 64),

      expires_at         INTEGER NOT NULL,

      attempts_remaining INTEGER NOT NULL DEFAULT 5
        CHECK (attempts_remaining BETWEEN 0 AND 5),

      used_at            INTEGER,
      created_at         INTEGER NOT NULL,

      CHECK (expires_at > created_at),

      CHECK (
        used_at IS NULL OR
        used_at >= created_at
      ),

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS
      idx_login_challenges_voter_created
      ON voter_login_challenges(voter_id, created_at);

    CREATE INDEX IF NOT EXISTS
      idx_login_challenges_expires
      ON voter_login_challenges(expires_at);

    CREATE TABLE IF NOT EXISTS administrators (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name     TEXT    NOT NULL,
      email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT    NOT NULL,
      role          TEXT    NOT NULL DEFAULT 'ELECTION_ADMIN'
        CHECK (role IN ('ELECTION_ADMIN', 'AUDITOR')),
      is_active     INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),
      created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS administrator_audit_log (
      id                    INTEGER PRIMARY KEY AUTOINCREMENT,
      administrator_id      INTEGER,
      administrator_role    TEXT,
      action                TEXT    NOT NULL
        CHECK (length(action) BETWEEN 3 AND 80),
      resource_type         TEXT    NOT NULL
        CHECK (length(resource_type) BETWEEN 3 AND 40),
      resource_id           TEXT,
      outcome               TEXT    NOT NULL
        CHECK (outcome IN ('SUCCESS', 'WARNING', 'DENIED', 'FAILED')),
      details_json          TEXT    NOT NULL DEFAULT '{}',
      request_id            TEXT    NOT NULL UNIQUE
        CHECK (length(request_id) = 36),
      previous_hash         TEXT    UNIQUE
        CHECK (
          previous_hash IS NULL OR
          length(previous_hash) = 64
        ),
      entry_hash            TEXT    NOT NULL UNIQUE
        CHECK (length(entry_hash) = 64),
      created_at            TEXT    NOT NULL,

      FOREIGN KEY (administrator_id)
        REFERENCES administrators(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (previous_hash)
        REFERENCES administrator_audit_log(entry_hash)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_admin_audit_created
      ON administrator_audit_log(created_at DESC, id DESC);

    CREATE INDEX IF NOT EXISTS
      idx_admin_audit_action
      ON administrator_audit_log(action, id DESC);

    CREATE TRIGGER IF NOT EXISTS
      prevent_admin_audit_update
      BEFORE UPDATE ON administrator_audit_log
    BEGIN
      SELECT RAISE(
        ABORT,
        'Administrator audit entries are append-only.'
      );
    END;

    CREATE TRIGGER IF NOT EXISTS
      prevent_admin_audit_delete
      BEFORE DELETE ON administrator_audit_log
    BEGIN
      SELECT RAISE(
        ABORT,
        'Administrator audit entries cannot be deleted.'
      );
    END;

    CREATE TABLE IF NOT EXISTS elections (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      title         TEXT    NOT NULL,
      constituency  TEXT    NOT NULL,
      status        TEXT    NOT NULL DEFAULT 'ACTIVE',
      created_at    TEXT    NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS candidates (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      election_id   INTEGER NOT NULL,
      name          TEXT    NOT NULL,
      party         TEXT    NOT NULL,

      FOREIGN KEY (election_id)
        REFERENCES elections(id)
        ON UPDATE RESTRICT
        ON DELETE CASCADE
    );

    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_candidates_id_election
      ON candidates(id, election_id);
  `);

  // Safely add date of birth to existing databases.
  migrateVoterDateOfBirth();

  // Safely allow registration without an email address.
  migrateOptionalVoterEmail();

  // Safely add the phone field and its unique index.
  migrateVoterPhoneNumber();

  // Remove only the verified-empty legacy table.
  migrateEmptyLegacyVotesTable();

  db.exec(`
CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,
  applied_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS voter_verifications (
  voter_id          INTEGER PRIMARY KEY,
  status            TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  reviewed_by       INTEGER,
  reviewed_at       TEXT,
  decision_reason   TEXT
    CHECK (
      decision_reason IS NULL OR
      length(decision_reason) BETWEEN 3 AND 50
    ),
  created_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CHECK (
    (
      status = 'PENDING' AND
      reviewed_by IS NULL AND
      reviewed_at IS NULL AND
      decision_reason IS NULL
    ) OR
    (
      status IN ('VERIFIED', 'REJECTED') AND
      reviewed_at IS NOT NULL AND
      decision_reason IS NOT NULL
    )
  ),

  FOREIGN KEY (voter_id)
    REFERENCES voters(id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE,

  FOREIGN KEY (reviewed_by)
    REFERENCES administrators(id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS
  idx_voter_verifications_status
  ON voter_verifications(status, voter_id DESC);

CREATE TRIGGER IF NOT EXISTS
  initialize_voter_verification
  AFTER INSERT ON voters
BEGIN
  INSERT INTO voter_verifications (
    voter_id,
    status
  )
  VALUES (NEW.id, 'PENDING');
END;
  `);

  // Preserve existing demo voters while requiring review for new accounts.
  migrateExistingVoterVerificationRecords();

  // Participation proves that a voter participated,

  // but deliberately stores no candidate choice.
  //
  // Ballots store the candidate choice and hash-chain
  // information, but deliberately store no voter identity.
  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_election_participation (
      voter_id       INTEGER NOT NULL,
      election_id    INTEGER NOT NULL,

      PRIMARY KEY (voter_id, election_id),

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (election_id)
        REFERENCES elections(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    ) WITHOUT ROWID;

    CREATE TABLE IF NOT EXISTS ballots (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      election_id      INTEGER NOT NULL,
      candidate_id     INTEGER NOT NULL,

      ballot_nonce     TEXT    NOT NULL UNIQUE
        CHECK (length(ballot_nonce) = 64),

      previous_hash    TEXT    UNIQUE
        CHECK (
          previous_hash IS NULL OR
          length(previous_hash) = 64
        ),

      ballot_hash      TEXT    NOT NULL UNIQUE
        CHECK (length(ballot_hash) = 64),

      transaction_id   TEXT    NOT NULL UNIQUE
        CHECK (length(transaction_id) = 36),

      created_at       TEXT    NOT NULL
        DEFAULT CURRENT_TIMESTAMP,

      FOREIGN KEY (election_id)
        REFERENCES elections(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (candidate_id, election_id)
        REFERENCES candidates(id, election_id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (previous_hash)
        REFERENCES ballots(ballot_hash)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_participation_election
      ON voter_election_participation(election_id);

    CREATE INDEX IF NOT EXISTS
      idx_ballots_election_candidate
      ON ballots(election_id, candidate_id);

    CREATE INDEX IF NOT EXISTS
      idx_ballots_created_at
      ON ballots(created_at);
  `);
}
function migrateVoterSessionVersion() {
  const columns = db.prepare('PRAGMA table_info(voters)').all();

  if (!columns.some((column) => column.name === 'session_version')) {
    db.exec(`
      ALTER TABLE voters
      ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0
      CHECK (session_version >= 0);
    `);
  }
}
function initPasswordResetSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_password_reset_challenges (
      challenge_id TEXT PRIMARY KEY,
      voter_id INTEGER NOT NULL,

      otp_digest TEXT NOT NULL
        CHECK (length(otp_digest) = 64),

      session_version INTEGER NOT NULL
        CHECK (session_version >= 0),

      attempts_remaining INTEGER NOT NULL DEFAULT 5
        CHECK (attempts_remaining BETWEEN 0 AND 5),

      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,

      CHECK (expires_at > created_at),
      CHECK (used_at IS NULL OR used_at >= created_at),

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_password_reset_voter
      ON voter_password_reset_challenges(voter_id, created_at);

    CREATE INDEX IF NOT EXISTS idx_password_reset_expiry
      ON voter_password_reset_challenges(expires_at);
  `);
}

function initMobileChangeSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_mobile_change_challenges (
      challenge_id TEXT PRIMARY KEY,
      voter_id INTEGER NOT NULL,

      new_phone_e164 TEXT NOT NULL,

      otp_digest TEXT NOT NULL
        CHECK (length(otp_digest) = 64),

      session_version INTEGER NOT NULL
        CHECK (session_version >= 0),

      attempts_remaining INTEGER NOT NULL DEFAULT 5
        CHECK (attempts_remaining BETWEEN 0 AND 5),

      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,

      CHECK (expires_at > created_at),
      CHECK (used_at IS NULL OR used_at >= created_at),

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS
      idx_mobile_change_voter
      ON voter_mobile_change_challenges(
        voter_id,
        created_at
      );

    CREATE INDEX IF NOT EXISTS
      idx_mobile_change_expiry
      ON voter_mobile_change_challenges(
        expires_at
      );
  `);
}
// Initialize the schema whenever the database module is loaded.
initSchema();
migrateVoterSessionVersion();
initPasswordResetSchema();
initMobileChangeSchema();
require('./election_readiness').initElectionReadiness(db);

module.exports = {
  db,
  initSchema,
};