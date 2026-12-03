// test_vote.js - SecureVote voting security test
// Uses temporary voters and removes them after testing.

const { createHash } = require('node:crypto');
const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';
const ELECTION_ID = 1;
const CANDIDATE_ID = 2;
const strongPassword = 'VoteSecurity@Test123';

const uniquePart = `${Date.now()}-${process.pid}`;
const eligibleEmail =
  `eligible.vote.${uniquePart}@example.com`;
const ineligibleEmail =
  `ineligible.vote.${uniquePart}@example.com`;

const temporaryVoterIds = [];
let testBallotHash = null;

async function request(path, options = {}) {
  const response = await fetch(BASE_URL + path, options);
  const responseText = await response.text();

  let body;

  try {
    body = JSON.parse(responseText);
  } catch {
    body = {
      error: 'Server returned a non-JSON response.',
    };
  }

  return {
    status: response.status,
    body,
  };
}

async function postJson(path, body, token = null) {
  const headers = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return request(path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

async function createTemporaryVoter({
  fullName,
  email,
  constituency,
}) {
  const registration = await postJson('/api/register', {
    full_name: fullName,
    email,
    password: strongPassword,
    state: 'Karnataka',
    constituency,
  });

  if (registration.status !== 201) {
    throw new Error(
      `Temporary registration failed with status ${registration.status}.`
    );
  }

  temporaryVoterIds.push(Number(registration.body.id));

  const login = await postJson('/api/login', {
    email,
    password: strongPassword,
  });

  if (
    login.status !== 200 ||
    typeof login.body.token !== 'string'
  ) {
    throw new Error(
      `Temporary login failed with status ${login.status}.`
    );
  }

  return {
    id: Number(registration.body.id),
    token: login.body.token,
  };
}

async function runTests() {
  const ineligibleVoter = await createTemporaryVoter({
    fullName: 'Ineligible Security Test',
    email: ineligibleEmail,
    constituency: 'Bengaluru South',
  });

  const ineligibleVote = await postJson(
    `/api/elections/${ELECTION_ID}/vote`,
    {
      candidate_id: CANDIDATE_ID,
    },
    ineligibleVoter.token
  );

  console.log('Wrong constituency:', {
    status: ineligibleVote.status,
    rejected: ineligibleVote.status === 403,
    error: ineligibleVote.body.error,
  });

  const eligibleVoter = await createTemporaryVoter({
    fullName: 'Eligible Security Test',
    email: eligibleEmail,
    constituency: 'Mumbai North',
  });

  const invalidCandidateVote = await postJson(
    `/api/elections/${ELECTION_ID}/vote`,
    {
      candidate_id: 999999,
    },
    eligibleVoter.token
  );

  console.log('Invalid candidate:', {
    status: invalidCandidateVote.status,
    rejected: invalidCandidateVote.status === 400,
    error: invalidCandidateVote.body.error,
  });

  const firstVote = await postJson(
    `/api/elections/${ELECTION_ID}/vote`,
    {
      candidate_id: CANDIDATE_ID,
    },
    eligibleVoter.token
  );

  testBallotHash = firstVote.body.receipt?.ballot_hash || null;

  console.log('First vote:', {
    status: firstVote.status,
    accepted: firstVote.status === 201,
    hasTransactionId:
      typeof firstVote.body.receipt?.transaction_id ===
      'string',
    receiptHashLength:
      typeof testBallotHash === 'string'
        ? testBallotHash.length
        : 0,
    candidateExposedInReceipt:
      Object.prototype.hasOwnProperty.call(
        firstVote.body.receipt || {},
        'candidate_id'
      ),
  });

  const receiptTransactionId =
    firstVote.body.receipt?.transaction_id;

  if (typeof receiptTransactionId !== 'string') {
    throw new Error(
      'The vote response did not contain a transaction ID.'
    );
  }

  const receiptVerification = await request(
    `/api/receipts/${receiptTransactionId}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${eligibleVoter.token}`,
      },
    }
  );

  console.log('Receipt verification:', {
    status: receiptVerification.status,
    verified:
      receiptVerification.body.verified === true,
    included:
      receiptVerification.body.included === true,
    receiptHashMatches:
      receiptVerification.body.receipt?.ballot_hash ===
      testBallotHash,
    candidateNotExposed:
      !Object.prototype.hasOwnProperty.call(
        receiptVerification.body.receipt || {},
        'candidate_id'
      ),
    chainValid:
      receiptVerification.body.chain?.valid === true,
  });

  const duplicateVote = await postJson(
    `/api/elections/${ELECTION_ID}/vote`,
    {
      candidate_id: CANDIDATE_ID,
    },
    eligibleVoter.token
  );

  console.log('Duplicate vote:', {
    status: duplicateVote.status,
    rejected: duplicateVote.status === 409,
    error: duplicateVote.body.error,
  });

  const participationColumns = db
    .prepare('PRAGMA table_info(voter_election_participation)')
    .all()
    .map((column) => column.name);

  const ballotColumns = db
    .prepare('PRAGMA table_info(ballots)')
    .all()
    .map((column) => column.name);

  console.log('Ballot privacy:', {
    participationHasNoCandidate:
      !participationColumns.includes('candidate_id'),
    ballotHasNoVoter:
      !ballotColumns.includes('voter_id'),
  });

  const participation = db.prepare(`
    SELECT voter_id, election_id
    FROM voter_election_participation
    WHERE voter_id = ? AND election_id = ?
  `).get(eligibleVoter.id, ELECTION_ID);

  const ballot = db.prepare(`
    SELECT
      election_id,
      candidate_id,
      ballot_nonce,
      previous_hash,
      ballot_hash,
      transaction_id,
      created_at
    FROM ballots
    WHERE ballot_hash = ?
  `).get(testBallotHash);

  console.log('Database records:', {
    participationRecorded: Boolean(participation),
    anonymousBallotRecorded: Boolean(ballot),
  });

  if (!ballot) {
    throw new Error('The anonymous ballot was not found.');
  }

  const canonicalBallot = JSON.stringify({
    version: 1,
    election_id: ballot.election_id,
    candidate_id: ballot.candidate_id,
    ballot_nonce: ballot.ballot_nonce,
    previous_hash: ballot.previous_hash,
    transaction_id: ballot.transaction_id,
    created_at: ballot.created_at,
  });

  const recalculatedHash = createHash('sha256')
    .update(canonicalBallot, 'utf8')
    .digest('hex');

  console.log('Hash integrity:', {
    hashMatchesStoredBallot:
      recalculatedHash === ballot.ballot_hash,
  });
}

function cleanup() {
  const cleanupTransaction = db.transaction(() => {
    for (const voterId of temporaryVoterIds) {
      db.prepare(`
        DELETE FROM voter_election_participation
        WHERE voter_id = ?
      `).run(voterId);
    }

    let ballotRemoved = false;

    if (testBallotHash) {
      const nextBallot = db.prepare(`
        SELECT id
        FROM ballots
        WHERE previous_hash = ?
      `).get(testBallotHash);

      if (!nextBallot) {
        const result = db.prepare(`
          DELETE FROM ballots
          WHERE ballot_hash = ?
        `).run(testBallotHash);

        ballotRemoved = result.changes === 1;
      }
    }

    for (const voterId of temporaryVoterIds) {
      db.prepare(`
        DELETE FROM voters
        WHERE id = ?
      `).run(voterId);
    }

    return {
      ballotRemoved,
    };
  });

  const result = cleanupTransaction.immediate();

  console.log('Cleanup:', {
    temporaryVotersRemoved: true,
    temporaryParticipationRemoved: true,
    temporaryBallotRemoved: result.ballotRemoved,
  });
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error('Voting test failed:', err.message);
    process.exitCode = 1;
  } finally {
    try {
      cleanup();
    } catch (cleanupError) {
      console.error(
        'Cleanup failed:',
        cleanupError.message
      );
      process.exitCode = 1;
    }

    db.close();
  }
})();