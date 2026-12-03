// test_register.js - secure registration validation test

const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';

// Fictional test identities. No real SMS should be sent.
const testEmail =
  'security.validation@example.com';

const duplicateEmail =
  'security.duplicate@example.com';

const testPhone = '+15555550100';
const optionalEmailPhone = '+15555550101';
const unusedPhone = '+15555550102';

const testVoterId = 'TST0000100';
const optionalEmailVoterId = 'TST0000101';
const unusedVoterId = 'TST0000102';

const testDateOfBirth = '2000-01-15';
const strongPassword = 'SecureVote@Test123';

async function register(body) {
  const response = await fetch(
    `${BASE_URL}/api/register`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    }
  );

  return {
    status: response.status,
    body: await response.json(),
  };
}

function cleanupTestVoters() {
  return db.prepare(`
    DELETE FROM voters
    WHERE email IN (?, ?)
       OR phone_e164 IN (?, ?, ?)
       OR voter_id IN (?, ?, ?)
  `).run(
    testEmail,
    duplicateEmail,
    testPhone,
    optionalEmailPhone,
    unusedPhone,
    testVoterId,
    optionalEmailVoterId,
    unusedVoterId
  );
}

async function runTests() {
  cleanupTestVoters();

  try {
    const invalidRegistration =
      await register({
        full_name: 'A',
        email: 'not-an-email',
        phone_e164: '12345',
        voter_id: '!',
        date_of_birth: 'not-a-date',
        password: 'weak',
        state: '',
        constituency: '',
      });

    console.log('Invalid registration:', {
      status: invalidRegistration.status,

      rejected:
        invalidRegistration.status === 400,

      error: invalidRegistration.body.error,

      issueCount:
        invalidRegistration.body.details?.length ||
        0,
    });

    const validRegistration =
      await register({
        full_name: 'Security Test Voter',
        email: testEmail,
        phone_e164: testPhone,

        // Lowercase is intentional to test normalization.
        voter_id: testVoterId.toLowerCase(),

        date_of_birth: testDateOfBirth,
        password: strongPassword,
        state: 'Karnataka',
        constituency: 'Karkala',
      });

    console.log('Valid registration:', {
      status: validRegistration.status,

      created:
        validRegistration.status === 201,

      email: validRegistration.body.email,

      phoneStored:
        validRegistration.body.phone_e164 ===
        testPhone,

      sensitiveIdentityReturned:
        Object.hasOwn(
          validRegistration.body,
          'voter_id'
        ) ||
        Object.hasOwn(
          validRegistration.body,
          'date_of_birth'
        ),
    });

    const storedVoter = db.prepare(`
      SELECT
        email,
        phone_e164,
        voter_id,
        date_of_birth,
        password_hash
      FROM voters
      WHERE phone_e164 = ?
    `).get(testPhone);

    console.log('Secure storage:', {
      plaintextPasswordStored:
        storedVoter?.password_hash ===
        strongPassword,

      bcryptCost12:
        typeof storedVoter?.password_hash ===
          'string' &&
        /^\$2[aby]\$12\$/.test(
          storedVoter.password_hash
        ),

      normalizedPhoneStored:
        storedVoter?.phone_e164 === testPhone,

      voterIdUppercase:
        storedVoter?.voter_id === testVoterId,

      dateOfBirthStored:
        storedVoter?.date_of_birth ===
        testDateOfBirth,
    });

    const optionalEmailRegistration =
      await register({
        full_name: 'Phone Only Test Voter',
        email: '',
        phone_e164: optionalEmailPhone,
        voter_id: optionalEmailVoterId,
        date_of_birth: '1999-06-20',
        password: strongPassword,
        state: 'Karnataka',
        constituency: 'Karkala',
      });

    const optionalEmailStored = db.prepare(`
      SELECT email
      FROM voters
      WHERE phone_e164 = ?
    `).get(optionalEmailPhone);

    console.log('Optional email:', {
      status: optionalEmailRegistration.status,

      created:
        optionalEmailRegistration.status === 201,

      responseEmailIsNull:
        optionalEmailRegistration.body.email ===
        null,

      databaseEmailIsNull:
        optionalEmailStored?.email === null,
    });

    const duplicateEmailResult =
      await register({
        full_name: 'Duplicate Email Test',
        email: testEmail,
        phone_e164: unusedPhone,
        voter_id: unusedVoterId,
        date_of_birth: testDateOfBirth,
        password: strongPassword,
        state: 'Karnataka',
        constituency: 'Karkala',
      });

    console.log('Duplicate email:', {
      status: duplicateEmailResult.status,

      rejected:
        duplicateEmailResult.status === 409,

      error: duplicateEmailResult.body.error,
    });

    const duplicatePhoneResult =
      await register({
        full_name: 'Duplicate Phone Test',
        email: duplicateEmail,
        phone_e164: testPhone,
        voter_id: unusedVoterId,
        date_of_birth: testDateOfBirth,
        password: strongPassword,
        state: 'Karnataka',
        constituency: 'Karkala',
      });

    console.log('Duplicate phone:', {
      status: duplicatePhoneResult.status,

      rejected:
        duplicatePhoneResult.status === 409,

      error: duplicatePhoneResult.body.error,
    });

    const duplicateVoterIdResult =
      await register({
        full_name: 'Duplicate Voter ID Test',
        email: duplicateEmail,
        phone_e164: unusedPhone,

        voter_id:
          testVoterId.toLowerCase(),

        date_of_birth: testDateOfBirth,
        password: strongPassword,
        state: 'Karnataka',
        constituency: 'Karkala',
      });

    console.log('Duplicate Voter ID:', {
      status: duplicateVoterIdResult.status,

      rejected:
        duplicateVoterIdResult.status === 409,

      error:
        duplicateVoterIdResult.body.error,
    });
  } finally {
    const cleanup = cleanupTestVoters();

    console.log('Cleanup:', {
      temporaryVotersRemoved:
        cleanup.changes,
    });

    db.close();
  }
}

runTests().catch((err) => {
  console.error(
    'Registration test failed:',
    err.message
  );

  process.exitCode = 1;
});