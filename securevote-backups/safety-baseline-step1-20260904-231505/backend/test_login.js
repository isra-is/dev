// test_login.js
// Tests email-or-phone login and OTP challenge creation.
// Never prints an OTP, password hash or authentication token.

const bcrypt = require('bcrypt');
const { db } = require('./db');

const BASE_URL = 'http://localhost:4000';

const testEmail =
  'security.login@example.com';

const testPhone = '+15555550110';
const testVoterId = 'TSTLOGIN001';

const correctPassword =
  'SecureVote@Login123';

async function request(path, options = {}) {
  const response = await fetch(
    BASE_URL + path,
    options
  );

  let body;

  try {
    body = await response.json();
  } catch {
    body = {
      error:
        'Server returned a non-JSON response.',
    };
  }

  return {
    status: response.status,
    body,
  };
}

function login(identifier, password) {
  return request('/api/login', {
    method: 'POST',

    headers: {
      'Content-Type': 'application/json',
    },

    body: JSON.stringify({
      identifier,
      password,
    }),
  });
}

function cleanupTestVoter() {
  return db.prepare(`
    DELETE FROM voters
    WHERE email = ?
       OR phone_e164 = ?
       OR voter_id = ?
  `).run(
    testEmail,
    testPhone,
    testVoterId
  );
}

async function runTests() {
  cleanupTestVoter();

  const passwordHash = await bcrypt.hash(
    correctPassword,
    12
  );

  const result = db.prepare(`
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
  `).run(
    'Secure Login Test Voter',
    testEmail,
    testPhone,
    testVoterId,
    '2000-01-15',
    passwordHash,
    'Karnataka',
    'Karkala'
  );

  const voterId = Number(
    result.lastInsertRowid
  );

  try {
    // Spaces and punctuation are intentional.
    const phoneLogin = await login(
      '+1 (555) 555-0110',
      correctPassword
    );

    console.log('Phone login:', {
      status: phoneLogin.status,

      otpRequired:
        phoneLogin.body.requires_otp === true,

      hasChallenge:
        typeof phoneLogin.body.challenge_id ===
        'string',

      otpExposed:
        Object.hasOwn(
          phoneLogin.body,
          'otp'
        ),

      maskedPhone:
        phoneLogin.body.masked_phone,
    });

    // Uppercase is intentional to test email normalization.
    const emailLogin = await login(
      testEmail.toUpperCase(),
      correctPassword
    );

    console.log('Email login:', {
      status: emailLogin.status,

      otpRequired:
        emailLogin.body.requires_otp === true,

      hasChallenge:
        typeof emailLogin.body.challenge_id ===
        'string',

      otpExposed:
        Object.hasOwn(
          emailLogin.body,
          'otp'
        ),

      sameMaskedPhone:
        emailLogin.body.masked_phone ===
        phoneLogin.body.masked_phone,
    });

    const challenges = db.prepare(`
      SELECT
        challenge_id,
        otp_digest,
        used_at
      FROM voter_login_challenges
      WHERE voter_id = ?
      ORDER BY created_at ASC
    `).all(voterId);

    console.log('OTP challenge storage:', {
      challengeCount: challenges.length,

      digestsStored:
        challenges.length >= 2 &&
        challenges.every((challenge) =>
          /^[0-9a-f]{64}$/.test(
            challenge.otp_digest
          )
        ),

      olderChallengeInvalidated:
        challenges.length >= 2 &&
        challenges
          .slice(0, -1)
          .every(
            (challenge) =>
              challenge.used_at !== null
          ),
    });

    const wrongPassword = await login(
      testEmail,
      'WrongPassword@123'
    );

    const unknownAccount = await login(
      'unknown.login@example.com',
      'WrongPassword@123'
    );

    console.log(
      'Generic credential errors:',
      {
        wrongPasswordStatus:
          wrongPassword.status,

        unknownAccountStatus:
          unknownAccount.status,

        sameError:
          wrongPassword.body.error ===
          unknownAccount.body.error,

        error: wrongPassword.body.error,
      }
    );

    const invalidIdentifier = await login(
      'not-valid',
      correctPassword
    );

    console.log('Invalid identifier:', {
      status: invalidIdentifier.status,

      rejected:
        invalidIdentifier.status === 400,

      error:
        invalidIdentifier.body.error,
    });
  } finally {
    const cleanup = cleanupTestVoter();

    console.log('Cleanup:', {
      temporaryVotersRemoved:
        cleanup.changes,
    });

    db.close();
  }
}

runTests().catch((err) => {
  console.error(
    'Login test failed:',
    err.message
  );

  process.exitCode = 1;
});