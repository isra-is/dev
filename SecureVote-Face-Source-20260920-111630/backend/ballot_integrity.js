// ballot_integrity.js
// Canonical ballot hashing and full hash-chain verification.

const { createHash } = require('node:crypto');

function createCanonicalBallot(ballot) {
  return JSON.stringify({
    version: 1,
    election_id: ballot.election_id,
    candidate_id: ballot.candidate_id,
    ballot_nonce: ballot.ballot_nonce,
    previous_hash: ballot.previous_hash,
    transaction_id: ballot.transaction_id,
    created_at: ballot.created_at,
  });
}

function calculateBallotHash(ballot) {
  return createHash('sha256')
    .update(createCanonicalBallot(ballot), 'utf8')
    .digest('hex');
}

function verifyBallotChain(db) {
  const ballots = db.prepare(`
    SELECT
      id,
      election_id,
      candidate_id,
      ballot_nonce,
      previous_hash,
      ballot_hash,
      transaction_id,
      created_at
    FROM ballots
    ORDER BY id
  `).all();

  let expectedPreviousHash = null;
  let checkedBallots = 0;

  for (const ballot of ballots) {
    if (ballot.previous_hash !== expectedPreviousHash) {
      return {
        valid: false,
        ballotsChecked: checkedBallots,
        totalBallots: ballots.length,
        latestHash: expectedPreviousHash,
        failureAtBallotId: ballot.id,
        reason: 'BROKEN_CHAIN_LINK',
      };
    }

    const recalculatedHash = calculateBallotHash(ballot);

    if (recalculatedHash !== ballot.ballot_hash) {
      return {
        valid: false,
        ballotsChecked: checkedBallots,
        totalBallots: ballots.length,
        latestHash: expectedPreviousHash,
        failureAtBallotId: ballot.id,
        reason: 'BALLOT_HASH_MISMATCH',
      };
    }

    expectedPreviousHash = ballot.ballot_hash;
    checkedBallots += 1;
  }

  return {
    valid: true,
    ballotsChecked: checkedBallots,
    totalBallots: ballots.length,
    latestHash: expectedPreviousHash,
    failureAtBallotId: null,
    reason: null,
  };
}

module.exports = {
  createCanonicalBallot,
  calculateBallotHash,
  verifyBallotChain,
};