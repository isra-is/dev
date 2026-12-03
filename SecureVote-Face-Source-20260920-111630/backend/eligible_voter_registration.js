// eligible_voter_registration.js
// Atomically verifies official eligibility, creates an account and claims the identity.

function normalizeIdentityText(value) {
  return String(value)
    .normalize('NFKC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLocaleLowerCase('en');
}

function identityMatches(record, request) {
  return (
    normalizeIdentityText(record.full_name) ===
      normalizeIdentityText(request.full_name) &&
    record.date_of_birth === request.date_of_birth &&
    normalizeIdentityText(record.state) ===
      normalizeIdentityText(request.state) &&
    normalizeIdentityText(record.constituency) ===
      normalizeIdentityText(request.constituency)
  );
}

function createEligibleVoterRegistrationTransaction(db) {
  const findEligibleVoter = db.prepare(`
    SELECT
      id,
      voter_id,
      full_name,
      date_of_birth,
      state,
      constituency,
      eligibility_status,
      claimed_by_voter_id
    FROM eligible_voters
    WHERE voter_id = ? COLLATE NOCASE
  `);

  const insertVoter = db.prepare(`
    INSERT INTO voters (
      full_name,
      email,
      phone_e164,
      voter_id,
      date_of_birth,
      password_hash,
      state,
      constituency
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const claimEligibleVoter = db.prepare(`
    UPDATE eligible_voters
    SET
      claimed_by_voter_id = ?,
      claimed_at = CURRENT_TIMESTAMP
    WHERE id = ?
      AND eligibility_status = 'ELIGIBLE'
      AND claimed_by_voter_id IS NULL
  `);

  const register = db.transaction((request) => {
    const eligibleVoter = findEligibleVoter.get(request.voter_id);

    if (
      !eligibleVoter ||
      eligibleVoter.eligibility_status !== 'ELIGIBLE'
    ) {
      return { registered: false, reason: 'NOT_ELIGIBLE' };
    }

    if (eligibleVoter.claimed_by_voter_id !== null) {
      return { registered: false, reason: 'ALREADY_CLAIMED' };
    }

    if (!identityMatches(eligibleVoter, request)) {
      return { registered: false, reason: 'IDENTITY_MISMATCH' };
    }

    const result = insertVoter.run(
      request.full_name,
      request.email || null,
      request.phone_e164,
      request.voter_id,
      request.date_of_birth,
      request.password_hash,
      request.state,
      request.constituency
    );

    const voterId = Number(result.lastInsertRowid);
    const claim = claimEligibleVoter.run(voterId, eligibleVoter.id);

    if (claim.changes !== 1) {
      throw new Error('Eligible voter identity could not be claimed.');
    }

    return { registered: true, voterId };
  });

  return (request) => register.immediate(request);
}

module.exports = {
  normalizeIdentityText,
  identityMatches,
  createEligibleVoterRegistrationTransaction,
};
