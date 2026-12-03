// server.js - SecureVote backend
// Secure authentication, private ballots and tamper-evident voting.

require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const bcrypt = require('bcrypt');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const {
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} = require('node:crypto');

const { db } = require('./db');
const { sameJurisdiction, candidateProfile } = require('./election_readiness');
const {
  createEligibleVoterRegistrationTransaction,
} = require('./eligible_voter_registration');
const {
  initEligibleVoterRegistry,
} = require('./eligible_voter_registry');
const {
  initIdentityReferenceSchema,
} = require('./identity_reference_schema');
const {
  createIdentityReferenceService,
} = require('./identity_reference_service');
const {
  createIdentityReferenceMatcher,
} = require('./identity_reference_match_service');
const {
  createAccessToken,
  authenticateVoter,
} = require('./auth');
const {
  calculateBallotHash,
  verifyBallotChain,
} = require('./ballot_integrity');

const { createAdminRouter } = require('./admin_routes');
const {
  initBlockchainSchema,
} = require('./blockchain_schema');
const {
  createBlockchainService,
} = require('./blockchain_service');
const {
  createBlockchainRouter,
} = require('./blockchain_routes');

const {
  initFaceEnrollmentSchema,
} = require('./face_enrollment_schema');
const {
  createFaceEnrollmentService,
} = require('./face_enrollment_service');
const {
  createFaceEnrollmentRouter,
} = require('./face_enrollment_routes');
const {
  VOTE_AUTHORIZATION_PATTERN,
  VoteAuthorizationError,
  createVoteAuthorizationService,
  initVoteAuthorizationSchema,
} = require('./vote_authorization_service');

const app = express();
app.set('trust proxy', 'loopback');
initEligibleVoterRegistry(db);
initIdentityReferenceSchema(db);

const identityReferenceService =
  createIdentityReferenceService({ db });

const identityReferenceMatcher =
  createIdentityReferenceMatcher({ db });

const registerEligibleVoter =
  createEligibleVoterRegistrationTransaction(db);

initFaceEnrollmentSchema(db);

const faceEnrollmentService = createFaceEnrollmentService({
  db,
  identityReferenceMatcher,
});

initVoteAuthorizationSchema(db);

const voteAuthorizationService =
  createVoteAuthorizationService({ db });

initBlockchainSchema(db);

const blockchainService = createBlockchainService({
  db,
});

const PORT = Number(process.env.PORT) || 4000;

const OTP_TTL_MS = 5 * 60 * 1000;
const OTP_MAX_ATTEMPTS = 5;
const OTP_RETENTION_MS = 24 * 60 * 60 * 1000;

const OTP_HMAC_SECRET = process.env.OTP_HMAC_SECRET;
const OTP_DELIVERY_MODE =
  process.env.OTP_DELIVERY_MODE || 'console';

if (
  typeof OTP_HMAC_SECRET !== 'string' ||
  Buffer.byteLength(OTP_HMAC_SECRET, 'utf8') < 32
) {
  throw new Error(
    'OTP_HMAC_SECRET must contain at least 32 characters.'
  );
}

if (OTP_DELIVERY_MODE !== 'console') {
  throw new Error(
    'Unsupported OTP_DELIVERY_MODE. SMS delivery is not configured yet.'
  );
}

if (
  process.env.NODE_ENV === 'production' &&
  OTP_DELIVERY_MODE === 'console'
) {
  throw new Error(
    'Console OTP delivery must not be used in production.'
  );
}

const allowedOrigins = [
  'https://personality-cheese-textbooks-website.trycloudflare.com',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
  'http://192.168.1.36:8081',
  'https://resistant-drives-treat-cartoons.trycloudflare.com',
];

// Uses the same bcrypt cost as real voter passwords to reduce
// account-discovery timing differences.
const dummyPasswordHash = bcrypt.hashSync(
  'SecureVote dummy password for timing protection only.',
  12
);

class VotingError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'VotingError';
    this.statusCode = statusCode;
  }
}

// Remove the Express technology header.
app.disable('x-powered-by');

// Add secure HTTP headers.
// HSTS remains disabled while running locally without HTTPS.
app.use(
  helmet({
    strictTransportSecurity: false,
  })
);

// Only allow requests from the local frontend.
app.use(
  cors({
    origin: allowedOrigins,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  })
);

// Reject unusually large JSON bodies.
app.use(
  express.json({
    // 64 KB keeps the API bounded while allowing the
    // 1024-value Human FaceRes enrolment payload.
    limit: '64kb',
    strict: true,
  })
);

// General API rate limiter.
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests. Please try again later.',
  },
});

// Stricter protection for repeated login attempts.
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  // Successful password checks also count because they send an OTP.
  skipSuccessfulRequests: false,
  message: {
    error:
      'Too many login attempts. Please try again later.',
  },
});

// Protect OTP verification from repeated guessing.
const otpVerifyLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    error:
      'Too many unsuccessful verification attempts. Please try again later.',
  },
});

// Limit expensive full-chain integrity audits.
const integrityAuditLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many integrity checks. Please try again later.',
  },
});

app.use('/api', apiLimiter);

// Registration validation.
const registerSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(
        2,
        'Full name must contain at least 2 characters.'
      )
      .max(100, 'Full name is too long.'),

    email: z.preprocess(
      (value) => {
        if (
          typeof value === 'string' &&
          value.trim() === ''
        ) {
          return undefined;
        }

        return value;
      },
      z
        .string()
        .trim()
        .email('Enter a valid email address.')
        .max(254, 'Email address is too long.')
        .transform((value) =>
          value.toLowerCase()
        )
        .optional()
    ),

    phone_e164: z
      .string()
      .trim()
      .max(16, 'Mobile number is too long.')
      .regex(
        /^\+[1-9]\d{7,14}$/,
        'Enter the mobile number with country code, for example +919876543210.'
      ),

    voter_id: z
      .string()
      .trim()
      .length(
        10,
        'Voter ID must contain exactly 10 characters.'
      )
      .transform((value) =>
        value.toUpperCase()
      )
      .refine(
        (value) =>
          /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(
            value
          ),
        'Use the Voter ID format 4DM23IC024.'
      ),
    date_of_birth: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Date of birth must use YYYY-MM-DD format.'
      )
      .refine((value) => {
        const date = new Date(
          `${value}T00:00:00.000Z`
        );

        return (
          !Number.isNaN(date.getTime()) &&
          date.toISOString().slice(0, 10) ===
            value
        );
      }, 'Enter a valid date of birth.')
      .refine((value) => {
        const today = new Date();

        const birthDate = new Date(
          `${value}T00:00:00.000Z`
        );

        let age =
          today.getUTCFullYear() -
          birthDate.getUTCFullYear();

        const monthDifference =
          today.getUTCMonth() -
          birthDate.getUTCMonth();

        if (
          monthDifference < 0 ||
          (
            monthDifference === 0 &&
            today.getUTCDate() <
              birthDate.getUTCDate()
          )
        ) {
          age -= 1;
        }

        return age >= 18 && age <= 120;
      }, 'Voter must be between 18 and 120 years old.'),

    password: z
      .string()
      .min(
        12,
        'Password must contain at least 12 characters.'
      )
      .max(128, 'Password is too long.')
      .regex(
        /[a-z]/,
        'Password must contain a lowercase letter.'
      )
      .regex(
        /[A-Z]/,
        'Password must contain an uppercase letter.'
      )
      .regex(
        /[0-9]/,
        'Password must contain a number.'
      )
      .regex(
        /[^A-Za-z0-9]/,
        'Password must contain a special character.'
      ),

    state: z
      .string()
      .trim()
      .min(2, 'State is required.')
      .max(100, 'State name is too long.'),

    constituency: z
      .string()
      .trim()
      .min(2, 'Constituency is required.')
      .max(
        100,
        'Constituency name is too long.'
      ),
  })
  .strict();

// Login validation.
const loginSchema = z
  .object({
    identifier: z
      .string()
      .trim()
      .min(
        3,
        'Enter your email or mobile number.'
      )
      .max(
        254,
        'Email or mobile number is too long.'
      )
      .transform((value) => {
        if (value.includes('@')) {
          return value.toLowerCase();
        }

        return value.replace(
          /[\s()-]/g,
          ''
        );
      })
      .refine((value) => {
        if (value.includes('@')) {
          return z
            .string()
            .email()
            .safeParse(value).success;
        }

        return /^\+[1-9]\d{7,14}$/.test(
          value
        );
      }, 'Enter a valid email address or mobile number with country code.'),

    password: z
      .string()
      .min(1, 'Password is required.')
      .max(128, 'Password is too long.'),
  })
  .strict();

// OTP verification validation.
const verifyOtpSchema = z
  .object({
    challenge_id: z
      .string()
      .uuid('Invalid login challenge.'),

    otp: z
      .string()
      .trim()
      .regex(/^\d{6}$/, 'Enter the 6-digit verification code.'),
  })
  .strict();

// Vote request validation.
const voteSchema = z
  .object({
    candidate_id: z
      .number()
      .int('Candidate ID must be an integer.')
      .positive('Candidate ID must be positive.')
      .max(
        Number.MAX_SAFE_INTEGER,
        'Candidate ID is too large.'
      ),

    voting_authorization: z
      .string()
      .regex(
        VOTE_AUTHORIZATION_PATTERN,
        'Fresh voting-time face verification is required.'
      ),
  })
  .strict();

function sendValidationError(res, validationError) {
  return res.status(400).json({
    error: 'Invalid request data.',
    details: validationError.issues.map((issue) => ({
      field: issue.path.join('.') || 'request',
      message: issue.message,
    })),
  });
}

function parsePositiveId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value)
  ) {
    return null;
  }

  const parsedValue = Number(value);

  if (!Number.isSafeInteger(parsedValue)) {
    return null;
  }

  return parsedValue;
}

function normalizeConstituency(value) {
  return String(value).trim().toLowerCase();
}
function isValidTransactionId(value) {
  return (
    typeof value === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value
    )
  );
}

function maskPhoneNumber(value) {
  const phoneNumber = String(value);
  const visibleDigits = phoneNumber.slice(-4);
  const hiddenLength = Math.max(0, phoneNumber.length - 5);

  return `+${'*'.repeat(hiddenLength)}${visibleDigits}`;
}

function createOtpDigest(challengeId, otp) {
  return createHmac('sha256', OTP_HMAC_SECRET)
    .update(`${challengeId}:${otp}`, 'utf8')
    .digest('hex');
}

function otpDigestsMatch(storedDigest, suppliedDigest) {
  const storedBuffer = Buffer.from(storedDigest, 'hex');
  const suppliedBuffer = Buffer.from(suppliedDigest, 'hex');

  return (
    storedBuffer.length === 32 &&
    suppliedBuffer.length === 32 &&
    timingSafeEqual(storedBuffer, suppliedBuffer)
  );
}

function deliverLoginOtp({
  phoneNumber,
  challengeId,
  otp,
  expiresAt,
}) {
  // Local development only. Production startup rejects console delivery.
  console.log(
    `[LOCAL DEVELOPMENT OTP] ${maskPhoneNumber(phoneNumber)} ` +
      `challenge ${challengeId}: ${otp} ` +
      `(expires ${new Date(expiresAt).toISOString()})`
  );
}

function cleanupOldLoginChallenges(now) {
  db.prepare(`
    DELETE FROM voter_login_challenges
    WHERE expires_at < ?
  `).run(now - OTP_RETENTION_MS);
}

const createLoginChallengeTransaction = db.transaction(
  ({
    challengeId,
    voterId,
    otpDigest,
    now,
    expiresAt,
  }) => {
    // A voter may have only one usable login challenge at a time.
    db.prepare(`
      UPDATE voter_login_challenges
      SET
        attempts_remaining = 0,
        used_at = ?
      WHERE voter_id = ?
        AND used_at IS NULL
    `).run(now, voterId);

    db.prepare(`
      INSERT INTO voter_login_challenges (
        challenge_id,
        voter_id,
        otp_digest,
        expires_at,
        attempts_remaining,
        used_at,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, NULL, ?)
    `).run(
      challengeId,
      voterId,
      otpDigest,
      expiresAt,
      OTP_MAX_ATTEMPTS,
      now
    );
  }
);

const verifyLoginOtpTransaction = db.transaction(
  ({ challengeId, otp, now }) => {
    const challenge = db.prepare(`
      SELECT
        challenge.challenge_id,
        challenge.voter_id,
        challenge.otp_digest,
        challenge.expires_at,
        challenge.attempts_remaining,
        challenge.used_at,
        voter.email,
        voter.phone_e164
      FROM voter_login_challenges AS challenge
      INNER JOIN voters AS voter
        ON voter.id = challenge.voter_id
      WHERE challenge.challenge_id = ?
    `).get(challengeId);

    const suppliedDigest = createOtpDigest(challengeId, otp);
    const storedDigest = challenge
      ? challenge.otp_digest
      : '0'.repeat(64);

    const otpCorrect = otpDigestsMatch(
      storedDigest,
      suppliedDigest
    );

    if (!challenge) {
      return { authenticated: false };
    }

    if (
      challenge.used_at !== null ||
      challenge.attempts_remaining <= 0
    ) {
      return { authenticated: false };
    }

    if (challenge.expires_at <= now) {
      db.prepare(`
        UPDATE voter_login_challenges
        SET
          attempts_remaining = 0,
          used_at = ?
        WHERE challenge_id = ?
          AND used_at IS NULL
      `).run(now, challengeId);

      return { authenticated: false };
    }

    if (!otpCorrect) {
      const attemptsRemaining = Math.max(
        0,
        challenge.attempts_remaining - 1
      );

      db.prepare(`
        UPDATE voter_login_challenges
        SET
          attempts_remaining = ?,
          used_at = CASE
            WHEN ? = 0 THEN ?
            ELSE used_at
          END
        WHERE challenge_id = ?
          AND used_at IS NULL
      `).run(
        attemptsRemaining,
        attemptsRemaining,
        now,
        challengeId
      );

      return { authenticated: false };
    }

    const consumption = db.prepare(`
      UPDATE voter_login_challenges
      SET used_at = ?
      WHERE challenge_id = ?
        AND used_at IS NULL
        AND attempts_remaining > 0
        AND expires_at > ?
    `).run(now, challengeId, now);

    if (consumption.changes !== 1) {
      return { authenticated: false };
    }

    return {
      authenticated: true,
      voter: {
        id: challenge.voter_id,
        email: challenge.email,
        phone_e164: challenge.phone_e164,
      },
    };
  }
);

// Runs the entire vote operation as one atomic transaction.
// BEGIN IMMEDIATE prevents simultaneous duplicate-vote races.
const castVoteTransaction = db.transaction(
  ({
    voterId,
    electionId,
    candidateId,
    votingAuthorization,
  }) => {
    const voter = db
      .prepare(`
        SELECT
          voter.id,
          voter.state,
          voter.constituency,
          registry.state AS registry_state,
          registry.constituency AS registry_constituency,
          verification.status AS verification_status,
          registry.eligibility_status AS registry_status
        FROM voters AS voter
        LEFT JOIN voter_verifications AS verification
          ON verification.voter_id = voter.id
        LEFT JOIN eligible_voters AS registry
          ON registry.claimed_by_voter_id = voter.id
        WHERE voter.id = ?
      `)
      .get(voterId);

    if (!voter) {
      throw new VotingError(404, 'Voter not found.');
    }

    if (voter.verification_status !== 'VERIFIED') {
      throw new VotingError(
        403,
        'Your voter registration must be verified before voting.'
      );
    }

    if (voter.registry_status !== 'ELIGIBLE') {
      throw new VotingError(
        403,
        'Your eligible-voter registry record is not active.'
      );
    }

    const election = db
      .prepare(`
        SELECT id, title, state, constituency, status
        FROM elections
        WHERE id = ?
      `)
      .get(electionId);

    if (!election || election.status !== 'ACTIVE') {
      throw new VotingError(
        404,
        'Active election not found.'
      );
    }

    if (
      !sameJurisdiction(voter, election)
    ) {
      throw new VotingError(
        403,
        'Your approved state and constituency must match this election. Ask the administrator to check the election state and your registry record.'
      );
    }

    const candidate = db
      .prepare(`
        SELECT id
        FROM candidates
        WHERE id = ? AND election_id = ?
      `)
      .get(candidateId, electionId);

    if (!candidate) {
      throw new VotingError(
        400,
        'The selected candidate does not belong to this election.'
      );
    }

    const existingParticipation = db
      .prepare(`
        SELECT 1
        FROM voter_election_participation
        WHERE voter_id = ? AND election_id = ?
      `)
      .get(voterId, electionId);

    if (existingParticipation) {
      throw new VotingError(
        409,
        'You have already voted in this election.'
      );
    }

    // Refuse to append a new ballot to a damaged chain.
    const currentIntegrity = verifyBallotChain(db);

    if (!currentIntegrity.valid) {
      throw new VotingError(
        503,
        'Ballot integrity verification failed. Voting is temporarily unavailable.'
      );
    }

    const previousBallot = db
      .prepare(`
        SELECT ballot_hash
        FROM ballots
        ORDER BY id DESC
        LIMIT 1
      `)
      .get();

    const previousHash = previousBallot
      ? previousBallot.ballot_hash
      : null;

    const ballotNonce = randomBytes(32).toString('hex');
    const transactionId = randomUUID();
    const createdAt = new Date().toISOString();

    const ballotHash = calculateBallotHash({
      version: 1,
      election_id: electionId,
      candidate_id: candidateId,
      ballot_nonce: ballotNonce,
      previous_hash: previousHash,
      transaction_id: transactionId,
      created_at: createdAt,
    });

    // The permission is tied to this voter and election, expires quickly,
    // and is consumed inside the same transaction as the anonymous vote.
    voteAuthorizationService.consume({
      voterId,
      electionId,
      votingAuthorization,
    });

    // Records that the voter participated, but not their choice.
    db.prepare(`
      INSERT INTO voter_election_participation (
        voter_id,
        election_id
      )
      VALUES (?, ?)
    `).run(voterId, electionId);

    // Records the anonymous choice, but not the voter identity.
    const ballotResult = db
      .prepare(`
        INSERT INTO ballots (
          election_id,
          candidate_id,
          ballot_nonce,
          previous_hash,
          ballot_hash,
          transaction_id,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        electionId,
        candidateId,
        ballotNonce,
        previousHash,
        ballotHash,
        transactionId,
        createdAt
      );

    return {
      ballotId: Number(ballotResult.lastInsertRowid),
      transactionId,
      ballotHash,
      electionId,
      createdAt,
    };
  }
);
const passwordResetRequestSchema = loginSchema.pick({
  identifier: true,
});

const passwordResetRequestLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many reset requests. Please try again later.',
  },
});

const createPasswordResetRequest = db.transaction(
  ({ identifier, challengeId, otp, now }) => {
    const voter = identifier.includes('@')
      ? db.prepare(`
          SELECT id, phone_e164, session_version
          FROM voters WHERE email = ? COLLATE NOCASE
        `).get(identifier)
      : db.prepare(`
          SELECT id, phone_e164, session_version
          FROM voters WHERE phone_e164 = ?
        `).get(identifier);

    if (!voter || !voter.phone_e164) return null;

    const recent = db.prepare(`
      SELECT COUNT(*) AS count, MAX(created_at) AS latest
      FROM voter_password_reset_challenges
      WHERE voter_id = ? AND created_at > ?
    `).get(voter.id, now - 60 * 60 * 1000);

    if (
      recent.count >= 5 ||
      (recent.latest !== null && now - recent.latest < 60000)
    ) {
      return null;
    }

    db.prepare(`
      UPDATE voter_password_reset_challenges
      SET used_at = ?, attempts_remaining = 0
      WHERE voter_id = ? AND used_at IS NULL
    `).run(now, voter.id);

    const expiresAt = now + OTP_TTL_MS;
    const digest = createOtpDigest(
      `password-reset:${challengeId}`,
      otp
    );

    db.prepare(`
      INSERT INTO voter_password_reset_challenges (
        challenge_id, voter_id, otp_digest, session_version,
        attempts_remaining, created_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      challengeId,
      voter.id,
      digest,
      voter.session_version,
      OTP_MAX_ATTEMPTS,
      now,
      expiresAt
    );

    return { phoneNumber: voter.phone_e164, expiresAt };
  }
);

app.post(
  '/api/password-reset/request',
  passwordResetRequestLimiter,
  (req, res, next) => {
    const validation = passwordResetRequestSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: 'Enter a valid email or mobile number.',
      });
    }

    // Delivery remains local until SMS delivery is confirmed.
    if (
      OTP_DELIVERY_MODE !== 'console' ||
      process.env.NODE_ENV === 'production'
    ) {
      return res.status(503).json({
        error: 'Password recovery is temporarily unavailable.',
      });
    }

    try {
      const now = Date.now();
      const challengeId = randomUUID();
      const otp = String(randomInt(0, 1000000)).padStart(6, '0');

      const delivery = createPasswordResetRequest.immediate({
        identifier: validation.data.identifier,
        challengeId,
        otp,
        now,
      });

      if (delivery) {
        console.log(
          `[LOCAL PASSWORD RESET OTP] ` +
          `${maskPhoneNumber(delivery.phoneNumber)} ` +
          `challenge ${challengeId}: ${otp} ` +
          `(expires ${new Date(delivery.expiresAt).toISOString()})`
        );
      }

      return res.status(202).json({
        message:
          'If this account is eligible, a reset code will be sent to its registered mobile number. If you recently requested a code, wait before trying again.',
        challenge_id: challengeId,
        expires_in_seconds: OTP_TTL_MS / 1000,
      });
    } catch (err) {
      return next(err);
    }
  }
);
const passwordResetConfirmSchema = z.object({
  challenge_id: z.string().uuid(),
  otp: z.string().regex(/^\d{6}$/),
  new_password: registerSchema.shape.password.refine(
    (value) => Buffer.byteLength(value, 'utf8') <= 72,
    'Password must be no more than 72 UTF-8 bytes.'
  ),
}).strict();

const passwordResetConfirmLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many reset attempts. Please try again later.',
  },
});

const completePasswordReset = db.transaction(
  ({ challengeId, otp, passwordHash }) => {
    const now = Date.now();

    const challenge = db.prepare(`
      SELECT reset.*, voter.session_version AS current_version
      FROM voter_password_reset_challenges AS reset
      JOIN voters AS voter ON voter.id = reset.voter_id
      WHERE reset.challenge_id = ?
    `).get(challengeId);

    const suppliedDigest = createOtpDigest(
      `password-reset:${challengeId}`,
      otp
    );

    const matches = otpDigestsMatch(
      challenge ? challenge.otp_digest : '0'.repeat(64),
      suppliedDigest
    );

    if (
      !challenge ||
      challenge.used_at !== null ||
      challenge.expires_at <= now ||
      challenge.attempts_remaining <= 0 ||
      challenge.session_version !== challenge.current_version
    ) {
      return false;
    }

    if (!matches) {
      db.prepare(`
        UPDATE voter_password_reset_challenges
        SET attempts_remaining = attempts_remaining - 1,
            used_at = CASE
              WHEN attempts_remaining = 1 THEN ?
              ELSE used_at
            END
        WHERE challenge_id = ?
      `).run(now, challengeId);

      return false;
    }

    const updated = db.prepare(`
      UPDATE voters
      SET password_hash = ?,
          session_version = session_version + 1
      WHERE id = ? AND session_version = ?
    `).run(
      passwordHash,
      challenge.voter_id,
      challenge.session_version
    );

    if (updated.changes !== 1) {
      throw new Error('Password reset could not be completed.');
    }

    db.prepare(`
      UPDATE voter_password_reset_challenges
      SET used_at = ?, attempts_remaining = 0
      WHERE voter_id = ? AND used_at IS NULL
    `).run(now, challenge.voter_id);

    db.prepare(`
      UPDATE voter_login_challenges
      SET used_at = ?, attempts_remaining = 0
      WHERE voter_id = ? AND used_at IS NULL
    `).run(now, challenge.voter_id);

    return true;
  }
);

app.post(
  '/api/password-reset/confirm',
  passwordResetConfirmLimiter,
  async (req, res, next) => {
    const validation = passwordResetConfirmSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error: 'Check your reset code and new password.',
        issues: validation.error.issues,
      });
    }

    try {
      const { challenge_id, otp, new_password } = validation.data;
      const passwordHash = await bcrypt.hash(new_password, 12);

      const completed = completePasswordReset.immediate({
        challengeId: challenge_id,
        otp,
        passwordHash,
      });

      if (!completed) {
        return res.status(400).json({
          error: 'Invalid or expired reset code. Request a new code.',
        });
      }

      return res.json({
        message: 'Password changed. Please log in again.',
      });
    } catch (err) {
      return next(err);
    }
  }
);
// GET /api/health
app.get('/api/health', (req, res) => {
  return res.json({
    status: 'ok',
    message: 'SecureVote backend is alive.',
  });
});

// POST /api/register
app.post('/api/register', async (req, res) => {
  try {
    res.set('Cache-Control', 'no-store');

    const validation =
      registerSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(
        res,
        validation.error
      );
    }

    const {
      full_name,
      email,
      phone_e164,
      voter_id,
      date_of_birth,
      password,
      state,
      constituency,
    } = validation.data;

    const password_hash = await bcrypt.hash(
      password,
      12
    );

    try {
      const result = registerEligibleVoter({
        full_name,
        email,
        phone_e164,
        voter_id,
        date_of_birth,
        password_hash,
        state,
        constituency,
      });

      if (!result.registered) {
        if (result.reason === 'ALREADY_CLAIMED') {
          return res.status(409).json({
            error: 'This voter identity is already linked to an account.',
          });
        }

        return res.status(403).json({
          error:
            'Registration details could not be verified against the eligible-voter register.',
        });
      }

      return res.status(201).json({
        id: result.voterId,
        full_name,
        email: email || null,
        phone_e164,
        state,
        constituency,
        verification_status: 'PENDING',
      });
    } catch (err) {
      if (
        err?.code ===
        'SQLITE_CONSTRAINT_UNIQUE'
      ) {
        return res.status(409).json({
          error:
            'An account is already registered with one or more of these details.',
        });
      }

      throw err;
    }
  } catch (err) {
    console.error('register error:', err);

    return res.status(500).json({
      error: 'Server error.',
    });
  }
});

// POST /api/login
app.post(
  '/api/login',
  loginLimiter,
  async (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');

      const validation =
        loginSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      const {
        identifier,
        password,
      } = validation.data;

      const voter =
        identifier.includes('@')
          ? db
              .prepare(`
                SELECT
                  id,
                  email,
                  phone_e164,
                  password_hash
                FROM voters
                WHERE email = ? COLLATE NOCASE
              `)
              .get(identifier)
          : db
              .prepare(`
                SELECT
                  id,
                  email,
                  phone_e164,
                  password_hash
                FROM voters
                WHERE phone_e164 = ?
              `)
              .get(identifier);

      // Perform a bcrypt comparison even when the
      // account does not exist to reduce timing clues.
      const passwordCorrect =
        await bcrypt.compare(
          password,
          voter
            ? voter.password_hash
            : dummyPasswordHash
        );

      if (
        !voter ||
        !voter.phone_e164 ||
        !passwordCorrect
      ) {
        return res.status(401).json({
          error: 'Invalid credentials.',
        });
      }

      const now = Date.now();
      const expiresAt =
        now + OTP_TTL_MS;

      const challengeId = randomUUID();

      const otp = randomInt(
        0,
        1000000
      )
        .toString()
        .padStart(6, '0');

      const otpDigest = createOtpDigest(
        challengeId,
        otp
      );

      cleanupOldLoginChallenges(now);

      createLoginChallengeTransaction.immediate({
        challengeId,
        voterId: voter.id,
        otpDigest,
        now,
        expiresAt,
      });

      // OTP is always delivered to the registered
      // mobile number, even when email was used.
      deliverLoginOtp({
        phoneNumber: voter.phone_e164,
        challengeId,
        otp,
        expiresAt,
      });

      return res.status(202).json({
        requires_otp: true,
        challenge_id: challengeId,

        masked_phone: maskPhoneNumber(
          voter.phone_e164
        ),

        expires_in_seconds: Math.floor(
          OTP_TTL_MS / 1000
        ),
      });
    } catch (err) {
      console.error('login error:', err);

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// POST /api/login/verify-otp
app.post(
  '/api/login/verify-otp',
  otpVerifyLimiter,
  (req, res) => {
    try {
      res.set('Cache-Control', 'no-store');

      const validation = verifyOtpSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(res, validation.error);
      }

      const verification =
        verifyLoginOtpTransaction.immediate({
          challengeId: validation.data.challenge_id,
          otp: validation.data.otp,
          now: Date.now(),
        });

      if (!verification.authenticated) {
        return res.status(401).json({
          error: 'Invalid or expired verification code.',
        });
      }

      const token = createAccessToken(
        verification.voter.id
      );

      return res.json({
        token,
        voter: verification.voter,
      });
    } catch (err) {
      console.error('OTP verification error:', err);

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// GET /api/me
app.get('/api/me', authenticateVoter, (req, res) => {
  try {
    const voter = db
      .prepare(`
        SELECT
          voter.id,
          voter.full_name,
          voter.email,
          voter.phone_e164,
          voter.voter_id,
          voter.date_of_birth,
          voter.state,
          voter.constituency,
          COALESCE(
            verification.status,
            'PENDING'
          ) AS verification_status
        FROM voters AS voter
        LEFT JOIN voter_verifications AS verification
          ON verification.voter_id = voter.id
        WHERE voter.id = ?
      `)
      .get(req.voterId);

    if (!voter) {
      return res.status(404).json({
        error: 'Voter not found.',
      });
    }

    return res.json(voter);
  } catch (err) {
    console.error('me error:', err);

    return res.status(500).json({
      error: 'Server error.',
    });
  }
});


// PATCH /api/me/contact
// Authenticated voters may update contact information only.
// Identity and eligibility fields remain protected.
const voterContactUpdateSchema = z
  .object({
    email: z
      .union([
        z
          .string()
          .trim()
          .email('Enter a valid email address.')
          .max(254, 'Email address is too long.')
          .transform((value) => value.toLowerCase()),
        z.null(),
      ])
      .optional(),
  })
  .strict()
  .refine(
    (value) =>
      Object.prototype.hasOwnProperty.call(
        value,
        'email'
      ),
    {
      message:
        'Provide the contact field you want to update.',
    }
  );

app.patch(
  '/api/me/contact',
  authenticateVoter,
  (req, res) => {
    const validation =
      voterContactUpdateSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        error:
          validation.error.issues[0]?.message ||
          'Invalid contact details.',
      });
    }

    try {
      const email =
        validation.data.email === null
          ? null
          : validation.data.email;

      if (email) {
        const existing = db
          .prepare(`
            SELECT id
            FROM voters
            WHERE email = ? COLLATE NOCASE
              AND id <> ?
          `)
          .get(email, req.voterId);

        if (existing) {
          return res.status(409).json({
            error:
              'That email address is already registered.',
          });
        }
      }

      const update = db
        .prepare(`
          UPDATE voters
          SET email = ?
          WHERE id = ?
        `)
        .run(email, req.voterId);

      if (update.changes !== 1) {
        return res.status(404).json({
          error: 'Voter not found.',
        });
      }

      const voter = db
        .prepare(`
          SELECT
            voter.id,
            voter.full_name,
            voter.email,
            voter.phone_e164,
            voter.voter_id,
            voter.date_of_birth,
            voter.state,
            voter.constituency,
            COALESCE(
              verification.status,
              'PENDING'
            ) AS verification_status
          FROM voters AS voter
          LEFT JOIN voter_verifications AS verification
            ON verification.voter_id = voter.id
          WHERE voter.id = ?
        `)
        .get(req.voterId);

      return res.json({
        message:
          'Contact details updated successfully.',
        voter,
      });
    } catch (err) {
      console.error(
        'voter contact update error:',
        err
      );

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// Mobile-number change request validation.
const mobileChangeRequestSchema = z
  .object({
    new_phone_e164: z
      .string()
      .trim()
      .max(16, 'Mobile number is too long.')
      .regex(
        /^\+[1-9]\d{7,14}$/,
        'Enter the mobile number with country code, for example +919876543210.'
      ),

    current_password: z
      .string()
      .min(1, 'Enter your current password.')
      .refine(
        (value) =>
          Buffer.byteLength(value, 'utf8') <= 72,
        'Password is too long.'
      ),
  })
  .strict();

app.post(
  '/api/me/mobile-change/request',
  authenticateVoter,
  async (req, res) => {
    const validation =
      mobileChangeRequestSchema.safeParse(
        req.body
      );

    if (!validation.success) {
      return res.status(400).json({
        error:
          validation.error.issues[0]?.message ||
          'Invalid mobile-change request.',
      });
    }

    const {
      new_phone_e164,
      current_password,
    } = validation.data;

    try {
      const voter = db
        .prepare(`
          SELECT
            id,
            phone_e164,
            password_hash,
            session_version
          FROM voters
          WHERE id = ?
        `)
        .get(req.voterId);

      if (!voter) {
        return res.status(404).json({
          error: 'Voter not found.',
        });
      }

      if (
        voter.phone_e164 ===
        new_phone_e164
      ) {
        return res.status(400).json({
          error:
            'Enter a different mobile number.',
        });
      }

      const duplicate = db
        .prepare(`
          SELECT id
          FROM voters
          WHERE phone_e164 = ?
            AND id <> ?
        `)
        .get(
          new_phone_e164,
          req.voterId
        );

      if (duplicate) {
        return res.status(409).json({
          error:
            'That mobile number is already registered.',
        });
      }

      const passwordCorrect =
        await bcrypt.compare(
          current_password,
          voter.password_hash
        );

      if (!passwordCorrect) {
        return res.status(401).json({
          error:
            'Current password is incorrect.',
        });
      }

      const now = Date.now();

      const recent = db
        .prepare(`
          SELECT
            COUNT(*) AS count,
            MAX(created_at) AS latest
          FROM voter_mobile_change_challenges
          WHERE voter_id = ?
            AND created_at > ?
        `)
        .get(
          req.voterId,
          now - 60 * 60 * 1000
        );

      if (
        Number(recent.count) >= 5 ||
        (
          recent.latest !== null &&
          now - Number(recent.latest) <
            60 * 1000
        )
      ) {
        return res.status(429).json({
          error:
            'Please wait before requesting another verification code.',
        });
      }

      const challengeId =
        randomUUID();

      const otp = randomInt(
        0,
        1000000
      )
        .toString()
        .padStart(6, '0');

      const expiresAt =
        now + OTP_TTL_MS;

      const otpDigest =
        createOtpDigest(
          `mobile-change:${challengeId}`,
          otp
        );

      db.transaction(() => {
        db.prepare(`
          UPDATE voter_mobile_change_challenges
          SET
            used_at = ?,
            attempts_remaining = 0
          WHERE voter_id = ?
            AND used_at IS NULL
        `).run(
          now,
          req.voterId
        );

        db.prepare(`
          DELETE FROM voter_mobile_change_challenges
          WHERE expires_at < ?
        `).run(
          now - OTP_RETENTION_MS
        );

        db.prepare(`
          INSERT INTO voter_mobile_change_challenges (
            challenge_id,
            voter_id,
            new_phone_e164,
            otp_digest,
            session_version,
            attempts_remaining,
            created_at,
            expires_at,
            used_at
          )
          VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, NULL
          )
        `).run(
          challengeId,
          req.voterId,
          new_phone_e164,
          otpDigest,
          voter.session_version,
          OTP_MAX_ATTEMPTS,
          now,
          expiresAt
        );
      }).immediate();

      deliverLoginOtp({
        phoneNumber:
          new_phone_e164,
        challengeId,
        otp,
        expiresAt,
      });

      return res.status(202).json({
        message:
          'A verification code was sent to the new mobile number.',
        challenge_id:
          challengeId,
        masked_phone:
          maskPhoneNumber(
            new_phone_e164
          ),
        expires_in_seconds:
          Math.floor(
            OTP_TTL_MS / 1000
          ),
      });
    } catch (err) {
      console.error(
        'mobile change request error:',
        err
      );

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// Mobile-number change OTP verification.
const mobileChangeVerifySchema = z
  .object({
    challenge_id: z
      .string()
      .uuid(
        'Invalid mobile-change challenge.'
      ),

    otp: z
      .string()
      .trim()
      .regex(
        /^\d{6}$/,
        'Enter the 6-digit verification code.'
      ),
  })
  .strict();

app.post(
  '/api/me/mobile-change/verify',
  authenticateVoter,
  (req, res) => {
    const validation =
      mobileChangeVerifySchema.safeParse(
        req.body
      );

    if (!validation.success) {
      return res.status(400).json({
        error:
          validation.error.issues[0]?.message ||
          'Invalid verification request.',
      });
    }

    const {
      challenge_id,
      otp,
    } = validation.data;

    const now = Date.now();

    try {
      const result = db.transaction(() => {
        const challenge = db
          .prepare(`
            SELECT
              change.challenge_id,
              change.voter_id,
              change.new_phone_e164,
              change.otp_digest,
              change.session_version,
              change.attempts_remaining,
              change.expires_at,
              change.used_at,
              voter.session_version
                AS current_session_version
            FROM voter_mobile_change_challenges
              AS change
            INNER JOIN voters AS voter
              ON voter.id = change.voter_id
            WHERE change.challenge_id = ?
              AND change.voter_id = ?
          `)
          .get(
            challenge_id,
            req.voterId
          );

        const suppliedDigest =
          createOtpDigest(
            `mobile-change:${challenge_id}`,
            otp
          );

        const storedDigest =
          challenge
            ? challenge.otp_digest
            : '0'.repeat(64);

        const matches =
          otpDigestsMatch(
            storedDigest,
            suppliedDigest
          );

        if (
          !challenge ||
          challenge.used_at !== null ||
          challenge.expires_at <= now ||
          challenge.attempts_remaining <= 0 ||
          challenge.session_version !==
            challenge.current_session_version
        ) {
          return {
            verified: false,
            reason: 'INVALID',
          };
        }

        if (!matches) {
          const remaining =
            Math.max(
              0,
              challenge.attempts_remaining - 1
            );

          db.prepare(`
            UPDATE voter_mobile_change_challenges
            SET
              attempts_remaining = ?,
              used_at = CASE
                WHEN ? = 0 THEN ?
                ELSE used_at
              END
            WHERE challenge_id = ?
              AND voter_id = ?
              AND used_at IS NULL
          `).run(
            remaining,
            remaining,
            now,
            challenge_id,
            req.voterId
          );

          return {
            verified: false,
            reason: 'INVALID',
          };
        }

        const duplicate = db
          .prepare(`
            SELECT id
            FROM voters
            WHERE phone_e164 = ?
              AND id <> ?
          `)
          .get(
            challenge.new_phone_e164,
            req.voterId
          );

        if (duplicate) {
          db.prepare(`
            UPDATE voter_mobile_change_challenges
            SET
              used_at = ?,
              attempts_remaining = 0
            WHERE challenge_id = ?
              AND voter_id = ?
              AND used_at IS NULL
          `).run(
            now,
            challenge_id,
            req.voterId
          );

          return {
            verified: false,
            reason: 'DUPLICATE',
          };
        }

        const updated = db
          .prepare(`
            UPDATE voters
            SET
              phone_e164 = ?,
              session_version =
                session_version + 1
            WHERE id = ?
              AND session_version = ?
          `)
          .run(
            challenge.new_phone_e164,
            req.voterId,
            challenge.session_version
          );

        if (updated.changes !== 1) {
          return {
            verified: false,
            reason: 'INVALID',
          };
        }

        // Consume all mobile-change challenges.
        db.prepare(`
          UPDATE voter_mobile_change_challenges
          SET
            used_at = ?,
            attempts_remaining = 0
          WHERE voter_id = ?
            AND used_at IS NULL
        `).run(
          now,
          req.voterId
        );

        // Prevent an older login OTP challenge
        // from being used after the number changes.
        db.prepare(`
          UPDATE voter_login_challenges
          SET
            used_at = ?,
            attempts_remaining = 0
          WHERE voter_id = ?
            AND used_at IS NULL
        `).run(
          now,
          req.voterId
        );

        // Old password-reset challenges are also
        // invalid after an authentication-factor change.
        db.prepare(`
          UPDATE voter_password_reset_challenges
          SET
            used_at = ?,
            attempts_remaining = 0
          WHERE voter_id = ?
            AND used_at IS NULL
        `).run(
          now,
          req.voterId
        );

        return {
          verified: true,
        };
      }).immediate();

      if (!result.verified) {
        if (
          result.reason ===
          'DUPLICATE'
        ) {
          return res.status(409).json({
            error:
              'That mobile number is already registered.',
          });
        }

        return res.status(400).json({
          error:
            'Invalid or expired verification code.',
        });
      }

      // session_version changed, so issue
      // a fresh token for this device.
      const token =
        createAccessToken(req.voterId);

      const voter = db
        .prepare(`
          SELECT
            voter.id,
            voter.full_name,
            voter.email,
            voter.phone_e164,
            voter.voter_id,
            voter.date_of_birth,
            voter.state,
            voter.constituency,
            COALESCE(
              verification.status,
              'PENDING'
            ) AS verification_status
          FROM voters AS voter
          LEFT JOIN voter_verifications
            AS verification
            ON verification.voter_id =
               voter.id
          WHERE voter.id = ?
        `)
        .get(req.voterId);

      return res.json({
        message:
          'Mobile number updated successfully.',
        token,
        voter,
      });
    } catch (err) {
      console.error(
        'mobile change verification error:',
        err
      );

      if (
        err?.code ===
        'SQLITE_CONSTRAINT_UNIQUE'
      ) {
        return res.status(409).json({
          error:
            'That mobile number is already registered.',
        });
      }

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);
// GET /api/elections
app.get('/api/elections', (req, res) => {
  try {
    const elections = db
      .prepare(`
        SELECT
          id,
          title,
          state,
          constituency,
          status,
          created_at
        FROM elections
        WHERE status = 'ACTIVE'
        ORDER BY id
      `)
      .all();

    return res.json(elections);
  } catch (err) {
    console.error('elections error:', err);

    return res.status(500).json({
      error: 'Server error.',
    });
  }
});

// GET /api/elections/:electionId/candidates
app.get(
  '/api/elections/:electionId/candidates',
  authenticateVoter,
  (req, res) => {
    try {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          error: 'Invalid election ID.',
        });
      }

      const voter = db
        .prepare(`
          SELECT
            voter.id,
            voter.state,
            voter.constituency,
            registry.state AS registry_state,
            registry.constituency AS registry_constituency,
            registry.eligibility_status AS registry_status,
            verification.status AS verification_status
          FROM voters AS voter
          LEFT JOIN voter_verifications AS verification
            ON verification.voter_id = voter.id
          LEFT JOIN eligible_voters AS registry ON registry.claimed_by_voter_id = voter.id
          WHERE voter.id = ?
        `)
        .get(req.voterId);

      if (!voter) {
        return res.status(404).json({
          error: 'Voter not found.',
        });
      }

      if (voter.verification_status !== 'VERIFIED') {
        return res.status(403).json({
          error:
            'Your voter registration must be verified before viewing candidates.',
        });
      }

      const election = db
        .prepare(`
          SELECT id, title, state, constituency, status
          FROM elections
          WHERE id = ? AND status = 'ACTIVE'
        `)
        .get(electionId);

      if (!election) {
        return res.status(404).json({
          error: 'Active election not found.',
        });
      }

      if (
        !sameJurisdiction(voter, election)
      ) {
        return res.status(403).json({
          error:
            'Your approved state and constituency must match this election. Ask the administrator to check the election state and your registry record.',
        });
      }

      const candidates = db
        .prepare(`
          SELECT id, election_id, name, party
          FROM candidates
          WHERE election_id = ?
          ORDER BY id
        `)
        .all(electionId);

      return res.json({
        election,
        candidates: candidates.map(c => ({ ...c, profile: candidateProfile(db, c.id) })),
      });
    } catch (err) {
      console.error('candidates error:', err);

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// GET /api/me/elections
// Returns eligible elections and whether
// the authenticated voter has already participated.
app.get(
  '/api/me/elections',
  authenticateVoter,
  (req, res) => {
    try {
      const elections = db
        .prepare(`
          SELECT
            election.id,
            election.title,
            election.state,
            election.constituency,
            election.status,

            CASE
              WHEN EXISTS (
                SELECT 1
                FROM voter_election_participation
                  AS participation
                WHERE
                  participation.voter_id = voter.id
                  AND participation.election_id =
                    election.id
              )
              THEN 1
              ELSE 0
            END AS has_voted

          FROM elections AS election

          JOIN voters AS voter
            ON voter.id = ?
          JOIN eligible_voters AS registry ON registry.claimed_by_voter_id = voter.id

          WHERE
            election.status IN (
              'ACTIVE',
              'CLOSED'
            )
            AND LOWER(TRIM(election.constituency)) =
              LOWER(TRIM(voter.constituency))
            AND LOWER(TRIM(election.state)) = LOWER(TRIM(voter.state))
            AND LOWER(TRIM(election.state)) != 'not_set'
            AND LENGTH(TRIM(election.state)) >= 2
            AND registry.eligibility_status = 'ELIGIBLE'
            AND LOWER(TRIM(registry.state)) = LOWER(TRIM(voter.state))
            AND LOWER(TRIM(registry.constituency)) = LOWER(TRIM(voter.constituency))

          ORDER BY
            CASE election.status
              WHEN 'ACTIVE' THEN 0
              ELSE 1
            END,
            election.id DESC
        `)
        .all(req.voterId);

      return res.json(
        elections.map((election) => ({
          ...election,
          has_voted: Boolean(
            election.has_voted
          ),
        }))
      );
    } catch (err) {
      console.error(
        'authenticated elections error:',
        err
      );

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// POST /api/elections/:electionId/vote
app.post(
  '/api/elections/:electionId/vote',
  authenticateVoter,
  (req, res) => {
    const electionId = parsePositiveId(
      req.params.electionId
    );

    if (electionId === null) {
      return res.status(400).json({
        error: 'Invalid election ID.',
      });
    }

    const validation = voteSchema.safeParse(req.body);

    if (!validation.success) {
      return sendValidationError(
        res,
        validation.error
      );
    }

    try {
      const receipt = castVoteTransaction.immediate({
        voterId: req.voterId,
        electionId,
        candidateId:
          validation.data.candidate_id,
        votingAuthorization:
          validation.data.voting_authorization,
      });

      return res.status(201).json({
        message: 'Vote recorded successfully.',
        receipt: {
          transaction_id: receipt.transactionId,
          ballot_hash: receipt.ballotHash,
          election_id: receipt.electionId,
          recorded_at: receipt.createdAt,
        },
      });
    } catch (err) {
      if (
        err instanceof VotingError ||
        err instanceof VoteAuthorizationError
      ) {
        return res.status(err.statusCode).json({
          error: err.message,
        });
      }

      if (err && err.code === 'SQLITE_BUSY') {
        return res.status(503).json({
          error:
            'Voting service is temporarily busy. Please try again.',
        });
      }

      console.error('vote error:', err);

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// GET /api/elections/:electionId/results
// Results are public only after the election is officially closed.
app.get(
  '/api/elections/:electionId/results',
  integrityAuditLimiter,
  (req, res) => {
    try {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          published: false,
          error: 'Invalid election ID.',
        });
      }

      const election = db.prepare(`
        SELECT id, title, state, constituency, status
        FROM elections
        WHERE id = ?
      `).get(electionId);

      if (!election) {
        return res.status(404).json({
          published: false,
          error: 'Election not found.',
        });
      }

      if (election.status !== 'CLOSED') {
        return res.status(403).json({
          published: false,
          election_status: election.status,
          error:
            'Results are unavailable until the election is officially closed.',
        });
      }

      const integrity = verifyBallotChain(db);

      if (!integrity.valid) {
        console.error(
          'Results blocked by ballot-chain failure:',
          integrity
        );

        return res.status(409).json({
          published: false,
          error:
            'Results cannot be published because ballot integrity verification failed.',
        });
      }

      const candidateResults = db.prepare(`
        SELECT
          c.id AS candidate_id,
          c.name,
          c.party,
          COUNT(b.id) AS vote_count
        FROM candidates AS c
        LEFT JOIN ballots AS b
          ON b.candidate_id = c.id
          AND b.election_id = c.election_id
        WHERE c.election_id = ?
        GROUP BY
          c.id,
          c.name,
          c.party
        ORDER BY
          vote_count DESC,
          c.id ASC
      `).all(electionId);

      const totalVotes = candidateResults.reduce(
        (sum, candidate) => sum + candidate.vote_count,
        0
      );

      const results = candidateResults.map((candidate) => ({
        candidate_id: candidate.candidate_id,
        name: candidate.name,
        party: candidate.party,
        vote_count: candidate.vote_count,
        vote_percentage:
          totalVotes === 0
            ? 0
            : Number(
                (
                  (candidate.vote_count / totalVotes) *
                  100
                ).toFixed(2)
              ),
      }));

      const highestVoteCount =
        results.length === 0
          ? 0
          : Math.max(
              ...results.map(
                (candidate) => candidate.vote_count
              )
            );

      const leaders =
        highestVoteCount === 0
          ? []
          : results
              .filter(
                (candidate) =>
                  candidate.vote_count === highestVoteCount
              )
              .map((candidate) => ({
                candidate_id: candidate.candidate_id,
                name: candidate.name,
                party: candidate.party,
                vote_count: candidate.vote_count,
              }));

      let outcome = 'NO_VOTES';

      if (leaders.length === 1) {
        outcome = 'WINNER';
      } else if (leaders.length > 1) {
        outcome = 'TIE';
      }

      return res.json({
        published: true,
        election,
        total_votes: totalVotes,
        outcome,
        leaders,
        results,
        integrity: {
          valid: true,
          total_ballots: integrity.totalBallots,
          latest_hash: integrity.latestHash,
        },
      });
    } catch (err) {
      console.error('results error:', err);

      return res.status(500).json({
        published: false,
        error: 'Server error.',
      });
    }
  }
);

// Read-only inclusion proofs for private voter receipts.
app.use('/api/receipts', require('./receipt_blockchain_routes').createReceiptBlockchainRouter({
  db, authenticateVoter, verifyBallotChain, blockchainService,
}));

// GET /api/receipts/:transactionId
// Confirms ballot inclusion without revealing the selected candidate.
app.get(
  '/api/receipts/:transactionId',
  authenticateVoter,
  integrityAuditLimiter,
  (req, res) => {
    try {
      const transactionId = req.params.transactionId;

      if (!isValidTransactionId(transactionId)) {
        return res.status(400).json({
          verified: false,
          error: 'Invalid receipt transaction ID.',
        });
      }

      const ballot = db.prepare(`
        SELECT
          transaction_id,
          ballot_hash,
          election_id,
          created_at
        FROM ballots
        WHERE transaction_id = ?
      `).get(transactionId);

      if (!ballot) {
        return res.status(404).json({
          verified: false,
          included: false,
          error: 'Receipt not found.',
        });
      }

      const integrity = verifyBallotChain(db);

      if (!integrity.valid) {
        console.error(
          'Receipt verification found a damaged chain:',
          integrity
        );

        return res.status(409).json({
          verified: false,
          included: true,
          error: 'Ballot-chain integrity verification failed.',
        });
      }

      return res.json({
        verified: true,
        included: true,
        receipt: {
          transaction_id: ballot.transaction_id,
          ballot_hash: ballot.ballot_hash,
          election_id: ballot.election_id,
          recorded_at: ballot.created_at,
        },
        chain: {
          valid: true,
          total_ballots: integrity.totalBallots,
          latest_hash: integrity.latestHash,
        },
      });
    } catch (err) {
      console.error('receipt verification error:', err);

      return res.status(500).json({
        verified: false,
        error: 'Server error.',
      });
    }
  }
);

// GET /api/audit/ballot-chain
// Verifies integrity without exposing identities or choices.
app.get(
  '/api/audit/ballot-chain',
  authenticateVoter,
  integrityAuditLimiter,
  (req, res) => {
    try {
      const integrity = verifyBallotChain(db);

      if (!integrity.valid) {
        console.error(
          'Ballot-chain integrity failure:',
          integrity
        );

        return res.status(409).json({
          valid: false,
          error:
            'Ballot-chain integrity verification failed.',
          ballots_checked:
            integrity.ballotsChecked,
          total_ballots:
            integrity.totalBallots,
        });
      }

      return res.json({
        valid: true,
        ballots_checked:
          integrity.ballotsChecked,
        total_ballots:
          integrity.totalBallots,
        latest_hash: integrity.latestHash,
      });
    } catch (err) {
      console.error(
        'integrity audit error:',
        err
      );

      return res.status(500).json({
        error: 'Server error.',
      });
    }
  }
);

// Protected voter face-enrolment API.
app.use(
  '/api/me/face-enrollment',
  createFaceEnrollmentRouter({
    faceEnrollmentService,
    voteAuthorizationService,
  })
);

// Protected administrator blockchain proof API.
app.use(
  '/api/admin/blockchain',
  createBlockchainRouter({
    db,
    verifyBallotChain,
    blockchainService,
  })
);

// Protected administrator API.
app.use(
  '/api/admin',
  createAdminRouter({
    db,
    verifyBallotChain,
    identityReferenceService,
  })
);

// Return JSON for unknown API routes.
app.use('/api', (req, res) => {
  return res.status(404).json({
    error: 'API endpoint not found.',
  });
});

// Return safe JSON for malformed or oversized requests.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({
      error: 'Request body is too large.',
    });
  }

  if (
    err instanceof SyntaxError &&
    err.status === 400
  ) {
    return res.status(400).json({
      error: 'Malformed JSON request.',
    });
  }

  console.error(
    'Unhandled server error:',
    err
  );

  return res.status(500).json({
    error: 'Server error.',
  });
});

// Refuse to start if existing ballot data fails verification.
const startupIntegrity = verifyBallotChain(db);

if (!startupIntegrity.valid) {
  throw new Error(
    'Ballot-chain integrity verification failed during startup.'
  );
}

console.log(
  `Ballot integrity check passed (${startupIntegrity.totalBallots} ballots).`
);

app.listen(PORT, () => {
  console.log(
    `SecureVote backend listening on http://localhost:${PORT}`
  );
});
