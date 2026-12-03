'use strict';
const { sameJurisdiction } = require('./election_readiness');

const {
  createHash,
  randomBytes,
} = require('node:crypto');

const VOTE_AUTHORIZATION_TTL_MS = 2 * 60 * 1000;
const VOTE_AUTHORIZATION_BYTES = 32;
const VOTE_AUTHORIZATION_PATTERN = /^[A-Za-z0-9_-]{43}$/;

class VoteAuthorizationError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'VoteAuthorizationError';
    this.statusCode = statusCode;
  }
}

function normalizeConstituency(value) {
  return String(value || '').trim().toLowerCase();
}

function digestAuthorization(token) {
  return createHash('sha256')
    .update(token, 'utf8')
    .digest('hex');
}

function initVoteAuthorizationSchema(db) {
  if (!db || typeof db.exec !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS voter_vote_authorizations (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      token_digest  TEXT NOT NULL UNIQUE
        CHECK (length(token_digest) = 64),
      voter_id      INTEGER NOT NULL,
      election_id   INTEGER NOT NULL,
      issued_at     INTEGER NOT NULL,
      expires_at    INTEGER NOT NULL,
      used_at       INTEGER,

      CHECK (expires_at > issued_at),
      CHECK (used_at IS NULL OR used_at >= issued_at),

      FOREIGN KEY (voter_id)
        REFERENCES voters(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT,

      FOREIGN KEY (election_id)
        REFERENCES elections(id)
        ON UPDATE RESTRICT
        ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS
      idx_vote_authorizations_voter_election
      ON voter_vote_authorizations(
        voter_id,
        election_id,
        expires_at DESC
      );
  `);
}

function createVoteAuthorizationService({ db }) {
  if (!db || typeof db.prepare !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  const readVotingEligibility = db.prepare(`
    SELECT
      voter.id AS voter_id,
      voter.constituency,
      voter.state,
      registry.state AS registry_state,
      registry.constituency AS registry_constituency,
      verification.status AS verification_status,
      registry.eligibility_status AS registry_status,
      election.id AS election_id,
      election.constituency AS election_constituency,
      election.state AS election_state,
      election.status AS election_status,
      CASE
        WHEN enrollment.voter_id IS NULL THEN 0
        ELSE 1
      END AS face_enrolled
    FROM voters AS voter
    JOIN elections AS election
      ON election.id = ?
    LEFT JOIN voter_verifications AS verification
      ON verification.voter_id = voter.id
    LEFT JOIN voter_face_enrollments AS enrollment
      ON enrollment.voter_id = voter.id
    LEFT JOIN eligible_voters AS registry
      ON registry.claimed_by_voter_id = voter.id
    WHERE voter.id = ?
  `);

  const expirePrevious = db.prepare(`
    UPDATE voter_vote_authorizations
    SET used_at = ?
    WHERE voter_id = ?
      AND election_id = ?
      AND used_at IS NULL
  `);

  const insertAuthorization = db.prepare(`
    INSERT INTO voter_vote_authorizations (
      token_digest,
      voter_id,
      election_id,
      issued_at,
      expires_at
    ) VALUES (?, ?, ?, ?, ?)
  `);

  const consumeAuthorization = db.prepare(`
    UPDATE voter_vote_authorizations
    SET used_at = ?
    WHERE token_digest = ?
      AND voter_id = ?
      AND election_id = ?
      AND used_at IS NULL
      AND expires_at > ?
  `);

  const cleanupOldAuthorizations = db.prepare(`
    DELETE FROM voter_vote_authorizations
    WHERE expires_at < ?
  `);

  const issueTransaction = db.transaction(({
    voterId,
    electionId,
    now,
  }) => {
    const eligibility = readVotingEligibility.get(
      electionId,
      voterId
    );

    if (!eligibility) {
      throw new VoteAuthorizationError(
        404,
        'Voter or election not found.'
      );
    }

    if (eligibility.verification_status !== 'VERIFIED') {
      throw new VoteAuthorizationError(
        403,
        'Administrator voter verification is required before voting.'
      );
    }

    if (eligibility.registry_status !== 'ELIGIBLE') {
      throw new VoteAuthorizationError(
        403,
        'Your eligible-voter registry record is not active.'
      );
    }

    if (Number(eligibility.face_enrolled) !== 1) {
      throw new VoteAuthorizationError(
        403,
        'Face enrolment is required before voting.'
      );
    }

    if (eligibility.election_status !== 'ACTIVE') {
      throw new VoteAuthorizationError(
        409,
        'The election is not currently open for voting.'
      );
    }

    if (
      !sameJurisdiction(eligibility, { state: eligibility.election_state, constituency: eligibility.election_constituency })
    ) {
      throw new VoteAuthorizationError(
        403,
        'Your approved state and constituency must match this election.'
      );
    }

    const token = randomBytes(VOTE_AUTHORIZATION_BYTES)
      .toString('base64url');
    const expiresAt = now + VOTE_AUTHORIZATION_TTL_MS;

    // A new successful face check invalidates earlier unused permissions
    // for the same voter and election.
    expirePrevious.run(now, voterId, electionId);
    insertAuthorization.run(
      digestAuthorization(token),
      voterId,
      electionId,
      now,
      expiresAt
    );

    return {
      votingAuthorization: token,
      expiresAt,
      expiresInSeconds: Math.floor(
        VOTE_AUTHORIZATION_TTL_MS / 1000
      ),
    };
  });

  function issue({ voterId, electionId, now = Date.now() }) {
    cleanupOldAuthorizations.run(
      now - (24 * 60 * 60 * 1000)
    );

    return issueTransaction.immediate({
      voterId,
      electionId,
      now,
    });
  }

  function consume({
    voterId,
    electionId,
    votingAuthorization,
    now = Date.now(),
  }) {
    if (
      typeof votingAuthorization !== 'string' ||
      !VOTE_AUTHORIZATION_PATTERN.test(votingAuthorization)
    ) {
      throw new VoteAuthorizationError(
        403,
        'Fresh voting-time face verification is required.'
      );
    }

    const result = consumeAuthorization.run(
      now,
      digestAuthorization(votingAuthorization),
      voterId,
      electionId,
      now
    );

    if (result.changes !== 1) {
      throw new VoteAuthorizationError(
        403,
        'The voting permission is invalid, expired or already used. Complete face verification again.'
      );
    }

    return true;
  }

  return {
    consume,
    issue,
  };
}

module.exports = {
  VOTE_AUTHORIZATION_PATTERN,
  VOTE_AUTHORIZATION_TTL_MS,
  VoteAuthorizationError,
  createVoteAuthorizationService,
  initVoteAuthorizationSchema,
};
