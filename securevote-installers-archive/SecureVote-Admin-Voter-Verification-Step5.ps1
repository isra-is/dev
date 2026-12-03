$ErrorActionPreference = 'Stop'

# SecureVote Admin Voter Verification - Step 5 installer
# Adds protected eligibility review and enforces verification before voting.

$backendPath = 'C:\dev\backend'
$frontendPath = 'C:\dev\voting-app'
$dbPath = Join-Path $backendPath 'db.js'
$routesPath = Join-Path $backendPath 'admin_routes.js'
$serverPath = Join-Path $backendPath 'server.js'
$appPath = Join-Path $frontendPath 'App.js'
$adminDashboardPath = Join-Path $frontendPath (
  'src\screens\AdminDashboardScreen.js'
)
$auditScreenPath = Join-Path $frontendPath (
  'src\screens\AdminAuditReportsScreen.js'
)
$voterDashboardPath = Join-Path $frontendPath (
  'src\screens\DashboardScreen.js'
)
$verificationScreenPath = Join-Path $frontendPath (
  'src\screens\AdminVoterVerificationScreen.js'
)
$managementScreenPath = Join-Path $frontendPath (
  'src\screens\AdminElectionManagementScreen.js'
)
$backupRoot = 'C:\dev\securevote-backups'
$backupPath = Join-Path $backupRoot (
  'admin-voter-verification-step5-' +
  (Get-Date -Format 'yyyyMMdd-HHmmss')
)

$expectedServerHash =
  '812e28bd4903d67dcc42487d3821bfd0b57515508ff334c2818a2256bbe0b3fd'
$expectedVoterDashboardHash =
  'bb78cc76bc129b8e32e790fcf75831e8b6f9273506ebbe90007486a408185d8b'

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Content
  )

  $utf8 = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $utf8)
}

function Normalize-Lf {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text
  )

  return [regex]::Replace($Text, "\r\n?", "`n")
}

function Get-TextSha256 {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text
  )

  $sha = [System.Security.Cryptography.SHA256]::Create()

  try {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes(
      (Normalize-Lf $Text)
    )
    $hashBytes = $sha.ComputeHash($bytes)
    $hex = [System.BitConverter]::ToString($hashBytes)
    return ([regex]::Replace($hex, '-', '')).ToLowerInvariant()
  } finally {
    $sha.Dispose()
  }
}

function Replace-Required {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text,

    [Parameter(Mandatory = $true)]
    [string]$OldText,

    [Parameter(Mandatory = $true)]
    [string]$NewText,

    [Parameter(Mandatory = $true)]
    [string]$Label
  )

  $oldNormalized = Normalize-Lf $OldText
  $newNormalized = Normalize-Lf $NewText

  if (-not $Text.Contains($oldNormalized)) {
    throw "Required code marker was not found: $Label"
  }

  return $Text.Replace($oldNormalized, $newNormalized)
}

$requiredPaths = @(
  $dbPath,
  $routesPath,
  $serverPath,
  $appPath,
  $adminDashboardPath,
  $auditScreenPath,
  $voterDashboardPath,
  $managementScreenPath
)

foreach ($requiredPath in $requiredPaths) {
  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required project file was not found: $requiredPath"
  }
}

if (Test-Path -LiteralPath $verificationScreenPath) {
  throw (
    'AdminVoterVerificationScreen.js already exists. ' +
    'Step 5 was stopped to avoid overwriting an existing file.'
  )
}

$dbSource = Normalize-Lf ([System.IO.File]::ReadAllText($dbPath))
$routesSource = Normalize-Lf ([System.IO.File]::ReadAllText($routesPath))
$currentServerSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($serverPath)
)
$appSource = Normalize-Lf ([System.IO.File]::ReadAllText($appPath))
$adminDashboardSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($adminDashboardPath)
)
$auditScreenSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($auditScreenPath)
)
$currentVoterDashboardSource = Normalize-Lf (
  [System.IO.File]::ReadAllText($voterDashboardPath)
)

if (
  $dbSource.Contains('voter_verifications') -or
  $routesSource.Contains("'/voters/verification'") -or
  $currentServerSource.Contains('verification_status') -or
  $appSource.Contains('AdminVoterVerificationScreen')
) {
  throw (
    'Step 5 appears to be fully or partially installed already. ' +
    'No files were changed.'
  )
}

if (
  -not $routesSource.Contains('appendAdminAuditEntry') -or
  -not $appSource.Contains('AdminElectionManagementScreen') -or
  -not $adminDashboardSource.Contains(
    "navigation.navigate('AdminElectionManagement')"
  )
) {
  throw (
    'The verified Step 3 and Step 4 administrator workspaces ' +
    'were not detected. No files were changed.'
  )
}

if ((Get-TextSha256 $currentServerSource) -ne $expectedServerHash) {
  throw (
    'server.js has changed since the supplied copy. ' +
    'Step 5 stopped to protect newer work.'
  )
}

if (
  (Get-TextSha256 $currentVoterDashboardSource) -ne
  $expectedVoterDashboardHash
) {
  throw (
    'DashboardScreen.js has changed since the supplied copy. ' +
    'Step 5 stopped to protect newer work.'
  )
}

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null

foreach ($sourcePath in @(
  $dbPath,
  $routesPath,
  $serverPath,
  $appPath,
  $adminDashboardPath,
  $auditScreenPath,
  $voterDashboardPath
)) {
  Copy-Item -LiteralPath $sourcePath -Destination $backupPath
}

$migrationFunctionSource = @'
function migrateExistingVoterVerificationRecords() {
  const migrationName =
    'voter-verification-existing-accounts-v1';

  const migrateVerification = db.transaction(() => {
    const applied = db
      .prepare(`
        SELECT 1
        FROM schema_migrations
        WHERE name = ?
      `)
      .get(migrationName);

    if (applied) {
      return false;
    }

    db.prepare(`
      INSERT OR IGNORE INTO voter_verifications (
        voter_id,
        status,
        reviewed_by,
        reviewed_at,
        decision_reason,
        created_at
      )
      SELECT
        id,
        'VERIFIED',
        NULL,
        CURRENT_TIMESTAMP,
        'LEGACY_ACCOUNT_MIGRATION',
        created_at
      FROM voters
    `).run();

    db.prepare(`
      INSERT INTO schema_migrations (
        name
      )
      VALUES (?)
    `).run(migrationName);

    return true;
  });

  if (migrateVerification.immediate()) {
    console.log(
      'Grandfathered existing voters as verified; new registrations require review.'
    );
  }
}
'@

$verificationDatabaseSchema = @'
  db.exec(`
CREATE TABLE IF NOT EXISTS schema_migrations (
  name        TEXT PRIMARY KEY,
  applied_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS voter_verifications (
  voter_id          INTEGER PRIMARY KEY,
  status            TEXT NOT NULL DEFAULT 'PENDING'
    CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED')),
  reviewed_by       INTEGER,
  reviewed_at       TEXT,
  decision_reason   TEXT
    CHECK (
      decision_reason IS NULL OR
      length(decision_reason) BETWEEN 3 AND 50
    ),
  created_at        TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CHECK (
    (
      status = 'PENDING' AND
      reviewed_by IS NULL AND
      reviewed_at IS NULL AND
      decision_reason IS NULL
    ) OR
    (
      status IN ('VERIFIED', 'REJECTED') AND
      reviewed_at IS NOT NULL AND
      decision_reason IS NOT NULL
    )
  ),

  FOREIGN KEY (voter_id)
    REFERENCES voters(id)
    ON UPDATE RESTRICT
    ON DELETE CASCADE,

  FOREIGN KEY (reviewed_by)
    REFERENCES administrators(id)
    ON UPDATE RESTRICT
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS
  idx_voter_verifications_status
  ON voter_verifications(status, voter_id DESC);

CREATE TRIGGER IF NOT EXISTS
  initialize_voter_verification
  AFTER INSERT ON voters
BEGIN
  INSERT INTO voter_verifications (
    voter_id,
    status
  )
  VALUES (NEW.id, 'PENDING');
END;
  `);

  // Preserve existing demo voters while requiring review for new accounts.
  migrateExistingVoterVerificationRecords();
'@

$verificationValidationSchemas = @'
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
'@

$verificationEndpointSource = @'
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
'@

$serverSource = @'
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
const {
  createAccessToken,
  authenticateVoter,
} = require('./auth');
const {
  calculateBallotHash,
  verifyBallotChain,
} = require('./ballot_integrity');

const { createAdminRouter } = require('./admin_routes');

const app = express();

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
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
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
    limit: '10kb',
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
      .min(6, 'Voter / EPIC ID is too short.')
      .max(20, 'Voter / EPIC ID is too long.')
      .regex(
        /^[A-Za-z0-9-]+$/,
        'Voter / EPIC ID may contain only letters, numbers and hyphens.'
      )
      .transform((value) =>
        value.toUpperCase()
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
  ({ voterId, electionId, candidateId }) => {
    const voter = db
      .prepare(`
        SELECT
          voter.id,
          voter.constituency,
          verification.status AS verification_status
        FROM voters AS voter
        LEFT JOIN voter_verifications AS verification
          ON verification.voter_id = voter.id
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

    const election = db
      .prepare(`
        SELECT id, title, constituency, status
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
      normalizeConstituency(voter.constituency) !==
      normalizeConstituency(election.constituency)
    ) {
      throw new VotingError(
        403,
        'You are not eligible for this constituency election.'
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

    const statement = db.prepare(`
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

    try {
      const result = statement.run(
        full_name,
        email || null,
        phone_e164,
        voter_id,
        date_of_birth,
        password_hash,
        state,
        constituency
      );

      return res.status(201).json({
        id: result.lastInsertRowid,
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

// GET /api/elections
app.get('/api/elections', (req, res) => {
  try {
    const elections = db
      .prepare(`
        SELECT
          id,
          title,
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
            voter.constituency,
            verification.status AS verification_status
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

      if (voter.verification_status !== 'VERIFIED') {
        return res.status(403).json({
          error:
            'Your voter registration must be verified before viewing candidates.',
        });
      }

      const election = db
        .prepare(`
          SELECT id, title, constituency, status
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
        normalizeConstituency(voter.constituency) !==
        normalizeConstituency(election.constituency)
      ) {
        return res.status(403).json({
          error:
            'You are not eligible for this constituency election.',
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
        candidates,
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

          WHERE
            election.status IN (
              'ACTIVE',
              'CLOSED'
            )
            AND LOWER(TRIM(election.constituency)) =
              LOWER(TRIM(voter.constituency))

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
      if (err instanceof VotingError) {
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
        SELECT id, title, constituency, status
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

// Protected administrator API.
app.use(
  '/api/admin',
  createAdminRouter({
    db,
    verifyBallotChain,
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
'@

$voterDashboardSource = @'
// DashboardScreen.js - SecureVote Election Command Center

import React, { useEffect, useState } from 'react';

import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import AsyncStorage from
  '@react-native-async-storage/async-storage';

import { Ionicons } from '@expo/vector-icons';

const API =
  Platform.OS === 'web'
    ? 'http://localhost:4000'
    : 'http://192.168.1.37:4000';

const colors = {
  background: '#F5F8FD',
  surface: '#FFFFFF',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  text: '#102A43',
  muted: '#62748A',
  border: '#D8E2EF',
  paleBlue: '#EEF5FF',
  paleGreen: '#ECFDF3',
  green: '#16834B',
  paleRed: '#FFF1F0',
  red: '#B42318',
};

function maskPhoneNumber(phoneNumber) {
  if (!phoneNumber) {
    return 'Not available';
  }

  if (phoneNumber.length <= 7) {
    return phoneNumber;
  }

  return (
    phoneNumber.slice(0, 3) +
    '\u2022\u2022\u2022\u2022' +
    phoneNumber.slice(-4)
  );
}

function maskEmail(email) {
  if (!email || !email.includes('@')) {
    return email || 'Not provided';
  }

  const [localPart, domain] = email.split('@');

  return (
    localPart.slice(0, 1) +
    '*****@' +
    domain
  );
}

function formatAsOfDate() {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
  } catch {
    return 'today';
  }
}

function DashboardHeader({ onExit }) {
  return (
    <View style={styles.header}>
      <View style={styles.headerLeft}>
        <Pressable
          style={({ pressed }) => [
            styles.headerIconButton,
            pressed && styles.controlPressed,
          ]}
          onPress={onExit}
          accessibilityRole="button"
          accessibilityLabel="Log out and return to login"
        >
          <Ionicons
            name="arrow-back"
            size={23}
            color={colors.text}
          />
        </Pressable>

        <View style={styles.brandShield}>
          <Ionicons
            name="shield-checkmark"
            size={19}
            color="#FFFFFF"
          />
        </View>

        <Text style={styles.brandName}>
          SecureVote
        </Text>
      </View>

      <View style={styles.headerActions}>
        <Pressable
          style={({ pressed }) => [
            styles.languageButton,
            pressed && styles.controlPressed,
          ]}
          onPress={() =>
            Alert.alert(
              'Choose language',
              'English is currently active. Hindi, Kannada and Urdu will be connected later.'
            )
          }
          accessibilityRole="button"
          accessibilityLabel="Select language"
        >
          <Ionicons
            name="globe-outline"
            size={16}
            color={colors.text}
          />

          <Text style={styles.languageText}>
            English
          </Text>

          <Ionicons
            name="chevron-down"
            size={13}
            color={colors.muted}
          />
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.accessibilityButton,
            pressed && styles.controlPressed,
          ]}
          onPress={() =>
            Alert.alert(
              'Accessibility',
              'Voice guidance, larger text and accessibility settings will be connected here.'
            )
          }
          accessibilityRole="button"
          accessibilityLabel="Accessibility options"
        >
          <Ionicons
            name="accessibility-outline"
            size={22}
            color={colors.text}
          />
        </Pressable>
      </View>
    </View>
  );
}

function JourneyStep({
  number,
  title,
  detail,
  state,
  compact,
}) {
  const complete = state === 'complete';
  const active = state === 'active';

  return (
    <View
      style={[
        styles.journeyStep,
        compact && styles.journeyStepCompact,
      ]}
    >
      <View
        style={[
          styles.stepCircle,
          complete && styles.stepCircleComplete,
          active && styles.stepCircleActive,
        ]}
      >
        {complete ? (
          <Ionicons
            name="checkmark"
            size={18}
            color={colors.green}
          />
        ) : (
          <Text
            style={[
              styles.stepNumber,
              active && styles.stepNumberActive,
            ]}
          >
            {number}
          </Text>
        )}
      </View>

      <View style={styles.stepCopy}>
        <Text
          style={[
            styles.stepTitle,
            active && styles.stepTitleActive,
          ]}
        >
          {title}
        </Text>

        <Text style={styles.stepDetail}>
          {detail}
        </Text>
      </View>
    </View>
  );
}

function VotingJourney({
  compact,
  hasVoted,
  verificationStatus,
}) {
  const verified = verificationStatus === 'VERIFIED';
  const rejected = verificationStatus === 'REJECTED';

  return (
    <View style={styles.journeySection}>
      <Text style={styles.microHeading}>
        YOUR VOTING JOURNEY
      </Text>

      <View
        style={[
          styles.journeyRow,
          compact && styles.journeyRowCompact,
        ]}
      >
        <JourneyStep
          number="1"
          title={
            verified
              ? 'Account verified'
              : rejected
                ? 'Verification rejected'
                : 'Verification pending'
          }
          detail={
            verified
              ? "You're ready to vote"
              : rejected
                ? 'Voting access is blocked'
                : 'Administrator review required'
          }
          state={verified ? 'complete' : 'active'}
          compact={compact}
        />

        <View
          style={[
            styles.journeyLine,
            compact && styles.journeyLineCompact,
          ]}
        />

        <JourneyStep
          number="2"
          title="Choose candidate"
          detail={
            hasVoted
              ? 'Candidate selected'
              : 'Select your preferred candidate'
          }
          state={
            hasVoted
              ? 'complete'
              : verified
                ? 'active'
                : 'pending'
          }
          compact={compact}
        />

        <View
          style={[
            styles.journeyLine,
            compact && styles.journeyLineCompact,
          ]}
        />

        <JourneyStep
          number="3"
          title="Review & vote"
          detail={
            hasVoted
              ? 'Your vote is recorded'
              : 'Review and cast your vote'
          }
          state={
            hasVoted
              ? 'complete'
              : 'pending'
          }
          compact={compact}
        />
      </View>
    </View>
  );
}

function VerificationBanner({ status }) {
  if (status === 'VERIFIED') {
    return null;
  }

  const rejected = status === 'REJECTED';

  return (
    <View
      style={[
        styles.verificationBanner,
        rejected && styles.verificationBannerRejected,
      ]}
      accessibilityRole="alert"
    >
      <View
        style={[
          styles.verificationBannerIcon,
          rejected && styles.verificationBannerIconRejected,
        ]}
      >
        <Ionicons
          name={rejected ? 'close-circle-outline' : 'time-outline'}
          size={22}
          color={rejected ? colors.red : '#B54708'}
        />
      </View>
      <View style={styles.verificationBannerCopy}>
        <Text style={styles.verificationBannerTitle}>
          {rejected
            ? 'Voter verification was not approved'
            : 'Voter verification is pending'}
        </Text>
        <Text style={styles.verificationBannerText}>
          {rejected
            ? 'Voting access is blocked. Contact the election administrator if your registration details need correction.'
            : 'Your account is registered, but an election administrator must verify your eligibility before you can view candidates or vote.'}
        </Text>
      </View>
    </View>
  );
}

function ElectionCard({
  election,
  navigation,
  compact,
  verificationStatus,
}) {
  const hasVoted =
    Boolean(election.has_voted);
  const verified = verificationStatus === 'VERIFIED';
  const votingBlocked = !verified && !hasVoted;

  return (
    <View style={styles.electionCard}>
      <View
        style={[
          styles.electionMain,
          compact && styles.electionMainCompact,
        ]}
      >
        <View
          style={[
            styles.electionArtworkWrap,
            compact &&
              styles.electionArtworkWrapCompact,
          ]}
        >
          <Image
            source={require(
              '../../assets/secure-vote-hero.png'
            )}
            style={styles.electionArtwork}
            resizeMode="contain"
            accessibilityLabel="Secure ballot box illustration"
          />
        </View>

        <View
          style={[
            styles.electionCopy,
            compact && styles.electionCopyCompact,
          ]}
        >
          <View
            style={[
              styles.statusChip,
              votingBlocked && styles.statusChipBlocked,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                votingBlocked && styles.statusTextBlocked,
              ]}
            >
              {hasVoted
                ? 'VOTE RECORDED'
                : votingBlocked
                  ? 'VERIFICATION REQUIRED'
                  : 'ACTIVE'}
            </Text>
          </View>

          <Text style={styles.electionTitle}>
            {election.title}
          </Text>

          <Text style={styles.electionMeta}>
            {election.constituency ||
              'Your constituency'}
          </Text>

          <View style={styles.pollMessage}>
            <Ionicons
              name={
                hasVoted
                  ? 'checkmark-circle-outline'
                  : votingBlocked
                    ? 'lock-closed-outline'
                    : 'time-outline'
              }
              size={19}
              color={
                hasVoted
                  ? '#16834B'
                  : votingBlocked
                    ? '#B54708'
                    : colors.primary
              }
            />

            <View style={styles.pollCopy}>
              <Text style={styles.pollTitle}>
                {hasVoted
                  ? 'Your vote has been securely recorded.'
                  : votingBlocked
                    ? 'Voting remains locked until your eligibility is verified.'
                    : 'Polls are open. Cast your vote before polls close.'}
              </Text>

              <Text style={styles.pollDetail}>
                {hasVoted
                  ? 'Duplicate voting is blocked for this election.'
                  : votingBlocked
                    ? 'An election administrator must complete the review.'
                    : 'Check official announcements for poll closing updates.'}
              </Text>
            </View>
          </View>

          <View style={styles.electionDivider} />

          <Pressable
            style={({ pressed }) => [
              styles.candidateButton,
              hasVoted && {
                backgroundColor: '#16834B',
              },
              votingBlocked && styles.candidateButtonBlocked,
              pressed &&
                !hasVoted &&
                !votingBlocked &&
                styles.candidateButtonPressed,
            ]}
            onPress={() =>
              navigation.navigate('Candidates', {
                election,
              })
            }
            disabled={hasVoted || votingBlocked}
            accessibilityRole="button"
            accessibilityState={{
              disabled: hasVoted || votingBlocked,
            }}
            accessibilityLabel={
              hasVoted
                ? `Vote recorded for ${election.title}`
                : votingBlocked
                  ? 'Verification required before viewing candidates'
                  : `View candidates for ${election.title}`
            }
          >
            <Ionicons
              name={
                hasVoted
                  ? 'checkmark-circle-outline'
                  : votingBlocked
                    ? 'lock-closed-outline'
                    : 'person-circle-outline'
              }
              size={24}
              color="#FFFFFF"
            />

            <Text style={styles.candidateButtonText}>
              {hasVoted
                ? 'Vote recorded'
                : votingBlocked
                  ? 'Verification required'
                  : 'View candidates'}
            </Text>
          </Pressable>
        </View>
      </View>

      <VotingJourney
        compact={compact}
        hasVoted={hasVoted}
        verificationStatus={verificationStatus}
      />
    </View>
  );
}

function LockedResults({
  compact,
  election,
  navigation,
}) {
  const published =
    election?.status === 'CLOSED';

  return (
    <View
      style={[
        styles.resultsCard,
        compact && styles.resultsCardCompact,
      ]}
    >
      <View style={styles.resultsHeading}>
        <View style={styles.resultsIcon}>
          <Ionicons
            name={
              published
                ? 'trophy-outline'
                : 'lock-closed'
            }
            size={21}
            color={colors.primary}
          />
        </View>

        <View>
          <Text style={styles.resultsTitle}>
            Official results
          </Text>

          <Text style={styles.resultsSubtitle}>
            {published
              ? 'Published after ballot verification'
              : 'Available after polls close'}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.resultsDivider,
          compact && styles.resultsDividerCompact,
        ]}
      />

      <Text style={styles.resultsCopy}>
        {published
          ? 'Verified vote totals and the official outcome are now available.'
          : 'Results will be published here once counting is complete.'}
      </Text>

      {published ? (
        <Pressable
          style={[
            styles.lockedChip,
            {
              backgroundColor: colors.primary,
            },
          ]}
          onPress={() =>
            navigation.navigate('Results', {
              election,
            })
          }
          accessibilityRole="button"
          accessibilityLabel={
            `View official results for ${election.title}`
          }
        >
          <Text
            style={[
              styles.lockedChipText,
              { color: '#FFFFFF' },
            ]}
          >
            View results
          </Text>
        </Pressable>
      ) : (
        <View style={styles.lockedChip}>
          <Text style={styles.lockedChipText}>
            Locked
          </Text>
        </View>
      )}
    </View>
  );
}

function ProfileItem({
  icon,
  label,
  value,
  compact,
}) {
  return (
    <View
      style={[
        styles.profileItem,
        compact && styles.profileItemCompact,
      ]}
    >
      <View style={styles.profileIcon}>
        <Ionicons
          name={icon}
          size={19}
          color={colors.text}
        />
      </View>

      <View style={styles.profileCopy}>
        <Text style={styles.profileLabel}>
          {label}
        </Text>

        <Text
          style={styles.profileValue}
          numberOfLines={1}
        >
          {value}
        </Text>
      </View>
    </View>
  );
}

function VoterProfileCard({ voter, compact }) {
  function showAllDetails() {
    Alert.alert(
      'Registered voter details',
      [
        `Full name: ${
          voter.full_name || 'Not available'
        }`,
        `Voter ID: ${
          voter.voter_id || 'Not available'
        }`,
        `Date of birth: ${
          voter.date_of_birth || 'Not available'
        }`,
        `Email: ${
          voter.email || 'Not provided'
        }`,
        `Mobile: ${maskPhoneNumber(
          voter.phone_e164
        )}`,
        `State: ${
          voter.state || 'Not available'
        }`,
        `Constituency: ${
          voter.constituency || 'Not available'
        }`,
        `Verification: ${
          voter.verification_status || 'PENDING'
        }`,
      ].join('\n')
    );
  }

  return (
    <>
      <Text style={styles.microHeading}>
        MY VOTER PROFILE
      </Text>

      <View style={styles.profileCard}>
        <View
          style={[
            styles.profileGrid,
            compact && styles.profileGridCompact,
          ]}
        >
          <ProfileItem
            icon="person-outline"
            label="Email"
            value={maskEmail(voter.email)}
            compact={compact}
          />

          <ProfileItem
            icon="call-outline"
            label="Mobile"
            value={maskPhoneNumber(
              voter.phone_e164
            )}
            compact={compact}
          />

          <ProfileItem
            icon="location-outline"
            label="State"
            value={
              voter.state || 'Not available'
            }
            compact={compact}
          />

          <ProfileItem
            icon="business-outline"
            label="Constituency"
            value={
              voter.constituency ||
              'Not available'
            }
            compact={compact}
          />
        </View>

        <View style={styles.profileDivider} />

        <Pressable
          style={({ pressed }) => [
            styles.detailsButton,
            pressed && styles.controlPressed,
          ]}
          onPress={showAllDetails}
          accessibilityRole="button"
          accessibilityLabel="View all voter details"
        >
          <Text style={styles.detailsButtonText}>
            View all details
          </Text>

          <Ionicons
            name="chevron-forward"
            size={15}
            color={colors.primary}
          />
        </Pressable>
      </View>
    </>
  );
}

export default function DashboardScreen({
  navigation,
}) {
  const { width } = useWindowDimensions();
  const compact = width < 600;

  const [voter, setVoter] = useState(null);
  const [elections, setElections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let screenActive = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const token =
        await AsyncStorage.getItem('token');

      if (!token) {
        navigation.reset({
          index: 0,
          routes: [{ name: 'Login' }],
        });

        return;
      }

      try {
        const profileResponse = await fetch(
          `${API}/api/me`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const profileData =
          await profileResponse.json();

        if (profileResponse.status === 401) {
          await AsyncStorage.multiRemove([
            'token',
            'voter',
          ]);

          navigation.reset({
            index: 0,
            routes: [{ name: 'Login' }],
          });

          return;
        }

        if (!profileResponse.ok) {
          throw new Error(
            profileData.error ||
              'Unable to load voter profile.'
          );
        }

        if (screenActive) {
          setVoter(profileData);

          await AsyncStorage.setItem(
            'voter',
            JSON.stringify(profileData)
          );
        }

        const electionsResponse = await fetch(
          `${API}/api/me/elections`,
          {
            headers: {
              Authorization: `Bearer ${token}`,
            },
          }
        );

        const electionsData =
          await electionsResponse.json();

        if (!electionsResponse.ok) {
          throw new Error(
            electionsData.error ||
              'Unable to load active elections.'
          );
        }

        if (screenActive) {
          setElections(
            Array.isArray(electionsData)
              ? electionsData
              : []
          );
        }
      } catch (requestError) {
        const cachedVoter =
          await AsyncStorage.getItem('voter');

        if (screenActive && cachedVoter) {
          try {
            setVoter(
              JSON.parse(cachedVoter)
            );
          } catch {
            setVoter(null);
          }
        }

        if (screenActive) {
          setError(
            requestError.message ||
              'Unable to load the dashboard.'
          );
        }
      } finally {
        if (screenActive) {
          setLoading(false);
        }
      }
    }

    loadDashboard();

    return () => {
      screenActive = false;
    };
  }, [navigation]);

  async function onLogout() {
    await AsyncStorage.multiRemove([
      'token',
      'voter',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'Login' }],
    });
  }

  if (loading) {
    return (
      <SafeAreaView
        style={styles.loadingContainer}
      >
        <ActivityIndicator
          size="large"
          color={colors.primary}
        />

        <Text style={styles.loadingText}>
          Loading your voter dashboard...
        </Text>
      </SafeAreaView>
    );
  }

  if (!voter) {
    return (
      <SafeAreaView
        style={styles.loadingContainer}
      >
        <Text style={styles.errorTitle}>
          Dashboard unavailable
        </Text>

        <Text style={styles.errorMessage}>
          {error ||
            'Unable to load your voter profile.'}
        </Text>

        <Pressable
          style={styles.returnButton}
          onPress={onLogout}
          accessibilityRole="button"
        >
          <Text style={styles.returnButtonText}>
            Return to login
          </Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        <DashboardHeader onExit={onLogout} />

        <View style={styles.welcomeRow}>
          <Text style={styles.title}>
            Welcome, {voter.full_name || 'Voter'}
          </Text>

          <Ionicons
            name="hand-left-outline"
            size={27}
            color="#F59A3A"
          />
        </View>

        <Text style={styles.subtitle}>
          This is your Election Command Center.
          Manage your voting journey securely.
        </Text>

        {error ? (
          <View
            style={styles.errorBanner}
            accessibilityRole="alert"
          >
            <Ionicons
              name="alert-circle-outline"
              size={19}
              color={colors.red}
            />

            <Text style={styles.errorBannerText}>
              {error}
            </Text>
          </View>
        ) : null}

        <VerificationBanner
          status={voter.verification_status || 'PENDING'}
        />

        {elections.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons
              name="calendar-outline"
              size={27}
              color={colors.primary}
            />

            <Text style={styles.emptyTitle}>
              No active elections
            </Text>

            <Text style={styles.emptyCopy}>
              There are no elections available for
              your constituency right now.
            </Text>
          </View>
        ) : (
          elections.map((election) => (
            <ElectionCard
              key={election.id}
              election={election}
              navigation={navigation}
              compact={compact}
              verificationStatus={
                voter.verification_status || 'PENDING'
              }
            />
          ))
        )}

        <LockedResults
          compact={compact}
          election={
            elections.find(
              (election) =>
                election.status === 'CLOSED'
            ) || elections[0]
          }
          navigation={navigation}
        />

        <VoterProfileCard
          voter={voter}
          compact={compact}
        />

        <Pressable
          style={({ pressed }) => [
            styles.logoutButton,
            pressed &&
              styles.logoutButtonPressed,
          ]}
          onPress={onLogout}
          accessibilityRole="button"
          accessibilityLabel="Log out securely"
        >
          <Ionicons
            name="log-out-outline"
            size={20}
            color={colors.red}
          />

          <Text style={styles.logoutButtonText}>
            Log out securely
          </Text>
        </Pressable>

        <Text style={styles.prototypeNote}>
          Academic prototype - not affiliated with
          the Election Commission of India.
        </Text>

        <Text style={styles.asOfDate}>
          As of {formatAsOfDate()}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },

  content: {
    width: '100%',
    maxWidth: 760,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 26,
  },

  loadingContainer: {
    flex: 1,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },

  loadingText: {
    color: colors.muted,
    fontSize: 14,
    marginTop: 12,
  },

  header: {
    minHeight: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 9,
  },

  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
  },

  headerIconButton: {
    width: 34,
    height: 38,
    justifyContent: 'center',
  },

  brandShield: {
    width: 34,
    height: 39,
    borderRadius: 10,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },

  brandName: {
    color: colors.text,
    fontSize: 19,
    fontWeight: '800',
  },

  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
  },

  languageButton: {
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    marginRight: 8,
  },

  languageText: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '600',
    marginHorizontal: 6,
  },

  accessibilityButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },

  controlPressed: {
    backgroundColor: '#EAF2FF',
  },

  welcomeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },

  title: {
    color: colors.text,
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.45,
    marginRight: 7,
  },

  subtitle: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 3,
    marginBottom: 16,
  },

  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.paleRed,
    borderWidth: 1,
    borderColor: '#FFD1CC',
    borderRadius: 10,
    padding: 11,
    marginBottom: 14,
  },

  errorBannerText: {
    flex: 1,
    color: colors.red,
    fontSize: 12,
    lineHeight: 17,
    marginLeft: 7,
  },

  verificationBanner: {
    marginBottom: 14,
    padding: 13,
    borderWidth: 1,
    borderColor: '#F3C98B',
    borderRadius: 11,
    backgroundColor: '#FFF8E8',
    flexDirection: 'row',
    alignItems: 'center',
  },

  verificationBannerRejected: {
    borderColor: '#FFD1CC',
    backgroundColor: colors.paleRed,
  },

  verificationBannerIcon: {
    width: 39,
    height: 39,
    marginRight: 10,
    borderRadius: 11,
    backgroundColor: '#FFF0D2',
    alignItems: 'center',
    justifyContent: 'center',
  },

  verificationBannerIconRejected: {
    backgroundColor: '#FFE5E2',
  },

  verificationBannerCopy: {
    flex: 1,
  },

  verificationBannerTitle: {
    color: colors.text,
    fontSize: 12,
    fontWeight: '800',
  },

  verificationBannerText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
  },

  electionCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    overflow: 'hidden',
    marginBottom: 14,
  },

  electionMain: {
    flexDirection: 'row',
    alignItems: 'stretch',
    minHeight: 240,
    paddingHorizontal: 18,
    paddingTop: 17,
  },

  electionMainCompact: {
    flexDirection: 'column',
    paddingHorizontal: 15,
  },

  electionArtworkWrap: {
    width: '44%',
    justifyContent: 'center',
    paddingRight: 16,
  },

  electionArtworkWrapCompact: {
    width: '100%',
    height: 185,
    paddingRight: 0,
  },

  electionArtwork: {
    width: '100%',
    height: '100%',
  },

  electionCopy: {
    flex: 1,
    paddingTop: 3,
    paddingBottom: 17,
  },

  electionCopyCompact: {
    paddingTop: 0,
  },

  statusChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.paleGreen,
    borderRadius: 14,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },

  statusText: {
    color: colors.green,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  statusChipBlocked: {
    backgroundColor: '#FFF0D2',
  },

  statusTextBlocked: {
    color: '#B54708',
  },

  electionTitle: {
    color: colors.text,
    fontSize: 27,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 8,
  },

  electionMeta: {
    color: colors.muted,
    fontSize: 14,
    fontWeight: '600',
    marginTop: 3,
  },

  pollMessage: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 15,
  },

  pollCopy: {
    flex: 1,
    marginLeft: 8,
  },

  pollTitle: {
    color: colors.text,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
  },

  pollDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
    marginTop: 2,
  },

  electionDivider: {
    height: 1,
    backgroundColor: '#E7EDF5',
    marginVertical: 13,
  },

  candidateButton: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primary,
    borderRadius: 9,
    paddingHorizontal: 18,
  },

  candidateButtonPressed: {
    backgroundColor: colors.primaryDark,
  },

  candidateButtonBlocked: {
    backgroundColor: '#7F8FA3',
  },

  candidateButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 8,
  },

  journeySection: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingHorizontal: 18,
    paddingTop: 13,
    paddingBottom: 16,
  },

  microHeading: {
    color: '#7A8DA3',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.45,
    marginBottom: 9,
  },

  journeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  journeyRowCompact: {
    flexDirection: 'column',
    alignItems: 'stretch',
  },

  journeyStep: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 0,
  },

  journeyStepCompact: {
    width: '100%',
    minHeight: 48,
  },

  stepCircle: {
    width: 33,
    height: 33,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#F8FAFD',
    alignItems: 'center',
    justifyContent: 'center',
  },

  stepCircleComplete: {
    borderColor: '#42C77A',
    backgroundColor: colors.paleGreen,
  },

  stepCircleActive: {
    borderColor: colors.primary,
    borderWidth: 2,
    backgroundColor: '#FFFFFF',
  },

  stepNumber: {
    color: '#8A9AAF',
    fontSize: 12,
    fontWeight: '800',
  },

  stepNumberActive: {
    color: colors.primary,
  },

  stepCopy: {
    flex: 1,
    minWidth: 0,
    marginLeft: 8,
  },

  stepTitle: {
    color: colors.text,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
  },

  stepTitleActive: {
    color: colors.primary,
  },

  stepDetail: {
    color: colors.muted,
    fontSize: 8,
    lineHeight: 12,
    marginTop: 2,
  },

  journeyLine: {
    width: 33,
    height: 1,
    backgroundColor: '#D5DFEA',
    marginHorizontal: 5,
  },

  journeyLineCompact: {
    width: 1,
    height: 9,
    marginLeft: 16,
    marginVertical: 1,
  },

  resultsCard: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    paddingHorizontal: 17,
    marginBottom: 16,
  },

  resultsCardCompact: {
    flexWrap: 'wrap',
    paddingVertical: 14,
  },

  resultsHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    minWidth: 240,
  },

  resultsIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },

  resultsTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },

  resultsSubtitle: {
    color: colors.muted,
    fontSize: 9,
    marginTop: 3,
  },

  resultsDivider: {
    width: 1,
    height: 43,
    backgroundColor: colors.border,
    marginHorizontal: 18,
  },

  resultsDividerCompact: {
    display: 'none',
  },

  resultsCopy: {
    flex: 1,
    color: colors.muted,
    fontSize: 10,
    lineHeight: 15,
  },

  lockedChip: {
    backgroundColor: colors.paleBlue,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 7,
    marginLeft: 12,
  },

  lockedChipText: {
    color: colors.primary,
    fontSize: 9,
    fontWeight: '800',
  },

  profileCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 13,
    paddingHorizontal: 16,
    paddingTop: 13,
    paddingBottom: 8,
    marginBottom: 14,
  },

  profileGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },

  profileGridCompact: {
    flexWrap: 'wrap',
    alignItems: 'stretch',
  },

  profileItem: {
    flex: 1,
    minWidth: 0,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    borderRightWidth: 1,
    borderRightColor: '#E7EDF5',
  },

  profileItemCompact: {
    flexBasis: '50%',
    maxWidth: '50%',
    borderRightWidth: 0,
    paddingHorizontal: 4,
    marginBottom: 8,
  },

  profileIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F7FC',
    borderWidth: 1,
    borderColor: '#DFE8F3',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },

  profileCopy: {
    flex: 1,
    minWidth: 0,
  },

  profileLabel: {
    color: colors.muted,
    fontSize: 9,
    marginBottom: 3,
  },

  profileValue: {
    color: colors.text,
    fontSize: 10,
    fontWeight: '700',
  },

  profileDivider: {
    height: 1,
    backgroundColor: '#E7EDF5',
    marginTop: 10,
  },

  detailsButton: {
    minHeight: 35,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },

  detailsButtonText: {
    color: colors.primary,
    fontSize: 10,
    fontWeight: '700',
    marginRight: 3,
  },

  logoutButton: {
    minHeight: 47,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1.4,
    borderColor: '#FF776F',
    borderRadius: 9,
  },

  logoutButtonPressed: {
    backgroundColor: colors.paleRed,
  },

  logoutButtonText: {
    color: colors.red,
    fontSize: 14,
    fontWeight: '800',
    marginLeft: 8,
  },

  prototypeNote: {
    color: '#7A8DA3',
    fontSize: 8,
    textAlign: 'center',
    marginTop: 12,
  },

  asOfDate: {
    color: '#7A8DA3',
    fontSize: 8,
    textAlign: 'center',
    marginTop: 4,
  },

  emptyCard: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 15,
    padding: 26,
    marginBottom: 14,
  },

  emptyTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
    marginTop: 9,
  },

  emptyCopy: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 6,
  },

  errorTitle: {
    color: colors.text,
    fontSize: 23,
    fontWeight: '700',
    marginBottom: 10,
  },

  errorMessage: {
    color: colors.muted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
  },

  returnButton: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.primary,
    borderRadius: 10,
    paddingHorizontal: 28,
    marginTop: 16,
  },

  returnButtonText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '800',
  },
});
'@

$verificationScreenSource = @'
// AdminVoterVerificationScreen.js - protected voter verification workspace

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';

const API = Platform.OS === 'web'
  ? 'http://localhost:4000'
  : 'http://192.168.1.37:4000';

const colors = {
  background: '#FFFDF8',
  surface: '#FFFFFF',
  navy: '#102A43',
  muted: '#62748A',
  border: '#D7E1EE',
  primary: '#1769E8',
  primaryDark: '#0F56C6',
  paleBlue: '#EAF2FF',
  green: '#168847',
  paleGreen: '#EFF9F0',
  orange: '#F58A2A',
  paleOrange: '#FFF4E8',
  danger: '#B42318',
  paleRed: '#FFF0EE',
};

const filters = [
  { key: 'ALL', label: 'All voters' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
];

const rejectionReasons = [
  { key: 'IDENTITY_MISMATCH', label: 'Identity mismatch' },
  { key: 'DUPLICATE_REGISTRATION', label: 'Duplicate registration' },
  { key: 'INELIGIBLE_CONSTITUENCY', label: 'Wrong constituency' },
  { key: 'DOCUMENTS_INCOMPLETE', label: 'Details incomplete' },
];

const statusPresentation = {
  PENDING: {
    label: 'PENDING REVIEW',
    color: '#B54708',
    background: colors.paleOrange,
    icon: 'time-outline',
  },
  VERIFIED: {
    label: 'VERIFIED',
    color: colors.green,
    background: colors.paleGreen,
    icon: 'checkmark-circle-outline',
  },
  REJECTED: {
    label: 'REJECTED',
    color: colors.danger,
    background: colors.paleRed,
    icon: 'close-circle-outline',
  },
};

function formatDate(value, includeTime = false) {
  if (!value) {
    return 'Not recorded';
  }

  const normalized = value.includes('T')
    ? value
    : value.replace(' ', 'T') + 'Z';
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(includeTime
      ? { hour: 'numeric', minute: '2-digit' }
      : {}),
  });
}

function calculateAge(dateOfBirth) {
  if (!dateOfBirth) {
    return null;
  }

  const birthDate = new Date(dateOfBirth + 'T00:00:00Z');

  if (Number.isNaN(birthDate.getTime())) {
    return null;
  }

  const today = new Date();
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const monthDifference = today.getUTCMonth() - birthDate.getUTCMonth();

  if (
    monthDifference < 0 ||
    (
      monthDifference === 0 &&
      today.getUTCDate() < birthDate.getUTCDate()
    )
  ) {
    age -= 1;
  }

  return age;
}

function StatusBadge({ status }) {
  const presentation = statusPresentation[status]
    || statusPresentation.PENDING;

  return (
    <View
      style={[
        styles.statusBadge,
        { backgroundColor: presentation.background },
      ]}
    >
      <Ionicons
        name={presentation.icon}
        size={13}
        color={presentation.color}
      />
      <Text
        style={[
          styles.statusBadgeText,
          { color: presentation.color },
        ]}
      >
        {presentation.label}
      </Text>
    </View>
  );
}

function MetricCard({ icon, label, value, tone }) {
  const palette = tone === 'green'
    ? { color: colors.green, background: colors.paleGreen }
    : tone === 'orange'
      ? { color: colors.orange, background: colors.paleOrange }
      : tone === 'red'
        ? { color: colors.danger, background: colors.paleRed }
        : { color: colors.primary, background: colors.paleBlue };

  return (
    <View style={styles.metricCard}>
      <View
        style={[
          styles.metricIcon,
          { backgroundColor: palette.background },
        ]}
      >
        <Ionicons name={icon} size={19} color={palette.color} />
      </View>
      <View>
        <Text style={styles.metricValue}>{value}</Text>
        <Text style={styles.metricLabel}>{label}</Text>
      </View>
    </View>
  );
}

function DetailItem({ icon, label, value, wide }) {
  return (
    <View style={[styles.detailItem, wide && styles.detailItemWide]}>
      <View style={styles.detailIcon}>
        <Ionicons name={icon} size={17} color={colors.primary} />
      </View>
      <View style={styles.detailCopy}>
        <Text style={styles.detailLabel}>{label}</Text>
        <Text style={styles.detailValue}>{value || 'Not recorded'}</Text>
      </View>
    </View>
  );
}

export default function AdminVoterVerificationScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const compact = width < 900;
  const narrow = width < 620;

  const [profile, setProfile] = useState(null);
  const [data, setData] = useState({
    overview: {
      total: 0,
      pending: 0,
      verified: 0,
      rejected: 0,
    },
    voters: [],
  });
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [selectedVoterId, setSelectedVoterId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingDecision, setPendingDecision] = useState('');
  const [rejectionReason, setRejectionReason] = useState(
    'IDENTITY_MISMATCH'
  );

  const selectedVoter = useMemo(
    () => data.voters.find(
      (voter) => voter.id === selectedVoterId
    ) || null,
    [data.voters, selectedVoterId]
  );

  const clearSession = useCallback(async () => {
    await AsyncStorage.multiRemove([
      'adminToken',
      'adminProfile',
    ]);

    navigation.reset({
      index: 0,
      routes: [{ name: 'AdminLogin' }],
    });
  }, [navigation]);

  const authorizedRequest = useCallback(async (
    path,
    options = {}
  ) => {
    const token = await AsyncStorage.getItem('adminToken');

    if (!token) {
      await clearSession();
      throw new Error('Administrator session not found.');
    }

    const response = await fetch(API + path, {
      ...options,
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + token,
        ...(options.body
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(options.headers || {}),
      },
    });

    const body = await response.json().catch(() => ({}));

    if (response.status === 401) {
      await clearSession();
      throw new Error('Your administrator session has expired.');
    }

    if (!response.ok) {
      throw new Error(
        body.error || 'The protected request could not be completed.'
      );
    }

    return body;
  }, [clearSession]);

  const loadVerification = useCallback(async (showRefresh = false) => {
    if (showRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }

    setError('');

    try {
      const query =
        'status=' + encodeURIComponent(filter) +
        '&q=' + encodeURIComponent(search.trim());

      const responses = await Promise.all([
        authorizedRequest('/api/admin/me'),
        authorizedRequest('/api/admin/voters/verification?' + query),
      ]);

      setProfile(responses[0]);
      setData({
        overview: responses[1].overview,
        voters: Array.isArray(responses[1].voters)
          ? responses[1].voters
          : [],
      });

      setSelectedVoterId((currentId) => {
        const exists = responses[1].voters?.some(
          (voter) => voter.id === currentId
        );

        return exists
          ? currentId
          : responses[1].voters?.[0]?.id || null;
      });
    } catch (err) {
      setError(
        err.message === 'Network request failed'
          ? 'Cannot reach the SecureVote backend.'
          : err.message
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [authorizedRequest, filter, search]);

  useEffect(() => {
    const delay = search.trim() ? 350 : 0;
    const timer = setTimeout(() => {
      loadVerification();
    }, delay);

    return () => clearTimeout(timer);
  }, [loadVerification]);

  async function confirmDecision() {
    if (!selectedVoter || !pendingDecision) {
      return;
    }

    const status = pendingDecision;
    const reasonCode = status === 'VERIFIED'
      ? 'ELIGIBILITY_CONFIRMED'
      : rejectionReason;

    setSaving(true);
    setError('');
    setNotice('');

    try {
      await authorizedRequest(
        '/api/admin/voters/' + selectedVoter.id + '/verification',
        {
          method: 'PATCH',
          body: JSON.stringify({
            status,
            reason_code: reasonCode,
          }),
        }
      );

      setPendingDecision('');
      setNotice(
        status === 'VERIFIED'
          ? 'Voter eligibility verified successfully.'
          : 'Voter registration rejected and voting access blocked.'
      );
      await loadVerification(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  function startDecision(status) {
    setPendingDecision(status);
    setError('');
    setNotice('');
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingPage}>
          <View style={styles.loadingIcon}>
            <Ionicons
              name="person-add-outline"
              size={28}
              color={colors.primary}
            />
          </View>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingTitle}>
            Loading voter verification
          </Text>
          <Text style={styles.loadingText}>
            Opening the protected identity-review workspace.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.header}>
        <View style={styles.brand}>
          <View style={styles.brandShield}>
            <Ionicons
              name="shield-checkmark"
              size={20}
              color={colors.primary}
            />
          </View>
          <View>
            <Text style={styles.brandName}>SecureVote</Text>
            <Text style={styles.brandSub}>VOTER VERIFICATION</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          {!narrow && profile && (
            <View style={styles.accountBlock}>
              <Text style={styles.accountName} numberOfLines={1}>
                {profile.full_name || profile.email}
              </Text>
              <Text style={styles.accountRole}>Election Administrator</Text>
            </View>
          )}

          <Pressable
            onPress={() => navigation.navigate('AdminDashboard')}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="arrow-back-outline"
              size={17}
              color={colors.primary}
            />
            {!narrow && (
              <Text style={styles.headerButtonText}>Overview</Text>
            )}
          </Pressable>

          <Pressable
            onPress={clearSession}
            style={({ pressed }) => [
              styles.headerButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons
              name="log-out-outline"
              size={17}
              color={colors.primary}
            />
            {!narrow && (
              <Text style={styles.headerButtonText}>Sign out</Text>
            )}
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.page}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.content}>
          <View style={[
            styles.titleRow,
            narrow && styles.titleRowNarrow,
          ]}>
            <View style={styles.titleCopy}>
              <Text style={styles.pageTitle}>Voter Verification</Text>
              <Text style={styles.pageSubtitle}>
                Review voter eligibility before voting access is granted. Ballot choices never appear in this workspace.
              </Text>
            </View>

            <Pressable
              disabled={refreshing}
              onPress={() => loadVerification(true)}
              style={({ pressed }) => [
                styles.primaryButton,
                (pressed || refreshing) && styles.pressed,
              ]}
            >
              {refreshing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Ionicons name="refresh-outline" size={18} color="#FFFFFF" />
              )}
              <Text style={styles.primaryButtonText}>Refresh</Text>
            </Pressable>
          </View>

          {!!error && (
            <View style={styles.errorBanner}>
              <Ionicons
                name="alert-circle-outline"
                size={20}
                color={colors.danger}
              />
              <Text style={styles.errorText}>{error}</Text>
              <Pressable onPress={() => setError('')}>
                <Text style={styles.dismissError}>Dismiss</Text>
              </Pressable>
            </View>
          )}

          {!!notice && (
            <View style={styles.successBanner}>
              <Ionicons
                name="checkmark-circle-outline"
                size={20}
                color={colors.green}
              />
              <Text style={styles.successText}>{notice}</Text>
              <Pressable onPress={() => setNotice('')}>
                <Text style={styles.dismissSuccess}>Dismiss</Text>
              </Pressable>
            </View>
          )}

          <View style={[
            styles.metrics,
            narrow && styles.metricsNarrow,
          ]}>
            <MetricCard
              icon="people-outline"
              label="Registered voters"
              value={data.overview.total}
            />
            <MetricCard
              icon="time-outline"
              label="Pending review"
              value={data.overview.pending}
              tone="orange"
            />
            <MetricCard
              icon="checkmark-circle-outline"
              label="Verified"
              value={data.overview.verified}
              tone="green"
            />
            <MetricCard
              icon="close-circle-outline"
              label="Rejected"
              value={data.overview.rejected}
              tone="red"
            />
          </View>

          <View style={styles.toolbar}>
            <View style={styles.filters}>
              {filters.map((item) => (
                <Pressable
                  key={item.key}
                  onPress={() => setFilter(item.key)}
                  style={({ pressed }) => [
                    styles.filterButton,
                    filter === item.key && styles.filterButtonActive,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={[
                    styles.filterText,
                    filter === item.key && styles.filterTextActive,
                  ]}>
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={styles.searchBox}>
              <Ionicons
                name="search-outline"
                size={17}
                color={colors.muted}
              />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search name, voter ID, constituency"
                placeholderTextColor="#8A9AB0"
                style={styles.searchInput}
                maxLength={100}
              />
            </View>
          </View>

          <View style={[
            styles.workspace,
            compact && styles.workspaceCompact,
          ]}>
            <View style={[
              styles.voterList,
              compact && styles.voterListCompact,
            ]}>
              <View style={styles.listHeading}>
                <View>
                  <Text style={styles.sectionTitle}>Voter records</Text>
                  <Text style={styles.sectionSubtitle}>
                    Identity details only. No ballot selections.
                  </Text>
                </View>
                <Text style={styles.shownText}>
                  {data.voters.length} shown
                </Text>
              </View>

              {data.voters.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Ionicons
                    name="search-outline"
                    size={26}
                    color={colors.muted}
                  />
                  <Text style={styles.emptyTitle}>No matching voters</Text>
                  <Text style={styles.emptyText}>
                    Change the status filter or search terms.
                  </Text>
                </View>
              ) : data.voters.map((voter) => {
                const selected = voter.id === selectedVoterId;

                return (
                  <Pressable
                    key={voter.id}
                    onPress={() => {
                      setSelectedVoterId(voter.id);
                      setPendingDecision('');
                    }}
                    style={({ pressed }) => [
                      styles.voterRow,
                      selected && styles.voterRowSelected,
                      pressed && styles.pressed,
                    ]}
                  >
                    <View style={styles.voterAvatar}>
                      <Text style={styles.voterAvatarText}>
                        {(voter.full_name || 'V').slice(0, 1).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.voterRowCopy}>
                      <Text style={styles.voterName} numberOfLines={1}>
                        {voter.full_name}
                      </Text>
                      <Text style={styles.voterMeta} numberOfLines={1}>
                        {voter.voter_id} - {voter.constituency}
                      </Text>
                    </View>
                    <StatusBadge status={voter.verification_status} />
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.detailColumn}>
              {!selectedVoter ? (
                <View style={styles.detailEmpty}>
                  <View style={styles.detailEmptyIcon}>
                    <Ionicons
                      name="person-outline"
                      size={29}
                      color={colors.primary}
                    />
                  </View>
                  <Text style={styles.detailEmptyTitle}>Select a voter</Text>
                  <Text style={styles.detailEmptyText}>
                    The protected eligibility record will appear here.
                  </Text>
                </View>
              ) : (
                <View style={styles.detailCard}>
                  <View style={styles.detailHeading}>
                    <View style={styles.detailHeadingCopy}>
                      <Text style={styles.eyebrow}>ELIGIBILITY RECORD</Text>
                      <Text style={styles.detailTitle}>
                        {selectedVoter.full_name}
                      </Text>
                      <Text style={styles.detailSubtitle}>
                        Registered {formatDate(selectedVoter.created_at)}
                      </Text>
                    </View>
                    <StatusBadge status={selectedVoter.verification_status} />
                  </View>

                  <View style={[
                    styles.detailsGrid,
                    narrow && styles.detailsGridNarrow,
                  ]}>
                    <DetailItem
                      icon="card-outline"
                      label="Voter / EPIC ID"
                      value={selectedVoter.voter_id}
                    />
                    <DetailItem
                      icon="calendar-outline"
                      label="Date of birth"
                      value={
                        formatDate(selectedVoter.date_of_birth) +
                        (calculateAge(selectedVoter.date_of_birth) !== null
                          ? ' (' + calculateAge(selectedVoter.date_of_birth) + ' years)'
                          : '')
                      }
                    />
                    <DetailItem
                      icon="map-outline"
                      label="State"
                      value={selectedVoter.state}
                    />
                    <DetailItem
                      icon="location-outline"
                      label="Constituency"
                      value={selectedVoter.constituency}
                    />
                    <DetailItem
                      icon="call-outline"
                      label="Registered mobile"
                      value={selectedVoter.masked_phone}
                    />
                    <DetailItem
                      icon="mail-outline"
                      label="Registered email"
                      value={selectedVoter.masked_email}
                    />
                  </View>

                  {selectedVoter.reviewed_at && (
                    <View style={styles.reviewHistory}>
                      <Ionicons
                        name="document-text-outline"
                        size={18}
                        color={colors.primary}
                      />
                      <View style={styles.reviewHistoryCopy}>
                        <Text style={styles.reviewHistoryTitle}>
                          Last reviewed {formatDate(
                            selectedVoter.reviewed_at,
                            true
                          )}
                        </Text>
                        <Text style={styles.reviewHistoryText}>
                          Reviewer: {selectedVoter.reviewer_name || 'SecureVote migration'}
                          {selectedVoter.decision_reason
                            ? ' - ' + selectedVoter.decision_reason.replace(/_/g, ' ')
                            : ''}
                        </Text>
                      </View>
                    </View>
                  )}

                  <View style={styles.decisionSection}>
                    <Text style={styles.decisionTitle}>Verification decision</Text>
                    <Text style={styles.decisionText}>
                      Verify only after confirming the voter ID, age, state, and constituency. The decision is permanently audited.
                    </Text>

                    <View style={styles.decisionButtons}>
                      {selectedVoter.verification_status !== 'VERIFIED' && (
                        <Pressable
                          disabled={saving}
                          onPress={() => startDecision('VERIFIED')}
                          style={({ pressed }) => [
                            styles.verifyButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="checkmark-circle-outline"
                            size={18}
                            color="#FFFFFF"
                          />
                          <Text style={styles.decisionButtonText}>
                            Verify voter
                          </Text>
                        </Pressable>
                      )}

                      {selectedVoter.verification_status !== 'REJECTED' && (
                        <Pressable
                          disabled={saving}
                          onPress={() => startDecision('REJECTED')}
                          style={({ pressed }) => [
                            styles.rejectButton,
                            pressed && styles.pressed,
                          ]}
                        >
                          <Ionicons
                            name="close-circle-outline"
                            size={18}
                            color={colors.danger}
                          />
                          <Text style={styles.rejectButtonText}>
                            Reject registration
                          </Text>
                        </Pressable>
                      )}
                    </View>
                  </View>

                  {pendingDecision === 'REJECTED' && (
                    <View style={styles.reasonSection}>
                      <Text style={styles.reasonTitle}>Select rejection reason</Text>
                      <View style={styles.reasonOptions}>
                        {rejectionReasons.map((reason) => (
                          <Pressable
                            key={reason.key}
                            onPress={() => setRejectionReason(reason.key)}
                            style={({ pressed }) => [
                              styles.reasonButton,
                              rejectionReason === reason.key &&
                                styles.reasonButtonActive,
                              pressed && styles.pressed,
                            ]}
                          >
                            <Ionicons
                              name={
                                rejectionReason === reason.key
                                  ? 'radio-button-on'
                                  : 'radio-button-off'
                              }
                              size={16}
                              color={
                                rejectionReason === reason.key
                                  ? colors.danger
                                  : colors.muted
                              }
                            />
                            <Text style={[
                              styles.reasonButtonText,
                              rejectionReason === reason.key &&
                                styles.reasonButtonTextActive,
                            ]}>
                              {reason.label}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  )}

                  {!!pendingDecision && (
                    <View style={
                      pendingDecision === 'VERIFIED'
                        ? styles.confirmGreen
                        : styles.confirmRed
                    }>
                      <View style={styles.confirmCopy}>
                        <Text style={styles.confirmTitle}>
                          Confirm {pendingDecision === 'VERIFIED'
                            ? 'voter verification'
                            : 'registration rejection'}
                        </Text>
                        <Text style={styles.confirmText}>
                          {pendingDecision === 'VERIFIED'
                            ? 'This grants voting access for eligible constituency elections.'
                            : 'This blocks voting access. A voter who already participated cannot be rejected.'}
                        </Text>
                      </View>
                      <View style={styles.confirmActions}>
                        <Pressable
                          disabled={saving}
                          onPress={() => setPendingDecision('')}
                          style={styles.cancelButton}
                        >
                          <Text style={styles.cancelText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          disabled={saving}
                          onPress={confirmDecision}
                          style={({ pressed }) => [
                            styles.confirmButton,
                            pendingDecision === 'VERIFIED'
                              ? styles.confirmButtonGreen
                              : styles.confirmButtonRed,
                            pressed && styles.pressed,
                          ]}
                        >
                          {saving && (
                            <ActivityIndicator color="#FFFFFF" />
                          )}
                          <Text style={styles.confirmButtonText}>
                            Confirm decision
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>

          <View style={styles.privacyNote}>
            <Ionicons
              name="eye-off-outline"
              size={19}
              color={colors.primary}
            />
            <Text style={styles.privacyText}>
              This workspace reads voter identity and eligibility records only. It never queries candidate choices or connects a voter to an anonymous ballot.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    minHeight: 60,
    paddingHorizontal: 22,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 16,
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandShield: {
    width: 38,
    height: 38,
    marginRight: 10,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandName: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  brandSub: {
    marginTop: 1,
    color: colors.muted,
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 1.1,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  accountBlock: {
    maxWidth: 180,
    marginRight: 4,
    alignItems: 'flex-end',
  },
  accountName: {
    color: colors.navy,
    fontSize: 11,
    fontWeight: '900',
  },
  accountRole: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 8,
  },
  headerButton: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#BFD2F2',
    borderRadius: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  headerButtonText: {
    color: colors.primary,
    fontSize: 11,
    fontWeight: '900',
  },
  page: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingVertical: 28,
    alignItems: 'center',
  },
  content: {
    width: '100%',
    maxWidth: 1180,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 18,
  },
  titleRowNarrow: {
    flexDirection: 'column',
  },
  titleCopy: {
    flex: 1,
  },
  pageTitle: {
    color: colors.navy,
    fontSize: 28,
    fontWeight: '900',
  },
  pageSubtitle: {
    maxWidth: 680,
    marginTop: 5,
    color: colors.muted,
    fontSize: 13,
    lineHeight: 20,
  },
  primaryButton: {
    minHeight: 40,
    paddingHorizontal: 17,
    borderRadius: 10,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  errorBanner: {
    marginTop: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#FFC7C2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  errorText: {
    flex: 1,
    color: colors.danger,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissError: {
    color: colors.danger,
    fontSize: 10,
    fontWeight: '900',
  },
  successBanner: {
    marginTop: 18,
    padding: 13,
    borderWidth: 1,
    borderColor: '#B8DFC0',
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  successText: {
    flex: 1,
    color: colors.green,
    fontSize: 11,
    fontWeight: '700',
  },
  dismissSuccess: {
    color: colors.green,
    fontSize: 10,
    fontWeight: '900',
  },
  metrics: {
    marginTop: 18,
    flexDirection: 'row',
    gap: 11,
  },
  metricsNarrow: {
    flexDirection: 'column',
  },
  metricCard: {
    flex: 1,
    minHeight: 76,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  metricIcon: {
    width: 39,
    height: 39,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricValue: {
    color: colors.navy,
    fontSize: 19,
    fontWeight: '900',
  },
  metricLabel: {
    marginTop: 2,
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
  },
  toolbar: {
    marginTop: 18,
    gap: 11,
  },
  filters: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterButton: {
    minHeight: 34,
    paddingHorizontal: 13,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterButtonActive: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  filterText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '900',
  },
  filterTextActive: {
    color: '#FFFFFF',
  },
  searchBox: {
    minHeight: 42,
    maxWidth: 470,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    minHeight: 40,
    color: colors.navy,
    fontSize: 11,
    outlineStyle: 'none',
  },
  workspace: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
  },
  workspaceCompact: {
    flexDirection: 'column',
  },
  voterList: {
    width: 430,
    gap: 8,
  },
  voterListCompact: {
    width: '100%',
  },
  listHeading: {
    marginBottom: 4,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  sectionSubtitle: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 9,
  },
  shownText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '900',
  },
  voterRow: {
    minHeight: 67,
    padding: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 11,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  voterRowSelected: {
    borderColor: colors.primary,
    backgroundColor: '#F7FAFF',
  },
  voterAvatar: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voterAvatarText: {
    color: colors.primary,
    fontSize: 14,
    fontWeight: '900',
  },
  voterRowCopy: {
    flex: 1,
  },
  voterName: {
    color: colors.navy,
    fontSize: 12,
    fontWeight: '900',
  },
  voterMeta: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statusBadgeText: {
    fontSize: 7,
    fontWeight: '900',
    letterSpacing: 0.35,
  },
  detailColumn: {
    flex: 1,
    width: '100%',
  },
  detailCard: {
    padding: 18,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
  },
  detailHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 14,
  },
  detailHeadingCopy: {
    flex: 1,
  },
  eyebrow: {
    color: colors.primary,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  detailTitle: {
    marginTop: 6,
    color: colors.navy,
    fontSize: 22,
    fontWeight: '900',
  },
  detailSubtitle: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  detailsGrid: {
    marginTop: 17,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  detailsGridNarrow: {
    flexDirection: 'column',
  },
  detailItem: {
    width: '48%',
    minHeight: 62,
    padding: 11,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  detailItemWide: {
    width: '100%',
  },
  detailIcon: {
    width: 31,
    height: 31,
    borderRadius: 9,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailCopy: {
    flex: 1,
  },
  detailLabel: {
    color: colors.muted,
    fontSize: 8,
    fontWeight: '800',
  },
  detailValue: {
    marginTop: 3,
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reviewHistory: {
    marginTop: 15,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFD2F2',
    borderRadius: 10,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  reviewHistoryCopy: {
    flex: 1,
  },
  reviewHistoryTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reviewHistoryText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 8,
  },
  decisionSection: {
    marginTop: 17,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  decisionTitle: {
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  decisionText: {
    maxWidth: 590,
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
    lineHeight: 14,
  },
  decisionButtons: {
    marginTop: 12,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  verifyButton: {
    minHeight: 39,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: colors.green,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  decisionButtonText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '900',
  },
  rejectButton: {
    minHeight: 39,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 9,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectButtonText: {
    color: colors.danger,
    fontSize: 10,
    fontWeight: '900',
  },
  reasonSection: {
    marginTop: 14,
    padding: 13,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
  },
  reasonTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  reasonOptions: {
    marginTop: 9,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  reasonButton: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  reasonButtonActive: {
    borderColor: '#F2B8B2',
    backgroundColor: colors.paleRed,
  },
  reasonButtonText: {
    color: colors.muted,
    fontSize: 9,
    fontWeight: '800',
  },
  reasonButtonTextActive: {
    color: colors.danger,
  },
  confirmGreen: {
    marginTop: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: '#98D5A8',
    borderRadius: 10,
    backgroundColor: colors.paleGreen,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  confirmRed: {
    marginTop: 13,
    padding: 13,
    borderWidth: 1,
    borderColor: '#F2B8B2',
    borderRadius: 10,
    backgroundColor: colors.paleRed,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  confirmCopy: {
    flex: 1,
  },
  confirmTitle: {
    color: colors.navy,
    fontSize: 10,
    fontWeight: '900',
  },
  confirmText: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 8,
    lineHeight: 13,
  },
  confirmActions: {
    flexDirection: 'row',
    gap: 7,
  },
  cancelButton: {
    minHeight: 35,
    paddingHorizontal: 11,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    color: colors.navy,
    fontSize: 9,
    fontWeight: '900',
  },
  confirmButton: {
    minHeight: 35,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmButtonGreen: {
    backgroundColor: colors.green,
  },
  confirmButtonRed: {
    backgroundColor: colors.danger,
  },
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '900',
  },
  emptyCard: {
    minHeight: 160,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: {
    marginTop: 8,
    color: colors.navy,
    fontSize: 13,
    fontWeight: '900',
  },
  emptyText: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 9,
  },
  detailEmpty: {
    minHeight: 340,
    padding: 28,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 17,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailEmptyTitle: {
    marginTop: 12,
    color: colors.navy,
    fontSize: 16,
    fontWeight: '900',
  },
  detailEmptyText: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 10,
  },
  privacyNote: {
    marginTop: 18,
    padding: 14,
    borderRadius: 11,
    backgroundColor: colors.paleBlue,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  privacyText: {
    flex: 1,
    color: colors.primaryDark,
    fontSize: 10,
    lineHeight: 16,
  },
  loadingPage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingIcon: {
    width: 58,
    height: 58,
    marginBottom: 16,
    borderRadius: 17,
    backgroundColor: colors.paleBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingTitle: {
    marginTop: 13,
    color: colors.navy,
    fontSize: 17,
    fontWeight: '900',
  },
  loadingText: {
    marginTop: 5,
    color: colors.muted,
    fontSize: 10,
  },
  pressed: {
    opacity: 0.7,
  },
});
'@

$dbSource = Replace-Required `
  -Text $dbSource `
  -OldText 'function initSchema() {' `
  -NewText (
    (Normalize-Lf $migrationFunctionSource) +
    "`n`nfunction initSchema() {"
  ) `
  -Label 'existing voter verification migration function'

$dbSource = Replace-Required `
  -Text $dbSource `
  -OldText (@'
  // Participation proves that a voter participated,
'@
  ) `
  -NewText (
    (Normalize-Lf $verificationDatabaseSchema) +
    "`n`n  // Participation proves that a voter participated,`n"
  ) `
  -Label 'voter verification database schema and migration'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText 'const auditQuerySchema = z' `
  -NewText (
    (Normalize-Lf $verificationValidationSchemas) +
    "`n`nconst auditQuerySchema = z"
  ) `
  -Label 'voter verification validation schemas'

$routesSource = Replace-Required `
  -Text $routesSource `
  -OldText '  // GET /api/admin/audit' `
  -NewText (
    (Normalize-Lf $verificationEndpointSource) +
    "`n`n  // GET /api/admin/audit"
  ) `
  -Label 'protected voter verification endpoints'

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
import AdminElectionManagementScreen from
  './src/screens/AdminElectionManagementScreen';
'@
  ) `
  -NewText (@'
import AdminElectionManagementScreen from
  './src/screens/AdminElectionManagementScreen';

import AdminVoterVerificationScreen from
  './src/screens/AdminVoterVerificationScreen';
'@
  ) `
  -Label 'voter verification screen import'

$appSource = Replace-Required `
  -Text $appSource `
  -OldText (@'
        <Stack.Screen
          name="AdminElectionManagement"
          component={AdminElectionManagementScreen}
          options={{
            headerShown: false,
          }}
        />
'@
  ) `
  -NewText (@'
        <Stack.Screen
          name="AdminElectionManagement"
          component={AdminElectionManagementScreen}
          options={{
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="AdminVoterVerification"
          component={AdminVoterVerificationScreen}
          options={{
            headerShown: false,
          }}
        />
'@
  ) `
  -Label 'voter verification navigation route'

$adminDashboardSource = Replace-Required `
  -Text $adminDashboardSource `
  -OldText (@'
    if (label === 'Audit & Reports') {
      navigation.navigate('AdminAuditReports');
      return;
    }
'@
  ) `
  -NewText (@'
    if (label === 'Voter Verification') {
      navigation.navigate('AdminVoterVerification');
      return;
    }

    if (label === 'Audit & Reports') {
      navigation.navigate('AdminAuditReports');
      return;
    }
'@
  ) `
  -Label 'dashboard voter verification navigation'

$auditScreenSource = Replace-Required `
  -Text $auditScreenSource `
  -OldText (@'
  { key: 'SECURITY', label: 'Integrity checks' },
  { key: 'ELECTION', label: 'Election changes' },
'@
  ) `
  -NewText (@'
  { key: 'SECURITY', label: 'Integrity checks' },
  { key: 'ELECTION', label: 'Election changes' },
  { key: 'VERIFICATION', label: 'Voter verification' },
'@
  ) `
  -Label 'audit voter verification filter'

$auditScreenSource = Replace-Required `
  -Text $auditScreenSource `
  -OldText (@'
    ELECTION_STATUS_CHANGED: {
      label: 'Election status changed',
      icon: 'swap-horizontal-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
'@
  ) `
  -NewText (@'
    ELECTION_STATUS_CHANGED: {
      label: 'Election status changed',
      icon: 'swap-horizontal-outline',
      color: colors.primary,
      background: colors.paleBlue,
    },
    VOTER_VERIFICATION_CHANGED: {
      label: 'Voter verification decision recorded',
      icon: 'person-add-outline',
      color: colors.green,
      background: colors.paleGreen,
    },
'@
  ) `
  -Label 'audit voter verification presentation'

$auditScreenSource = Replace-Required `
  -Text $auditScreenSource `
  -OldText (@'
  if (entry.resource_type === 'CANDIDATE') {
    return 'ELECTION';
  }

  return entry.resource_type;
'@
  ) `
  -NewText (@'
  if (entry.resource_type === 'CANDIDATE') {
    return 'ELECTION';
  }

  if (entry.resource_type === 'VERIFICATION') {
    return 'VERIFICATION';
  }

  return entry.resource_type;
'@
  ) `
  -Label 'audit voter verification category'

try {
  Write-Utf8NoBom -Path $dbPath -Content $dbSource
  Write-Utf8NoBom -Path $routesPath -Content $routesSource
  Write-Utf8NoBom `
    -Path $serverPath `
    -Content (Normalize-Lf $serverSource)
  Write-Utf8NoBom -Path $appPath -Content $appSource
  Write-Utf8NoBom `
    -Path $adminDashboardPath `
    -Content $adminDashboardSource
  Write-Utf8NoBom `
    -Path $auditScreenPath `
    -Content $auditScreenSource
  Write-Utf8NoBom `
    -Path $voterDashboardPath `
    -Content (Normalize-Lf $voterDashboardSource)
  Write-Utf8NoBom `
    -Path $verificationScreenPath `
    -Content (Normalize-Lf $verificationScreenSource)

  Push-Location $backendPath
  try {
    & node --check 'db.js'
    if ($LASTEXITCODE -ne 0) {
      throw 'db.js failed the Node.js syntax check.'
    }

    & node --check 'admin_routes.js'
    if ($LASTEXITCODE -ne 0) {
      throw 'admin_routes.js failed the Node.js syntax check.'
    }

    & node --check 'server.js'
    if ($LASTEXITCODE -ne 0) {
      throw 'server.js failed the Node.js syntax check.'
    }
  } finally {
    Pop-Location
  }

  $checks = [PSCustomObject]@{
    VerificationTable =
      $dbSource.Contains('CREATE TABLE IF NOT EXISTS voter_verifications')
    NewRegistrationsPending =
      $dbSource.Contains('initialize_voter_verification')
    ExistingVotersPreserved =
      $dbSource.Contains('LEGACY_ACCOUNT_MIGRATION')
    ProtectedAdminEndpoints =
      $routesSource.Contains("'/voters/verification'") -and
      $routesSource.Contains("'/voters/:voterId/verification'")
    VotingEligibilityEnforced =
      $serverSource.Contains(
        'Your voter registration must be verified before voting.'
      )
    BallotAnonymityPreserved =
      -not $verificationEndpointSource.Contains('FROM ballots') -and
      -not $verificationEndpointSource.Contains('candidate_id')
    VerificationScreenCreated =
      Test-Path -LiteralPath $verificationScreenPath
    VoterDashboardUpdated =
      $voterDashboardSource.Contains('VerificationBanner')
    AuditIntegration =
      $routesSource.Contains('VOTER_VERIFICATION_CHANGED') -and
      $auditScreenSource.Contains('Voter verification')
    NavigationUpdated =
      $appSource.Contains('AdminVoterVerificationScreen') -and
      $adminDashboardSource.Contains(
        "navigation.navigate('AdminVoterVerification')"
      )
  }

  $checks

  $failed = @(
    $checks.PSObject.Properties |
      Where-Object { $_.Value -ne $true }
  )

  if ($failed.Count -gt 0) {
    throw (
      'One or more Step 5 installation checks failed: ' +
      (($failed.Name) -join ', ')
    )
  }

  Write-Host ''
  Write-Host (
    'SecureVote administrator Voter Verification Step 5 ' +
    'installed successfully.'
  ) -ForegroundColor Green
  Write-Host "Backup created at: $backupPath"
  Write-Host (
    'Restart the backend first, then restart the Expo frontend. ' +
    'Existing voters remain verified; new registrations require review.'
  )
} catch {
  Write-Host ''
  Write-Host (
    'Step 5 installation failed. Restoring the original files...'
  ) -ForegroundColor Red

  foreach ($destinationPath in @(
    $dbPath,
    $routesPath,
    $serverPath,
    $appPath,
    $adminDashboardPath,
    $auditScreenPath,
    $voterDashboardPath
  )) {
    $fileName = Split-Path $destinationPath -Leaf
    Copy-Item `
      -LiteralPath (Join-Path $backupPath $fileName) `
      -Destination $destinationPath `
      -Force
  }

  if (Test-Path -LiteralPath $verificationScreenPath) {
    Remove-Item -LiteralPath $verificationScreenPath -Force
  }

  throw
}
