// auth.js - SecureVote JWT authentication
// Voter and administrator tokens use separate secrets and audiences.

require('dotenv').config({ quiet: true });

const jwt = require('jsonwebtoken');
const { db } = require('./db');
const { validateAdminSession, SESSION_MS } = require('./admin_security_service');

const VOTER_JWT_SECRET = process.env.JWT_SECRET;
const ADMIN_JWT_SECRET = process.env.ADMIN_JWT_SECRET;

const VOTER_JWT_EXPIRES_IN =
  process.env.JWT_EXPIRES_IN || '30m';

const ADMIN_JWT_EXPIRES_IN = Math.floor(SESSION_MS / 1000);

const JWT_ISSUER = 'securevote-api';
const VOTER_AUDIENCE = 'securevote-voter';
const ADMIN_AUDIENCE = 'securevote-administrator';

const ADMIN_ROLES = new Set([
  'ELECTION_ADMIN',
  'AUDITOR',
]);

if (
  !VOTER_JWT_SECRET ||
  VOTER_JWT_SECRET.length < 64
) {
  throw new Error(
    'JWT_SECRET is missing or too short. A minimum of 64 characters is required.'
  );
}

if (
  !ADMIN_JWT_SECRET ||
  ADMIN_JWT_SECRET.length < 64
) {
  throw new Error(
    'ADMIN_JWT_SECRET is missing or too short. A minimum of 64 characters is required.'
  );
}

function extractBearerToken(req) {
  const authorization =
    req.headers.authorization || '';

  const match = authorization.match(
    /^Bearer\s+(\S+)$/i
  );

  return match ? match[1] : null;
}

function hasValidSubject(decoded) {
  return (
    typeof decoded === 'object' &&
    decoded !== null &&
    typeof decoded.sub === 'string' &&
    /^[1-9]\d*$/.test(decoded.sub) &&
    Number.isSafeInteger(Number(decoded.sub))
  );
}

function createAccessToken(voterId) {
  const voter = db.prepare(`
    SELECT session_version
    FROM voters
    WHERE id = ?
  `).get(voterId);

  if (!voter) {
    throw new Error('Cannot create a token for a missing voter.');
  }

  return jwt.sign(
    {
      token_use: 'voter_access',
      session_version: voter.session_version,
    },
    VOTER_JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: VOTER_JWT_EXPIRES_IN,
      issuer: JWT_ISSUER,
      audience: VOTER_AUDIENCE,
      subject: String(voterId),
    }
  );
}

function createAdminAccessToken(adminId, role, sessionId) {
  if (typeof sessionId !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(sessionId)) {
    throw new Error('A verified administrator session is required.');
  }
  if (!ADMIN_ROLES.has(role)) {
    throw new Error(
      'Cannot create an administrator token with an invalid role.'
    );
  }

  return jwt.sign(
    {
      token_use: 'admin_access',
      role,
      sid: sessionId,
    },
    ADMIN_JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: ADMIN_JWT_EXPIRES_IN,
      issuer: JWT_ISSUER,
      audience: ADMIN_AUDIENCE,
      subject: String(adminId),
    }
  );
}

function authenticateVoter(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return res.status(401).json({
      error: 'Authentication required.',
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      VOTER_JWT_SECRET,
      {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: VOTER_AUDIENCE,
      }
    );

    if (
      !hasValidSubject(decoded) ||
      decoded.token_use !== 'voter_access'
    ) {
      return res.status(401).json({
        error: 'Invalid authentication token.',
      });
    }

        const voter = db.prepare(`
      SELECT session_version
      FROM voters
      WHERE id = ?
    `).get(Number(decoded.sub));

    if (
      !voter ||
      !Number.isSafeInteger(decoded.session_version) ||
      decoded.session_version < 0 ||
      decoded.session_version !== voter.session_version
    ) {
      return res.status(401).json({
        error: 'Your session is no longer valid. Please log in again.',
      });
    }

    req.voterId = Number(decoded.sub);

    return next();
  } catch (err) {
    if (
      err &&
      err.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        error:
          'Your session has expired. Please log in again.',
      });
    }

    return res.status(401).json({
      error: 'Invalid authentication token.',
    });
  }
}

function authenticateAdministrator(req, res, next) {
  const token = extractBearerToken(req);

  if (!token) {
    return res.status(401).json({
      error: 'Administrator authentication required.',
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      ADMIN_JWT_SECRET,
      {
        algorithms: ['HS256'],
        issuer: JWT_ISSUER,
        audience: ADMIN_AUDIENCE,
      }
    );

    if (
      !hasValidSubject(decoded) ||
      decoded.token_use !== 'admin_access' ||
      !ADMIN_ROLES.has(decoded.role) ||
      !validateAdminSession(db, decoded)
    ) {
      return res.status(401).json({
        error: 'Invalid administrator token.',
      });
    }

    req.adminId = Number(decoded.sub);
    req.adminRole = decoded.role;
    req.adminSessionId = decoded.sid;

    return next();
  } catch (err) {
    if (
      err &&
      err.name === 'TokenExpiredError'
    ) {
      return res.status(401).json({
        error:
          'Administrator session expired. Please log in again.',
      });
    }

    return res.status(401).json({
      error: 'Invalid administrator token.',
    });
  }
}

module.exports = {
  createAccessToken,
  createAdminAccessToken,
  authenticateVoter,
  authenticateAdministrator,
};