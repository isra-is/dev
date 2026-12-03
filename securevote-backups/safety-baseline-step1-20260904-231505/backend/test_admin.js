// test_admin.js
// Tests separate administrator authentication and election controls.

const bcrypt = require('bcrypt');
const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';
const uniquePart = `${Date.now()}-${process.pid}`;

const adminEmail =
  `election.admin.${uniquePart}@example.com`;

const auditorEmail =
  `auditor.${uniquePart}@example.com`;

const voterEmail =
  `admin.test.voter.${uniquePart}@example.com`;

const adminPassword = 'ElectionAdmin@Test123';
const auditorPassword = 'SecurityAuditor@Test123';
const voterPassword = 'TemporaryVoter@Test123';

const administratorIds = [];
const voterIds = [];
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

async function createAdministrator({
  fullName,
  email,
  password,
  role,
}) {
  const passwordHash = await bcrypt.hash(password, 12);

  const result = db.prepare(`
    INSERT INTO administrators (
      full_name,
      email,
      password_hash,
      role,
      is_active
    )
    VALUES (?, ?, ?, ?, 1)
  `).run(
    fullName,
    email,
    passwordHash,
    role
  );

  const administratorId =
    Number(result.lastInsertRowid);

  administratorIds.push(administratorId);

  return administratorId;
}

async function loginAdministrator(email, password) {
  return postJson('/api/admin/login', {
    email,
    password,
  });
}

async function createTemporaryVoter() {
  const registration = await postJson('/api/register', {
    full_name: 'Administrator Token Isolation Voter',
    email: voterEmail,
    password: voterPassword,
    state: 'Test State',
    constituency: 'Admin Test Constituency',
  });

  if (registration.status !== 201) {
    throw new Error(
      `Temporary voter registration failed with status ${registration.status}.`
    );
  }

  voterIds.push(Number(registration.body.id));

  const login = await postJson('/api/login', {
    email: voterEmail,
    password: voterPassword,
  });

  if (
    login.status !== 200 ||
    typeof login.body.token !== 'string'
  ) {
    throw new Error(
      `Temporary voter login failed with status ${login.status}.`
    );
  }

  return login.body.token;
}

async function runTests() {
  await createAdministrator({
    fullName: 'Temporary Election Administrator',
    email: adminEmail,
    password: adminPassword,
    role: 'ELECTION_ADMIN',
  });

  await createAdministrator({
    fullName: 'Temporary Security Auditor',
    email: auditorEmail,
    password: auditorPassword,
    role: 'AUDITOR',
  });

  const electionResult = db.prepare(`
    INSERT INTO elections (
      title,
      constituency,
      status
    )
    VALUES (?, ?, 'UPCOMING')
  `).run(
    'Temporary Administrator Test Election',
    'Admin Test Constituency'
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

  insertCandidate.run(
    electionId,
    'Administrator Test Candidate A',
    'Test Party A'
  );

  insertCandidate.run(
    electionId,
    'Administrator Test Candidate B',
    'Test Party B'
  );

  const wrongPassword = await loginAdministrator(
    adminEmail,
    'WRONG-PASSWORD'
  );

  console.log('Wrong administrator password:', {
    status: wrongPassword.status,
    rejected: wrongPassword.status === 401,
    error: wrongPassword.body.error,
  });

  const adminLogin = await loginAdministrator(
    adminEmail,
    adminPassword
  );

  const auditorLogin = await loginAdministrator(
    auditorEmail,
    auditorPassword
  );

  console.log('Administrator logins:', {
    adminStatus: adminLogin.status,
    adminHasJwt:
      typeof adminLogin.body.token === 'string',
    adminRole:
      adminLogin.body.administrator?.role,
    auditorStatus: auditorLogin.status,
    auditorRole:
      auditorLogin.body.administrator?.role,
  });

  const adminToken = adminLogin.body.token;
  const auditorToken = auditorLogin.body.token;
  const voterToken = await createTemporaryVoter();

  const voterTokenOnAdminRoute = await request(
    '/api/admin/me',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${voterToken}`,
      },
    }
  );

  const adminTokenOnVoterRoute = await request(
    '/api/me',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    }
  );

  console.log('Token isolation:', {
    voterTokenRejectedByAdmin:
      voterTokenOnAdminRoute.status === 401,
    adminTokenRejectedByVoter:
      adminTokenOnVoterRoute.status === 401,
  });

  const adminProfile = await request(
    '/api/admin/me',
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${adminToken}`,
      },
    }
  );

  console.log('Administrator profile:', {
    status: adminProfile.status,
    role: adminProfile.body.role,
  });

  const auditorActivation = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'ACTIVE',
    },
    auditorToken
  );

  console.log('Auditor permission:', {
    status: auditorActivation.status,
    blocked: auditorActivation.status === 403,
    error: auditorActivation.body.error,
  });

  const activation = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'ACTIVE',
    },
    adminToken
  );

  console.log('Election activation:', {
    status: activation.status,
    activated:
      activation.body.election?.status === 'ACTIVE',
  });

  const repeatedActivation = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'ACTIVE',
    },
    adminToken
  );

  console.log('Repeated activation:', {
    status: repeatedActivation.status,
    rejected: repeatedActivation.status === 409,
  });

  const closure = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'CLOSED',
    },
    adminToken
  );

  console.log('Election closure:', {
    status: closure.status,
    closed:
      closure.body.election?.status === 'CLOSED',
  });

  const reopenAttempt = await patchJson(
    `/api/admin/elections/${electionId}/status`,
    {
      status: 'ACTIVE',
    },
    adminToken
  );

  console.log('Reopen closed election:', {
    status: reopenAttempt.status,
    rejected: reopenAttempt.status === 409,
    error: reopenAttempt.body.error,
  });

  const results = await request(
    `/api/elections/${electionId}/results`
  );

  console.log('Closed election results:', {
    status: results.status,
    published: results.body.published,
    outcome: results.body.outcome,
    totalVotes: results.body.total_votes,
  });
}

function cleanup() {
  const cleanupTransaction = db.transaction(() => {
    if (electionId !== null) {
      db.prepare(`
        DELETE FROM voter_election_participation
        WHERE election_id = ?
      `).run(electionId);

      db.prepare(`
        DELETE FROM elections
        WHERE id = ?
      `).run(electionId);
    }

    let votersRemoved = 0;

    for (const voterId of voterIds) {
      votersRemoved += db.prepare(`
        DELETE FROM voters
        WHERE id = ?
      `).run(voterId).changes;
    }

    let administratorsRemoved = 0;

    for (const administratorId of administratorIds) {
      administratorsRemoved += db.prepare(`
        DELETE FROM administrators
        WHERE id = ?
      `).run(administratorId).changes;
    }

    return {
      electionRemoved: electionId !== null,
      votersRemoved,
      administratorsRemoved,
    };
  });

  return cleanupTransaction.immediate();
}

(async () => {
  try {
    await runTests();
  } catch (err) {
    console.error(
      'Administrator test failed:',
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