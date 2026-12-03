// test_admin_management.js
// Tests administrator election and candidate management.

const bcrypt = require('bcrypt');
const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';
const uniquePart = `${Date.now()}-${process.pid}`;

const adminEmail =
  `management.admin.${uniquePart}@example.com`;

const adminPassword =
  'ManagementAdmin@Test123';

const electionTitle =
  `Management Test Election ${uniquePart}`;

const constituency =
  `Management Test Constituency ${uniquePart}`;

let administratorId = null;
let electionId = null;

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

async function postJson(path, body, token) {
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

async function patchJson(path, body, token) {
  return request(path, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
}

async function runTests() {
  const passwordHash = await bcrypt.hash(
    adminPassword,
    12
  );

  const administratorResult = db.prepare(`
    INSERT INTO administrators (
      full_name,
      email,
      password_hash,
      role,
      is_active
    )
    VALUES (?, ?, ?, 'ELECTION_ADMIN', 1)
  `).run(
    'Temporary Management Administrator',
    adminEmail,
    passwordHash
  );

  administratorId = Number(
    administratorResult.lastInsertRowid
  );

  const login = await postJson(
    '/api/admin/login',
    {
      email: adminEmail,
      password: adminPassword,
    }
  );

  if (
    login.status !== 200 ||
    typeof login.body.token !== 'string'
  ) {
    throw new Error(
      `Administrator login failed with status ${login.status}.`
    );
  }

  const token = login.body.token;

  const createElection = await postJson(
    '/api/admin/elections',
    {
      title: electionTitle,
      constituency,
    },
    token
  );

  electionId = Number(
    createElection.body.election?.id
  );

  console.log('Create election:', {
    status: createElection.status,
    created: createElection.status === 201,
    electionId,
    initialStatus:
      createElection.body.election?.status,
  });

  const duplicateElection = await postJson(
    '/api/admin/elections',
    {
      title: electionTitle,
      constituency,
    },
    token
  );

  console.log('Duplicate election:', {
    status: duplicateElection.status,
    rejected:
      duplicateElection.status === 409,
  });

  const candidateA = await postJson(
    `/api/admin/elections/${electionId}/candidates`,
    {
      name: 'Management Candidate A',
      party: 'Management Party A',
    },
    token
  );

  const candidateB = await postJson(
    `/api/admin/elections/${electionId}/candidates`,
    {
      name: 'Management Candidate B',
      party: 'Management Party B',
    },
    token
  );

  console.log('Add candidates:', {
    firstStatus: candidateA.status,
    firstCreated: candidateA.status === 201,
    secondStatus: candidateB.status,
    secondCreated: candidateB.status === 201,
  });

  const duplicateCandidate = await postJson(
    `/api/admin/elections/${electionId}/candidates`,
    {
      name: 'Management Candidate A',
      party: 'Management Party A',
    },
    token
  );

  console.log('Duplicate candidate:', {
    status: duplicateCandidate.status,
    rejected:
      duplicateCandidate.status === 409,
  });

  const candidateList = await request(
    `/api/admin/elections/${electionId}/candidates`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  console.log('Candidate list:', {
    status: candidateList.status,
    candidateCount:
      candidateList.body.candidates?.length,
  });

  const electionList = await request(
    '/api/admin/elections',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    }
  );

  const listedElection =
    electionList.body.find?.(
      (election) =>
        election.id === electionId
    );

  console.log('Election list:', {
    status: electionList.status,
    found: Boolean(listedElection),
    candidateCount:
      listedElection?.candidate_count,
    ballotCount:
      listedElection?.ballot_count,
  });

  const activation = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'ACTIVE',
    },
    token
  );

  console.log('Activate election:', {
    status: activation.status,
    activated:
      activation.body.election?.status ===
      'ACTIVE',
  });

  const lateCandidate = await postJson(
    `/api/admin/elections/${electionId}/candidates`,
    {
      name: 'Late Candidate',
      party: 'Late Party',
    },
    token
  );

  console.log('Candidate after activation:', {
    status: lateCandidate.status,
    rejected: lateCandidate.status === 409,
    error: lateCandidate.body.error,
  });

  const closure = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'CLOSED',
    },
    token
  );

  console.log('Close election:', {
    status: closure.status,
    closed:
      closure.body.election?.status ===
      'CLOSED',
  });

  const results = await request(
    `/api/elections/${electionId}/results`
  );

  console.log('Published no-vote results:', {
    status: results.status,
    published: results.body.published,
    outcome: results.body.outcome,
    totalVotes: results.body.total_votes,
  });
}

function cleanup() {
  const cleanupTransaction = db.transaction(() => {
    let electionRemoved = false;
    let administratorRemoved = false;

    if (
      electionId !== null &&
      Number.isSafeInteger(electionId)
    ) {
      const result = db.prepare(`
        DELETE FROM elections
        WHERE id = ?
      `).run(electionId);

      electionRemoved =
        result.changes === 1;
    }

    if (administratorId !== null) {
      const result = db.prepare(`
        DELETE FROM administrators
        WHERE id = ?
      `).run(administratorId);

      administratorRemoved =
        result.changes === 1;
    }

    return {
      electionRemoved,
      administratorRemoved,
    };
  });

  return cleanupTransaction.immediate();
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error(
      'Administrator management test failed:',
      err.message
    );

    process.exitCode = 1;
  } finally {
    try {
      console.log('Cleanup:', cleanup());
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