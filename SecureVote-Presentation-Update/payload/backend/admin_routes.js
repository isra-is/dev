// admin_routes.js
// Administrator authentication and protected election management.

const express = require('express');
const { stateSchema, candidateProfile, profilesReady, installReadinessRoutes } = require('./election_readiness');
const bcrypt = require('bcrypt');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');
const { createAdminSecurity, AdminSecurityError } = require('./admin_security_service');
const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');
const {
  IdentityReferenceError,
} = require('./identity_reference_service');

const {
  createAdminAccessToken,
  authenticateAdministrator,
} = require('./auth');

const dummyPasswordHash =
  '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

const adminLoginSchema = z
  .object({
    email: z
      .string()
      .trim()
      .email('Enter a valid email address.')
      .max(254, 'Email address is too long.')
      .transform((value) => value.toLowerCase()),

    password: z
      .string()
      .min(1, 'Password is required.')
      .max(128, 'Password is too long.'),
  })
  .strict();

const createElectionSchema = z
  .object({
    state: stateSchema,
    title: z
      .string()
      .trim()
      .min(3, 'Election title must contain at least 3 characters.')
      .max(150, 'Election title is too long.'),

    constituency: z
      .string()
      .trim()
      .min(2, 'Constituency is required.')
      .max(100, 'Constituency name is too long.'),
  })
  .strict();

const createCandidateSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Candidate name must contain at least 2 characters.')
      .max(100, 'Candidate name is too long.'),

    party: z
      .string()
      .trim()
      .min(2, 'Party name must contain at least 2 characters.')
      .max(100, 'Party name is too long.'),
  })
  .strict();

const electionStatusSchema = z
  .object({
    status: z.enum(['ACTIVE', 'CLOSED']),
  })
  .strict();

  function isValidAdultDateOfBirth(value) {
  const birthDate = new Date(`${value}T00:00:00.000Z`);

  if (
    Number.isNaN(birthDate.getTime()) ||
    birthDate.toISOString().slice(0, 10) !== value
  ) {
    return false;
  }

  const today = new Date();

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
      today.getUTCDate() < birthDate.getUTCDate()
    )
  ) {
    age -= 1;
  }

  return age >= 18 && age <= 120;
}

const eligibleVoterListQuerySchema = z
  .object({
    status: z
      .enum([
        'ALL',
        'ELIGIBLE',
        'SUSPENDED',
        'REVOKED',
      ])
      .default('ALL'),

    q: z
      .string()
      .trim()
      .max(100, 'Search text is too long.')
      .default(''),
  })
  .strict();

const createEligibleVoterSchema = z
  .object({
    voter_id: z
      .string()
      .trim()
      .length(10, 'Voter ID must contain exactly 10 characters.')
      .transform((value) => value.toUpperCase())
      .refine(
        (value) => /^\d[A-Z]{2}\d{2}[A-Z]{2}\d{3}$/.test(value),
        'Use the Voter ID format 4DM23IC024.'
      ),

    full_name: z
      .string()
      .trim()
      .min(2, 'Full name is required.')
      .max(100, 'Full name is too long.'),

    date_of_birth: z
      .string()
      .trim()
      .regex(
        /^\d{4}-\d{2}-\d{2}$/,
        'Date of birth must use YYYY-MM-DD format.'
      )
      .refine(
        isValidAdultDateOfBirth,
        'Voter must have a valid adult date of birth.'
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
      .max(100, 'Constituency name is too long.'),
  })
  .strict();
const identityReferenceUploadSchema = z.object({
  model_id: z.literal(FACE_MODEL_ID),
  embeddings: z.array(z.array(z.number().finite().min(-10).max(10)).length(FACE_EMBEDDING_DIMENSIONS)).min(1).max(3),
}).strict();

const eligibleVoterStatusSchema = z
  .object({
    status: z.enum([
      'ELIGIBLE',
      'SUSPENDED',
      'REVOKED',
    ]),
  })
  .strict();

const verificationListQuerySchema = z
  .object({
    status: z
      .enum(['ALL', 'PENDING', 'VERIFIED', 'REJECTED'])
      .default('ALL'),
    q: z
      .string()
      .trim()
      .max(100, 'Search text is too long.')
      .default(''),
  })
  .strict();

const verificationDecisionSchema = z
  .object({
    status: z.enum(['VERIFIED', 'REJECTED']),
    reason_code: z.enum([
      'ELIGIBILITY_CONFIRMED',
      'IDENTITY_MISMATCH',
      'DUPLICATE_REGISTRATION',
      'INELIGIBLE_CONSTITUENCY',
      'DOCUMENTS_INCOMPLETE',
    ]),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.status === 'VERIFIED' &&
      value.reason_code !== 'ELIGIBILITY_CONFIRMED'
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason_code'],
        message:
          'Verified voters require the eligibility-confirmed reason.',
      });
    }

    if (
      value.status === 'REJECTED' &&
      value.reason_code === 'ELIGIBILITY_CONFIRMED'
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason_code'],
        message: 'Select a valid rejection reason.',
      });
    }
  });

const auditQuerySchema = z
  .object({
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(100)
      .default(100),

    before_id: z.coerce
      .number()
      .int()
      .positive()
      .optional(),
  })
  .strict();

const allowedStatusTransitions = {
  UPCOMING: new Set(['ACTIVE']),
  ACTIVE: new Set(['CLOSED']),
  CLOSED: new Set(),
};

function parsePositiveId(value) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d*$/.test(value)
  ) {
    return null;
  }

  const parsedValue = Number(value);

  return Number.isSafeInteger(parsedValue)
    ? parsedValue
    : null;
}

function sendValidationError(res, validationError) {
  return res.status(400).json({
    error: 'Invalid request data.',
    details: validationError.issues.map((issue) => ({
      field: issue.path.join('.') || 'request',
      message: issue.message,
    })),
  });
}

function createAdminRouter({
  db,
  verifyBallotChain,
  identityReferenceService,
}) {
  if (!identityReferenceService) {
    throw new TypeError(
      'The identity-reference service is required.'
    );
  }
  const router = express.Router();

  function calculateAuditHash(entry) {
    const canonicalEntry = JSON.stringify({
      request_id: entry.request_id,
      administrator_id:
        entry.administrator_id ?? null,
      administrator_role:
        entry.administrator_role ?? null,
      action: entry.action,
      resource_type: entry.resource_type,
      resource_id: entry.resource_id ?? null,
      outcome: entry.outcome,
      details_json: entry.details_json || '{}',
      created_at: entry.created_at,
      previous_hash: entry.previous_hash ?? null,
    });

    return crypto
      .createHash('sha256')
      .update(canonicalEntry, 'utf8')
      .digest('hex');
  }

  function appendAdminAuditEntry({
    adminId = null,
    adminRole = null,
    action,
    resourceType,
    resourceId = null,
    outcome = 'SUCCESS',
    details = {},
  }) {
    const previous = db
      .prepare(`
        SELECT entry_hash
        FROM administrator_audit_log
        ORDER BY id DESC
        LIMIT 1
      `)
      .get();

    const entry = {
      request_id: crypto.randomUUID(),
      administrator_id:
        adminId !== null &&
        adminId !== undefined &&
        Number.isSafeInteger(Number(adminId)) &&
        Number(adminId) > 0
          ? Number(adminId)
          : null,
      administrator_role:
        typeof adminRole === 'string'
          ? adminRole
          : null,
      action,
      resource_type: resourceType,
      resource_id:
        resourceId === null ||
        resourceId === undefined
          ? null
          : String(resourceId),
      outcome,
      details_json: JSON.stringify(details || {}),
      created_at: new Date().toISOString(),
      previous_hash: previous
        ? previous.entry_hash
        : null,
    };

    const entryHash = calculateAuditHash(entry);

    const result = db
      .prepare(`
        INSERT INTO administrator_audit_log (
          administrator_id,
          administrator_role,
          action,
          resource_type,
          resource_id,
          outcome,
          details_json,
          request_id,
          previous_hash,
          entry_hash,
          created_at
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        entry.administrator_id,
        entry.administrator_role,
        entry.action,
        entry.resource_type,
        entry.resource_id,
        entry.outcome,
        entry.details_json,
        entry.request_id,
        entry.previous_hash,
        entryHash,
        entry.created_at
      );

    return {
      id: Number(result.lastInsertRowid),
      ...entry,
      entry_hash: entryHash,
    };
  }

  const recordAdminAudit = db.transaction(
    (entry) => appendAdminAuditEntry(entry)
  );

  function verifyAdminAuditChain() {
    const entries = db
      .prepare(`
        SELECT
          id,
          administrator_id,
          administrator_role,
          action,
          resource_type,
          resource_id,
          outcome,
          details_json,
          request_id,
          previous_hash,
          entry_hash,
          created_at
        FROM administrator_audit_log
        ORDER BY id ASC
      `)
      .all();

    let expectedPreviousHash = null;

    for (const entry of entries) {
      const expectedHash = calculateAuditHash(entry);

      if (
        entry.previous_hash !== expectedPreviousHash ||
        entry.entry_hash !== expectedHash
      ) {
        return {
          valid: false,
          entriesChecked: entries.length,
          failedEntryId: entry.id,
          latestHash:
            entries.length > 0
              ? entries[entries.length - 1].entry_hash
              : null,
        };
      }

      expectedPreviousHash = entry.entry_hash;
    }

    return {
      valid: true,
      entriesChecked: entries.length,
      failedEntryId: null,
      latestHash: expectedPreviousHash,
    };
  }

  function parseAuditDetails(value) {
    try {
      const parsed = JSON.parse(value || '{}');

      return parsed && typeof parsed === 'object'
        ? parsed
        : {};
    } catch {
      return {};
    }
  }
  const adminSecurity = createAdminSecurity({db, audit: appendAdminAuditEntry});
  installReadinessRoutes({router, db, authenticateAdministrator, requireAdministratorRole, audit: appendAdminAuditEntry});

  const adminLoginLimiter = rateLimit({

    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: false,
    message: {
      error:
        'Too many unsuccessful administrator login attempts. Please try again later.',
    },
  });

  function requireAdministratorRole(...allowedRoles) {
    return (req, res, next) => {
      try {
        const administrator = db
          .prepare(`
            SELECT
              id,
              full_name,
              email,
              role,
              is_active
            FROM administrators
            WHERE id = ?
          `)
          .get(req.adminId);

        if (
          !administrator ||
          administrator.is_active !== 1 ||
          administrator.role !== req.adminRole
        ) {
          return res.status(401).json({
            error:
              'Administrator account is unavailable.',
          });
        }

        if (
          !allowedRoles.includes(administrator.role)
        ) {
          return res.status(403).json({
            error:
              'You do not have permission to perform this administrator action.',
          });
        }

        req.administrator = administrator;

        return next();
      } catch (err) {
        console.error(
          'administrator authorization error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    };
  }

  // POST /api/admin/login
  router.post(
    '/login',
    adminLoginLimiter,
    async (req, res) => {
      try {
        const validation =
          adminLoginSchema.safeParse(req.body);

        if (!validation.success) {
          return sendValidationError(
            res,
            validation.error
          );
        }

        const { email, password } = validation.data;

        const administrator = db
          .prepare(`
            SELECT
              id,
              email,
              password_hash,
              role,
              is_active
            FROM administrators
            WHERE email = ?
          `)
          .get(email);

        const passwordCorrect =
          await bcrypt.compare(
            password,
            administrator
              ? administrator.password_hash
              : dummyPasswordHash
          );

        if (
          !administrator ||
          administrator.is_active !== 1 ||
          !passwordCorrect
        ) {
          try {
            recordAdminAudit.immediate({
              action: 'ADMIN_LOGIN_FAILED',
              resourceType: 'AUTHENTICATION',
              outcome: 'DENIED',
              details: {
                reason: 'invalid_credentials',
              },
            });
          } catch (auditError) {
            console.error(
              'administrator failed-login audit error:',
              auditError
            );
          }

          return res.status(401).json({
            error:
              'Invalid administrator credentials.',
          });
        }

        // The password must still be the one checked before the async bcrypt call.
        const current = db.prepare('SELECT password_hash FROM administrators WHERE id=?').get(administrator.id);
        if (!current || current.password_hash !== administrator.password_hash) {
          return res.status(401).json({error:'Invalid administrator credentials.'});
        }
        res.set('Cache-Control','no-store');
        return res.status(202).json(adminSecurity.begin(administrator.id));
      } catch (err) {
        if (err instanceof AdminSecurityError) {
          return res.status(err.status).json({error:err.message,code:err.code});
        }
        console.error(
          'administrator login error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );

  const factorLimiter = rateLimit({windowMs:15*60*1000,limit:15,standardHeaders:true,legacyHeaders:false,
    message:{error:'Too many verification attempts. Please try again later.'}});
  const factorSchema = z.object({challenge_id:z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    code:z.string().min(1).max(80),recovery:z.boolean().optional()}).strict();
  router.post('/login/verify', factorLimiter, (req,res) => {
    res.set('Cache-Control','no-store');
    const parsed = factorSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({error:'Enter the verification code and sign-in request.'});
    try {
      const result = adminSecurity.complete({challengeId:parsed.data.challenge_id,code:parsed.data.code,recovery:parsed.data.recovery===true});
      const token = createAdminAccessToken(result.administrator.id,result.administrator.role,result.sessionId);
      return res.json({token,administrator:result.administrator,recovery_codes:result.recoveryCodes});
    } catch (err) {
      if (err instanceof AdminSecurityError) return res.status(err.status).json({error:err.message,code:err.code});
      console.error('Administrator verification failed. Check the MFA key and database locally.');
      return res.status(500).json({error:'Administrator verification is unavailable. Contact the backend operator.'});
    }
  });
  for (const all of [false,true]) {
    router.post(all?'/logout-all':'/logout',authenticateAdministrator,
      requireAdministratorRole('ELECTION_ADMIN','AUDITOR'),(req,res)=>{
        res.set('Cache-Control','no-store');
        try { adminSecurity.revoke(req.adminSessionId,req.adminId,all); return res.json({logged_out:true}); }
        catch(err) { return res.status(500).json({error:'Logout could not be confirmed. Please retry.'}); }
      });
  }

  // GET /api/admin/me
  router.get(
    '/me',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    (req, res) => {
      return res.json({
        id: req.administrator.id,
        full_name:
          req.administrator.full_name,
        email: req.administrator.email,
        role: req.administrator.role,
      });
    }
  );

  const adminIntegrityLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many integrity checks. Please try again later.',
    },
  });

  // GET /api/admin/security/overview
  // Returns security aggregates only. It never exposes voter identities,
  // ballot choices, authentication secrets or private keys.
  router.get(
    '/security/overview',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    adminIntegrityLimiter,
    (req, res) => {
      try {
        const integrity = verifyBallotChain(db);

        const counts = db
          .prepare(`
            SELECT
              (
                SELECT COUNT(*)
                FROM voter_election_participation
              ) AS participation_records,
              (
                SELECT COUNT(*)
                FROM ballots
              ) AS anonymous_ballots,
              (
                SELECT COUNT(*)
                FROM voters
              ) AS registered_voters
          `)
          .get();

        const electionConsistency = db
          .prepare(`
            SELECT
              e.id AS election_id,
              e.title,
              e.status,
              (
                SELECT COUNT(*)
                FROM voter_election_participation AS p
                WHERE p.election_id = e.id
              ) AS participation_records,
              (
                SELECT COUNT(*)
                FROM ballots AS b
                WHERE b.election_id = e.id
              ) AS anonymous_ballots
            FROM elections AS e
            ORDER BY e.id DESC
          `)
          .all()
          .map((election) => ({
            ...election,
            difference:
              Number(election.participation_records) -
              Number(election.anonymous_ballots),
            counts_consistent:
              Number(election.participation_records) ===
              Number(election.anonymous_ballots),
          }));

        const participationColumns = db
          .prepare(`
            PRAGMA table_info(
              voter_election_participation
            )
          `)
          .all();

        const participationPrimaryKey =
          participationColumns
            .filter((column) => Number(column.pk) > 0)
            .sort((left, right) =>
              Number(left.pk) - Number(right.pk)
            )
            .map((column) => column.name);

        const duplicateVoteProtectionActive =
          participationPrimaryKey.length === 2 &&
          participationPrimaryKey[0] === 'voter_id' &&
          participationPrimaryKey[1] === 'election_id';

        const ballotColumns = db
          .prepare('PRAGMA table_info(ballots)')
          .all()
          .map((column) =>
            String(column.name).toLowerCase()
          );

        const forbiddenIdentityColumns = [
          'voter_id',
          'email',
          'phone',
          'phone_e164',
          'full_name',
        ];

        const ballotAnonymityProtected =
          forbiddenIdentityColumns.every(
            (column) => !ballotColumns.includes(column)
          );

        const participationRecords = Number(
          counts.participation_records || 0
        );
        const anonymousBallots = Number(
          counts.anonymous_ballots || 0
        );
        const difference =
          participationRecords - anonymousBallots;
        const countsConsistent =
          difference === 0 &&
          electionConsistency.every(
            (election) => election.counts_consistent
          );

        const allChecksPassed = Boolean(
          integrity.valid &&
          countsConsistent &&
          duplicateVoteProtectionActive &&
          ballotAnonymityProtected
        );

        const checkedAt = new Date().toISOString();

        recordAdminAudit.immediate({
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
          action: 'INTEGRITY_CHECK_COMPLETED',
          resourceType: 'SECURITY',
          outcome: allChecksPassed
            ? 'SUCCESS'
            : 'WARNING',
          details: {
            all_checks_passed: allChecksPassed,
            participation_records: participationRecords,
            anonymous_ballots: anonymousBallots,
            difference,
            ballots_checked: Number(
              integrity.ballotsChecked || 0
            ),
          },
        });

        return res.json({
          checked_at: checkedAt,
          all_checks_passed: allChecksPassed,
          ballot_chain: {
            valid: Boolean(integrity.valid),
            ballots_checked: Number(
              integrity.ballotsChecked || 0
            ),
            total_ballots: Number(
              integrity.totalBallots || 0
            ),
            latest_hash: integrity.latestHash || null,
          },
          one_person_one_vote: {
            participation_records: participationRecords,
            anonymous_ballots: anonymousBallots,
            difference,
            counts_consistent: countsConsistent,
            duplicate_vote_constraint_active:
              duplicateVoteProtectionActive,
          },
          privacy: {
            ballot_anonymity_protected:
              ballotAnonymityProtected,
          },
          voters: {
            registered: Number(
              counts.registered_voters || 0
            ),
          },
          election_consistency: electionConsistency,
        });
      } catch (err) {
        console.error(
          'administrator security overview error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to complete the security overview.',
        });
      }
    }
  );

  // GET /api/admin/elections
  router.get(
    '/elections',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    (req, res) => {
      try {
        const elections = db
          .prepare(`
            SELECT
              e.id,
              e.title,
              e.constituency,
              e.state,
              e.status,
              e.created_at,
              (
                SELECT COUNT(*)
                FROM candidates AS c
                WHERE c.election_id = e.id
              ) AS candidate_count,
              (
                SELECT COUNT(*)
                FROM ballots AS b
                WHERE b.election_id = e.id
              ) AS ballot_count
            FROM elections AS e
            ORDER BY e.id DESC
          `)
          .all();

        return res.json(elections);
      } catch (err) {
        console.error(
          'administrator elections list error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );

  const createElectionTransaction = db.transaction(
    ({ title, state, constituency, adminId, adminRole }) => {
      const duplicate = db
        .prepare(`
          SELECT id
          FROM elections
          WHERE
            LOWER(TRIM(title)) = LOWER(TRIM(?))
            AND LOWER(TRIM(constituency)) =
                LOWER(TRIM(?))
            AND LOWER(TRIM(state)) = LOWER(TRIM(?))
            AND status != 'CLOSED'
        `)
        .get(title, constituency, state);

      if (duplicate) {
        return {
          errorStatus: 409,
          errorMessage:
            'A non-closed election with this title and constituency already exists.',
        };
      }

      const result = db
        .prepare(`
          INSERT INTO elections (
            title,
            state,
            constituency,
            status
          )
          VALUES (?, ?, ?, 'UPCOMING')
        `)
        .run(title, state, constituency);

      const election = db
        .prepare(`
          SELECT
            id,
            title,
            state,
            constituency,
            status,
            created_at
          FROM elections
          WHERE id = ?
        `)
        .get(Number(result.lastInsertRowid));

      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'ELECTION_CREATED',
        resourceType: 'ELECTION',
        resourceId: election.id,
        outcome: 'SUCCESS',
        details: {
          title: election.title,
          state: election.state,
          constituency: election.constituency,
          status: election.status,
        },
      });

      return { election };
    }
  );

  // POST /api/admin/elections
  router.post(
    '/elections',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      const validation =
        createElectionSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const result =
          createElectionTransaction.immediate({
            title: validation.data.title,
            state: validation.data.state,
            constituency:
              validation.data.constituency,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });

        if (result.errorStatus) {
          return res
            .status(result.errorStatus)
            .json({
              error: result.errorMessage,
            });
        }

        return res.status(201).json({
          message:
            'Election created successfully.',
          election: result.election,
        });
      } catch (err) {
        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Election service is temporarily busy. Please try again.',
          });
        }

        console.error(
          'administrator election creation error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );

  // GET /api/admin/elections/:electionId/candidates
  router.get(
    '/elections/:electionId/candidates',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    (req, res) => {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          error: 'Invalid election ID.',
        });
      }

      try {
        const election = db
          .prepare(`
            SELECT
              id,
              title,
              state,
              constituency,
              status
            FROM elections
            WHERE id = ?
          `)
          .get(electionId);

        if (!election) {
          return res.status(404).json({
            error: 'Election not found.',
          });
        }

        const candidates = db
          .prepare(`
            SELECT
              id,
              election_id,
              name,
              party
            FROM candidates
            WHERE election_id = ?
            ORDER BY id
          `)
          .all(electionId);

        return res.json({
          election,
          candidates: candidates.map(c => ({ ...c, profile: candidateProfile(db, c.id, true) })),
        });
      } catch (err) {
        console.error(
          'administrator candidates list error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );

  const createCandidateTransaction = db.transaction(
    ({
      electionId,
      name,
      party,
      adminId,
      adminRole,
    }) => {
      const election = db
        .prepare(`
          SELECT
            id,
            title,
            state,
            constituency,
            status
          FROM elections
          WHERE id = ?
        `)
        .get(electionId);

      if (!election) {
        return {
          errorStatus: 404,
          errorMessage: 'Election not found.',
        };
      }

      if (election.status !== 'UPCOMING') {
        return {
          errorStatus: 409,
          errorMessage:
            'Candidates can only be added while an election is UPCOMING.',
        };
      }

      const duplicateCandidate = db
        .prepare(`
          SELECT id
          FROM candidates
          WHERE
            election_id = ?
            AND LOWER(TRIM(name)) =
                LOWER(TRIM(?))
            AND LOWER(TRIM(party)) =
                LOWER(TRIM(?))
        `)
        .get(electionId, name, party);

      if (duplicateCandidate) {
        return {
          errorStatus: 409,
          errorMessage:
            'This candidate is already registered for the election.',
        };
      }

      const candidateCount = db
        .prepare(`
          SELECT COUNT(*) AS count
          FROM candidates
          WHERE election_id = ?
        `)
        .get(electionId).count;

      if (candidateCount >= 50) {
        return {
          errorStatus: 409,
          errorMessage:
            'This election has reached the maximum of 50 candidates.',
        };
      }

      const result = db
        .prepare(`
          INSERT INTO candidates (
            election_id,
            name,
            party
          )
          VALUES (?, ?, ?)
        `)
        .run(electionId, name, party);

      const candidate = {
        id: Number(result.lastInsertRowid),
        election_id: electionId,
        name,
        party,
      };

      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'CANDIDATE_CREATED',
        resourceType: 'CANDIDATE',
        resourceId: candidate.id,
        outcome: 'SUCCESS',
        details: {
          election_id: electionId,
          candidate_name: name,
          party,
        },
      });

      return { candidate };
    }
  );

  // POST /api/admin/elections/:electionId/candidates
  router.post(
    '/elections/:electionId/candidates',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          error: 'Invalid election ID.',
        });
      }

      const validation =
        createCandidateSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const result =
          createCandidateTransaction.immediate({
            electionId,
            name: validation.data.name,
            party: validation.data.party,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });

        if (result.errorStatus) {
          return res
            .status(result.errorStatus)
            .json({
              error: result.errorMessage,
            });
        }

        return res.status(201).json({
          message:
            'Candidate added successfully.',
          candidate: result.candidate,
        });
      } catch (err) {
        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Election service is temporarily busy. Please try again.',
          });
        }

        console.error(
          'administrator candidate creation error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );

  const updateElectionStatus = db.transaction(
    ({
      electionId,
      requestedStatus,
      adminId,
      adminRole,
    }) => {
      const election = db
        .prepare(`
          SELECT
            id,
            title,
            state,
            constituency,
            status
          FROM elections
          WHERE id = ?
        `)
        .get(electionId);

      if (!election) {
        return {
          errorStatus: 404,
          errorMessage: 'Election not found.',
        };
      }

      const allowedTargets =
        allowedStatusTransitions[election.status];

      if (
        !allowedTargets ||
        !allowedTargets.has(requestedStatus)
      ) {
        return {
          errorStatus: 409,
          errorMessage:
            `Election status cannot change from ${election.status} to ${requestedStatus}.`,
        };
      }

      if (requestedStatus === 'ACTIVE') {
        if (!stateSchema.safeParse(election.state).success) return { errorStatus: 409, errorMessage: 'Set the election state before activation.' };
        if (!profilesReady(db, electionId)) return { errorStatus: 409, errorMessage: 'Save a profile for every candidate. Mark fictional profiles as Demo, or complete a manual evidence review for declared profiles.' };
        const candidateCount = db
          .prepare(`
            SELECT COUNT(*) AS count
            FROM candidates
            WHERE election_id = ?
          `)
          .get(electionId).count;

        if (candidateCount < 2) {
          return {
            errorStatus: 409,
            errorMessage:
              'At least two candidates are required before activating an election.',
          };
        }
      }

      if (requestedStatus === 'CLOSED') {
        const integrity =
          verifyBallotChain(db);

        if (!integrity.valid) {
          return {
            errorStatus: 409,
            errorMessage:
              'Election cannot be closed because ballot-chain integrity verification failed.',
          };
        }
      }

      const updateResult = db
        .prepare(`
          UPDATE elections
          SET status = ?
          WHERE id = ? AND status = ?
        `)
        .run(
          requestedStatus,
          electionId,
          election.status
        );

      if (updateResult.changes !== 1) {
        return {
          errorStatus: 409,
          errorMessage:
            'Election status changed concurrently. Please try again.',
        };
      }

      appendAdminAuditEntry({
        adminId,
        adminRole,
        action: 'ELECTION_STATUS_CHANGED',
        resourceType: 'ELECTION',
        resourceId: electionId,
        outcome: 'SUCCESS',
        details: {
          title: election.title,
          previous_status: election.status,
          new_status: requestedStatus,
        },
      });

      return {
        election: {
          ...election,
          status: requestedStatus,
        },
      };
    }
  );

  // PATCH /api/admin/elections/:electionId/status
  router.patch(
    '/elections/:electionId/status',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          error: 'Invalid election ID.',
        });
      }

      const validation =
        electionStatusSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const result =
          updateElectionStatus.immediate({
            electionId,
            requestedStatus:
              validation.data.status,
            adminId: req.administrator.id,
            adminRole: req.administrator.role,
          });

        if (result.errorStatus) {
          return res
            .status(result.errorStatus)
            .json({
              error: result.errorMessage,
            });
        }

        return res.json({
          message:
            'Election status updated successfully.',
          election: result.election,
        });
      } catch (err) {
        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Election service is temporarily busy. Please try again.',
          });
        }

        console.error(
          'election status update error:',
          err
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    }
  );


  function maskVerificationPhone(value) {
    if (!value) {
      return 'Not recorded';
    }

    const phone = String(value);
    const visible = phone.slice(-4);
    return '+' + '*'.repeat(
      Math.max(0, phone.length - 5)
    ) + visible;
  }

  function maskVerificationEmail(value) {
    if (!value || !String(value).includes('@')) {
      return 'Not provided';
    }

    const [localPart, domain] = String(value).split('@');
    return localPart.slice(0, 1) + '*****@' + domain;
  }

  const saveIdentityReference = db.transaction(({
    eligibleVoterId,
    modelId,
    embeddings,
    adminId,
    adminRole,
  }) => {
    const result = identityReferenceService.setIdentityReference({
      eligibleVoterId,
      modelId,
      embeddings,
      administratorId: adminId,
    });

    const linked = db.prepare('SELECT claimed_by_voter_id AS id FROM eligible_voters WHERE id = ?').get(eligibleVoterId);
    if (linked?.id) {
      db.prepare('DELETE FROM voter_face_enrollments WHERE voter_id = ?').run(linked.id);
      db.prepare('UPDATE voter_vote_authorizations SET used_at = ? WHERE voter_id = ? AND used_at IS NULL').run(Date.now(), linked.id);
    }
    appendAdminAuditEntry({
      adminId,
      adminRole,
      action: result.replaced
        ? 'ELIGIBLE_VOTER_IDENTITY_REFERENCE_REPLACED'
        : 'ELIGIBLE_VOTER_IDENTITY_REFERENCE_SET',
      resourceType: 'ELIGIBLE_VOTER_IDENTITY_REFERENCE',
      resourceId: eligibleVoterId,
      outcome: 'SUCCESS',
      details: {
        voter_id: result.reference.voter_id,
        model_id: result.reference.model_id,
        embedding_dimensions:
          result.reference.embedding_dimensions,
      },
    });

    return result;
  });

  // POST /api/admin/eligible-voters/:registryId/identity-reference
  // The browser extracts the face descriptor locally. Raw photographs
  // are never accepted or retained by this endpoint.
  router.post(
    '/eligible-voters/:registryId/identity-reference',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const eligibleVoterId = parsePositiveId(req.params.registryId);
      if (eligibleVoterId === null) {
        return res.status(400).json({
          error: 'Invalid eligible-voter registry ID.',
        });
      }

      const validation = identityReferenceUploadSchema.safeParse(req.body);
      if (!validation.success) {
        return sendValidationError(res, validation.error);
      }

      try {
        const result = saveIdentityReference.immediate({
          eligibleVoterId,
          modelId: validation.data.model_id,
          embeddings: validation.data.embeddings,
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
        });

        return res.status(result.replaced ? 200 : 201).json({
          message: result.replaced
            ? 'Identity reference replaced. Fresh face enrolment is required.'
            : 'Identity reference stored securely.',
          raw_photo_stored: false,
          identity_reference: result.reference,
        });
      } catch (err) {
        if (err instanceof IdentityReferenceError) {
          return res.status(err.statusCode).json({
            error: err.message,
          });
        }

        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Identity-reference service is temporarily busy. Please try again.',
          });
        }

        console.error('identity-reference storage error:', err);
        return res.status(500).json({
          error: 'Unable to store the identity reference.',
        });
      }
    }
  );
// Audited recovery only resets enrolment; matching and voting gates still apply.
  router.post('/eligible-voters/:registryId/face-recovery', authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'), (req, res) => {
      const id = parsePositiveId(req.params.registryId);
      const parsed = z.object({ reason: z.string().trim().min(15).max(500), identity_reviewed: z.literal(true) }).strict().safeParse(req.body);
      if (id === null || !parsed.success) return res.status(400).json({ error: 'A reviewed identity and a review reason (15–500 characters) are required.' });
      try {
        db.transaction(() => {
          const row = db.prepare('SELECT claimed_by_voter_id AS id, eligibility_status, identity_reference_status FROM eligible_voters WHERE id = ?').get(id);
          if (!row?.id || row.eligibility_status !== 'ELIGIBLE' || row.identity_reference_status !== 'VERIFIED') throw new IdentityReferenceError(409, 'An eligible, registered voter with an approved identity reference is required.');
          db.prepare('DELETE FROM voter_face_enrollments WHERE voter_id = ?').run(row.id);
          db.prepare('UPDATE voter_vote_authorizations SET used_at = ? WHERE voter_id = ? AND used_at IS NULL').run(Date.now(), row.id);
          appendAdminAuditEntry({ adminId: req.administrator.id, adminRole: req.administrator.role,
            action: 'FACE_ENROLMENT_RESET_AFTER_IDENTITY_REVIEW', resourceType: 'ELIGIBLE_VOTER', resourceId: id,
            outcome: 'SUCCESS', details: { reason: parsed.data.reason, identity_reviewed: true } });
        }).immediate();
        res.set('Cache-Control', 'no-store');
        return res.json({ message: 'Review recorded. The voter must complete fresh face enrolment; voting permission has not been granted.' });
      } catch (error) {
        if (error instanceof IdentityReferenceError) return res.status(error.statusCode).json({ error: error.message });
        console.error('face recovery error:', error);
        return res.status(500).json({ error: 'Unable to reset enrolment.' });
      }
    });

// GET /api/admin/eligible-voters
router.get(
  '/eligible-voters',
  authenticateAdministrator,
  requireAdministratorRole('ELECTION_ADMIN'),
  (req, res) => {
    res.set('Cache-Control', 'no-store');

    const validation =
      eligibleVoterListQuerySchema.safeParse(req.query);

    if (!validation.success) {
      return sendValidationError(
        res,
        validation.error
      );
    }

    try {
      const { status, q } = validation.data;
      const searchPattern = `%${q}%`;

      const overviewRow = db.prepare(`
        SELECT
          COUNT(*) AS total,

          SUM(
            CASE WHEN eligibility_status = 'ELIGIBLE'
            THEN 1 ELSE 0 END
          ) AS eligible,

          SUM(
            CASE WHEN eligibility_status = 'SUSPENDED'
            THEN 1 ELSE 0 END
          ) AS suspended,

          SUM(
            CASE WHEN eligibility_status = 'REVOKED'
            THEN 1 ELSE 0 END
          ) AS revoked,

          SUM(
            CASE WHEN claimed_by_voter_id IS NOT NULL
            THEN 1 ELSE 0 END
          ) AS claimed,

          SUM(
            CASE WHEN claimed_by_voter_id IS NULL
            THEN 1 ELSE 0 END
          ) AS unclaimed
        FROM eligible_voters
      `).get();

      const rows = db.prepare(`
        SELECT
          registry.id,
          registry.voter_id,
          registry.full_name,
          registry.date_of_birth,
          registry.state,
          registry.constituency,
          registry.eligibility_status,
          registry.identity_reference_status,
          registry.claimed_by_voter_id,
          registry.claimed_at,
          registry.created_at,
          registry.updated_at,
          verification.status
            AS account_verification_status
        FROM eligible_voters AS registry

        LEFT JOIN voter_verifications AS verification
          ON verification.voter_id =
             registry.claimed_by_voter_id

        WHERE
          (
            ? = 'ALL' OR
            registry.eligibility_status = ?
          )
          AND
          (
            ? = '' OR
            registry.voter_id LIKE ?
              COLLATE NOCASE OR
            registry.full_name LIKE ?
              COLLATE NOCASE OR
            registry.constituency LIKE ?
              COLLATE NOCASE
          )

        ORDER BY registry.id DESC
        LIMIT 100
      `).all(
        status,
        status,
        q,
        searchPattern,
        searchPattern,
        searchPattern
      );

      return res.json({
        overview: {
          total: Number(overviewRow.total || 0),
          eligible: Number(overviewRow.eligible || 0),
          suspended: Number(
            overviewRow.suspended || 0
          ),
          revoked: Number(overviewRow.revoked || 0),
          claimed: Number(overviewRow.claimed || 0),
          unclaimed: Number(
            overviewRow.unclaimed || 0
          ),
        },

        eligible_voters: rows,
      });
    } catch (err) {
      console.error(
        'eligible-voter registry list error:',
        err
      );

      return res.status(500).json({
        error:
          'Unable to load the eligible-voter registry.',
      });
    }
  }
);

  const addEligibleVoter = db.transaction(({
    voterId,
    fullName,
    dateOfBirth,
    state,
    constituency,
    adminId,
    adminRole,
  }) => {
    const result = db.prepare(`
      INSERT INTO eligible_voters (
        voter_id,
        full_name,
        date_of_birth,
        state,
        constituency,
        eligibility_status,
        identity_reference_status,
        created_by
      )
      VALUES (?, ?, ?, ?, ?, 'ELIGIBLE', 'NOT_UPLOADED', ?)
    `).run(
      voterId,
      fullName,
      dateOfBirth,
      state,
      constituency,
      adminId
    );

    const registryId = Number(result.lastInsertRowid);

    appendAdminAuditEntry({
      adminId,
      adminRole,
      action: 'ELIGIBLE_VOTER_ADDED',
      resourceType: 'ELIGIBLE_VOTER',
      resourceId: registryId,
      outcome: 'SUCCESS',
      details: {
        voter_id: voterId,
        state,
        constituency,
        eligibility_status: 'ELIGIBLE',
      },
    });

    return db.prepare(`
      SELECT
        id,
        voter_id,
        full_name,
        date_of_birth,
        state,
        constituency,
        eligibility_status,
        identity_reference_status,
        claimed_by_voter_id,
        claimed_at,
        created_at,
        updated_at
      FROM eligible_voters
      WHERE id = ?
    `).get(registryId);
  });

  // POST /api/admin/eligible-voters
  router.post(
    '/eligible-voters',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const validation =
        createEligibleVoterSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const value = validation.data;

        const eligibleVoter = addEligibleVoter.immediate({
          voterId: value.voter_id,
          fullName: value.full_name,
          dateOfBirth: value.date_of_birth,
          state: value.state,
          constituency: value.constituency,
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
        });

        return res.status(201).json({
          message: 'Eligible voter added successfully.',
          eligible_voter: eligibleVoter,
        });
      } catch (err) {
        if (
          err?.code === 'SQLITE_CONSTRAINT_UNIQUE'
        ) {
          return res.status(409).json({
            error:
              'This Voter ID already exists in the eligible-voter registry.',
          });
        }

        if (err?.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Eligible-voter service is temporarily busy. Please try again.',
          });
        }

        console.error(
          'eligible-voter registry create error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to add the eligible voter.',
        });
      }
    }
  );
  // GET /api/admin/voters/verification
  // Identity data is available only to an election administrator.
  // This query never joins ballots or candidate selections.
  router.get(
    '/voters/verification',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const validation = verificationListQuerySchema.safeParse(
        req.query
      );

      if (!validation.success) {
        return sendValidationError(res, validation.error);
      }

      try {
        const status = validation.data.status;
        const search = validation.data.q;
        const pattern = '%' + search + '%';

        const overviewRow = db
          .prepare(`
            SELECT
              COUNT(*) AS total,
              SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END)
                AS pending,
              SUM(CASE WHEN status = 'VERIFIED' THEN 1 ELSE 0 END)
                AS verified,
              SUM(CASE WHEN status = 'REJECTED' THEN 1 ELSE 0 END)
                AS rejected
            FROM voter_verifications
          `)
          .get();

        const rows = db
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
              voter.created_at,
              verification.status AS verification_status,
              verification.reviewed_at,
              verification.decision_reason,
              reviewer.full_name AS reviewer_name
            FROM voter_verifications AS verification
            INNER JOIN voters AS voter
              ON voter.id = verification.voter_id
            LEFT JOIN administrators AS reviewer
              ON reviewer.id = verification.reviewed_by
            WHERE
              (? = 'ALL' OR verification.status = ?)
              AND (
                ? = '' OR
                voter.full_name LIKE ? COLLATE NOCASE OR
                voter.voter_id LIKE ? COLLATE NOCASE OR
                voter.constituency LIKE ? COLLATE NOCASE
              )
            ORDER BY
              CASE verification.status
                WHEN 'PENDING' THEN 0
                WHEN 'REJECTED' THEN 1
                ELSE 2
              END,
              voter.id DESC
            LIMIT 100
          `)
          .all(
            status,
            status,
            search,
            pattern,
            pattern,
            pattern
          );

        return res.json({
          overview: {
            total: Number(overviewRow.total || 0),
            pending: Number(overviewRow.pending || 0),
            verified: Number(overviewRow.verified || 0),
            rejected: Number(overviewRow.rejected || 0),
          },
          voters: rows.map((row) => ({
            id: row.id,
            full_name: row.full_name,
            voter_id: row.voter_id,
            date_of_birth: row.date_of_birth,
            state: row.state,
            constituency: row.constituency,
            masked_phone: maskVerificationPhone(row.phone_e164),
            masked_email: maskVerificationEmail(row.email),
            verification_status: row.verification_status,
            reviewed_at: row.reviewed_at,
            decision_reason: row.decision_reason,
            reviewer_name: row.reviewer_name,
            created_at: row.created_at,
          })),
        });
      } catch (err) {
        console.error('administrator voter verification list error:', err);

        return res.status(500).json({
          error: 'Unable to load voter verification records.',
        });
      }
    }
  );

  const updateVoterVerification = db.transaction(({
    voterId,
    requestedStatus,
    reasonCode,
    adminId,
    adminRole,
  }) => {
    const current = db
      .prepare(`
        SELECT
          voter.id,
          verification.status
        FROM voters AS voter
        INNER JOIN voter_verifications AS verification
          ON verification.voter_id = voter.id
        WHERE voter.id = ?
      `)
      .get(voterId);

    if (!current) {
      return {
        errorStatus: 404,
        errorMessage: 'Voter verification record not found.',
      };
    }

    if (current.status === requestedStatus) {
      return {
        errorStatus: 409,
        errorMessage:
          'The voter already has the requested verification status.',
      };
    }

    if (
      current.status === 'VERIFIED' &&
      requestedStatus === 'REJECTED'
    ) {
      const participation = db
        .prepare(`
          SELECT 1
          FROM voter_election_participation
          WHERE voter_id = ?
          LIMIT 1
        `)
        .get(voterId);

      if (participation) {
        return {
          errorStatus: 409,
          errorMessage:
            'A voter who already participated cannot be rejected.',
        };
      }
    }

    const reviewedAt = new Date().toISOString();

    const result = db
      .prepare(`
        UPDATE voter_verifications
        SET
          status = ?,
          reviewed_by = ?,
          reviewed_at = ?,
          decision_reason = ?
        WHERE voter_id = ? AND status = ?
      `)
      .run(
        requestedStatus,
        adminId,
        reviewedAt,
        reasonCode,
        voterId,
        current.status
      );

    if (result.changes !== 1) {
      return {
        errorStatus: 409,
        errorMessage:
          'Verification status changed concurrently. Please refresh.',
      };
    }

    appendAdminAuditEntry({
      adminId,
      adminRole,
      action: 'VOTER_VERIFICATION_CHANGED',
      resourceType: 'VERIFICATION',
      resourceId: null,
      outcome: 'SUCCESS',
      details: {
        previous_status: current.status,
        new_status: requestedStatus,
        reason_code: reasonCode,
      },
    });

    return {
      verification: {
        status: requestedStatus,
        reviewed_at: reviewedAt,
        decision_reason: reasonCode,
      },
    };
  });

  // PATCH /api/admin/voters/:voterId/verification
  router.patch(
    '/voters/:voterId/verification',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    (req, res) => {
      res.set('Cache-Control', 'no-store');

      const voterId = parsePositiveId(req.params.voterId);

      if (voterId === null) {
        return res.status(400).json({
          error: 'Invalid voter record ID.',
        });
      }

      const validation = verificationDecisionSchema.safeParse(req.body);

      if (!validation.success) {
        return sendValidationError(res, validation.error);
      }

      try {
        const result = updateVoterVerification.immediate({
          voterId,
          requestedStatus: validation.data.status,
          reasonCode: validation.data.reason_code,
          adminId: req.administrator.id,
          adminRole: req.administrator.role,
        });

        if (result.errorStatus) {
          return res.status(result.errorStatus).json({
            error: result.errorMessage,
          });
        }

        return res.json({
          message: 'Voter verification status updated.',
          verification: result.verification,
        });
      } catch (err) {
        if (err && err.code === 'SQLITE_BUSY') {
          return res.status(503).json({
            error:
              'Verification service is temporarily busy. Please try again.',
          });
        }

        console.error('administrator voter verification update error:', err);

        return res.status(500).json({
          error: 'Unable to update voter verification.',
        });
      }
    }
  );

  // GET /api/admin/audit
  // Returns administrator actions only. Passwords, OTPs, tokens,
  // voter identities and ballot choices are never stored here.
  router.get(
    '/audit',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    (req, res) => {
      const validation = auditQuerySchema.safeParse(
        req.query
      );

      if (!validation.success) {
        return sendValidationError(
          res,
          validation.error
        );
      }

      try {
        const limit = validation.data.limit;
        const beforeId =
          validation.data.before_id || null;
        const integrity = verifyAdminAuditChain();

        const total = db
          .prepare(`
            SELECT COUNT(*) AS count
            FROM administrator_audit_log
          `)
          .get();

        const rows = db
          .prepare(`
            SELECT
              log.id,
              log.administrator_id,
              COALESCE(
                administrator.full_name,
                'Unauthenticated request'
              ) AS actor_name,
              log.administrator_role,
              log.action,
              log.resource_type,
              log.resource_id,
              log.outcome,
              log.details_json,
              log.request_id,
              log.previous_hash,
              log.entry_hash,
              log.created_at
            FROM administrator_audit_log AS log
            LEFT JOIN administrators AS administrator
              ON administrator.id = log.administrator_id
            WHERE (? IS NULL OR log.id < ?)
            ORDER BY log.id DESC
            LIMIT ?
          `)
          .all(beforeId, beforeId, limit + 1);

        const hasMore = rows.length > limit;
        const visibleRows = rows.slice(0, limit);
        const entries = visibleRows.map((row) => ({
          id: row.id,
          administrator_id: row.administrator_id,
          actor_name: row.actor_name,
          administrator_role:
            row.administrator_role,
          action: row.action,
          resource_type: row.resource_type,
          resource_id: row.resource_id,
          outcome: row.outcome,
          details: parseAuditDetails(
            row.details_json
          ),
          request_id: row.request_id,
          previous_hash: row.previous_hash,
          entry_hash: row.entry_hash,
          created_at: row.created_at,
        }));

        return res.json({
          generated_at: new Date().toISOString(),
          total_entries: Number(total.count || 0),
          integrity: {
            valid: integrity.valid,
            entries_checked:
              integrity.entriesChecked,
            failed_entry_id:
              integrity.failedEntryId,
            latest_hash: integrity.latestHash,
          },
          has_more: hasMore,
          next_before_id:
            hasMore && entries.length > 0
              ? entries[entries.length - 1].id
              : null,
          entries,
        });
      } catch (err) {
        console.error(
          'administrator audit log error:',
          err
        );

        return res.status(500).json({
          error:
            'Unable to load the administrator audit log.',
        });
      }
    }
  );
  return router;
}


module.exports = {
  createAdminRouter,
};
