// test_results.js
// Tests protected and published election results using temporary data.

const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';
const password = 'ResultsTest@12345';
const uniquePart = `${Date.now()}-${process.pid}`;
const constituency = `Results Test ${uniquePart}`;

let electionId = null;
const candidateIds = [];
const voterIds = [];

async function request(path, options = {}) {
  const response = await fetch(BASE_URL + path, options);
  const text = await response.text();

  let body;

  try {
    body = JSON.parse(text);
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

async function createVoter(number) {
  const email =
    `results.voter.${number}.${uniquePart}@example.com`;

  const registration = await postJson('/api/register', {
    full_name: `Results Test Voter ${number}`,
    email,
    password,
    state: 'Test State',
    constituency,
  });

  if (registration.status !== 201) {
    throw new Error(
      `Voter ${number} registration failed with status ${registration.status}.`
    );
  }

  const voterId = Number(registration.body.id);
  voterIds.push(voterId);

  const login = await postJson('/api/login', {
    email,
    password,
  });

  if (
    login.status !== 200 ||
    typeof login.body.token !== 'string'
  ) {
    throw new Error(
      `Voter ${number} login failed with status ${login.status}.`
    );
  }

  return {
    voterId,
    token: login.body.token,
  };
}

async function runTests() {
  const electionResult = db.prepare(`
    INSERT INTO elections (
      title,
      constituency,
      status
    )
    VALUES (?, ?, 'ACTIVE')
  `).run(
    'Temporary Results Test Election',
    constituency
  );

  electionId = Number(electionResult.lastInsertRowid);

  const insertCandidate = db.prepare(`
    INSERT INTO candidates (
      election_id,
      name,
      party
    )
    VALUES (?, ?, ?)
  `);

  candidateIds.push(
    Number(
      insertCandidate.run(
        electionId,
        'Results Candidate A',
        'Test Party A'
      ).lastInsertRowid
    )
  );

  candidateIds.push(
    Number(
      insertCandidate.run(
        electionId,
        'Results Candidate B',
        'Test Party B'
      ).lastInsertRowid
    )
  );

  candidateIds.push(
    Number(
      insertCandidate.run(
        electionId,
        'Results Candidate C',
        'Independent'
      ).lastInsertRowid
    )
  );

  const activeResults = await request(
    `/api/elections/${electionId}/results`
  );

  console.log('Active election results:', {
    status: activeResults.status,
    hidden: activeResults.status === 403,
    published: activeResults.body.published,
  });

  const voter1 = await createVoter(1);
  const voter2 = await createVoter(2);
  const voter3 = await createVoter(3);

  const vote1 = await postJson(
    `/api/elections/${electionId}/vote`,
    {
      candidate_id: candidateIds[0],
    },
    voter1.token
  );

  const vote2 = await postJson(
    `/api/elections/${electionId}/vote`,
    {
      candidate_id: candidateIds[1],
    },
    voter2.token
  );

  const vote3 = await postJson(
    `/api/elections/${electionId}/vote`,
    {
      candidate_id: candidateIds[1],
    },
    voter3.token
  );

  console.log('Temporary votes:', {
    firstAccepted: vote1.status === 201,
    secondAccepted: vote2.status === 201,
    thirdAccepted: vote3.status === 201,
  });

  db.prepare(`
    UPDATE elections
    SET status = 'CLOSED'
    WHERE id = ?
  `).run(electionId);

  const publishedResults = await request(
    `/api/elections/${electionId}/results`
  );

  const candidateA = publishedResults.body.results?.find(
    (candidate) =>
      candidate.candidate_id === candidateIds[0]
  );

  const candidateB = publishedResults.body.results?.find(
    (candidate) =>
      candidate.candidate_id === candidateIds[1]
  );

  const candidateC = publishedResults.body.results?.find(
    (candidate) =>
      candidate.candidate_id === candidateIds[2]
  );

  console.log('Published results:', {
    status: publishedResults.status,
    published: publishedResults.body.published,
    totalVotes:
      publishedResults.body.total_votes,
    outcome:
      publishedResults.body.outcome,
    winner:
      publishedResults.body.leaders?.[0]?.name,
  });

  console.log('Candidate totals:', {
    candidateA:
      candidateA?.vote_count,
    candidateB:
      candidateB?.vote_count,
    candidateC:
      candidateC?.vote_count,
    candidateAPercentage:
      candidateA?.vote_percentage,
    candidateBPercentage:
      candidateB?.vote_percentage,
  });

  console.log('Results integrity:', {
    valid:
      publishedResults.body.integrity?.valid === true,
    candidateAHasOneVote:
      candidateA?.vote_count === 1,
    candidateBHasTwoVotes:
      candidateB?.vote_count === 2,
    candidateCHasZeroVotes:
      candidateC?.vote_count === 0,
    correctWinner:
      publishedResults.body.leaders?.[0]?.name ===
      'Results Candidate B',
  });
}

function cleanup() {
  if (electionId === null) {
    return {
      electionRemoved: false,
      ballotsRemoved: 0,
      votersRemoved: 0,
    };
  }

  const cleanupTransaction = db.transaction(() => {
    const ballots = db.prepare(`
      SELECT id
      FROM ballots
      WHERE election_id = ?
      ORDER BY id DESC
    `).all(electionId);

    let ballotsRemoved = 0;

    for (const ballot of ballots) {
      const result = db.prepare(`
        DELETE FROM ballots
        WHERE id = ?
      `).run(ballot.id);

      ballotsRemoved += result.changes;
    }

    db.prepare(`
      DELETE FROM voter_election_participation
      WHERE election_id = ?
    `).run(electionId);

    let votersRemoved = 0;

    for (const voterId of voterIds) {
      const result = db.prepare(`
        DELETE FROM voters
        WHERE id = ?
      `).run(voterId);

      votersRemoved += result.changes;
    }

    const electionResult = db.prepare(`
      DELETE FROM elections
      WHERE id = ?
    `).run(electionId);

    return {
      electionRemoved:
        electionResult.changes === 1,
      ballotsRemoved,
      votersRemoved,
    };
  });

  return cleanupTransaction.immediate();
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error(
      'Results test failed:',
      err.message
    );

    process.exitCode = 1;
  } finally {
    try {
      const cleanupResult = cleanup();

      console.log('Cleanup:', cleanupResult);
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