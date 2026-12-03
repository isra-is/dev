'use strict';
const { samplesOf, packAdditionalSamples } = require('./face_sample_policy');

const {
  createDecipheriv,
  createHmac,
  timingSafeEqual,
} = require('node:crypto');

const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const DEFAULT_REFERENCE_MATCH_THRESHOLD = 0.72;

class IdentityReferenceMatchError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'IdentityReferenceMatchError';
    this.statusCode = statusCode;
  }
}

function readEncryptionKey() {
  const configured = process.env.FACE_TEMPLATE_ENCRYPTION_KEY;
  if (
    typeof configured !== 'string' ||
    !/^[0-9a-fA-F]{64}$/.test(configured)
  ) {
    throw new Error(
      'FACE_TEMPLATE_ENCRYPTION_KEY must contain exactly 64 hexadecimal characters.'
    );
  }
  return Buffer.from(configured, 'hex');
}

function readMatchThreshold() {
  const configured = process.env.IDENTITY_REFERENCE_MATCH_THRESHOLD;
  if (configured === undefined || configured === '') {
    return DEFAULT_REFERENCE_MATCH_THRESHOLD;
  }

  const value = Number(configured);
  if (!Number.isFinite(value) || value < 0.5 || value > 0.99) {
    throw new Error(
      'IDENTITY_REFERENCE_MATCH_THRESHOLD must be between 0.5 and 0.99.'
    );
  }
  return value;
}

function normalizeEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new IdentityReferenceMatchError(
      400,
      `The live face descriptor must contain exactly ${FACE_EMBEDDING_DIMENSIONS} values.`
    );
  }

  const values = embedding.map((value) => Number(value));
  if (values.some((value) => !Number.isFinite(value) || Math.abs(value) > 10)) {
    throw new IdentityReferenceMatchError(
      400,
      'The live face descriptor contains an invalid value.'
    );
  }

  const magnitude = Math.sqrt(
    values.reduce((total, value) => total + (value * value), 0)
  );
  if (!Number.isFinite(magnitude) || magnitude < 0.000001) {
    throw new IdentityReferenceMatchError(
      400,
      'The live face descriptor is empty or invalid.'
    );
  }

  return values.map((value) => Number((value / magnitude).toFixed(8)));
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < FACE_EMBEDDING_DIMENSIONS; index += 1) {
    const valueA = Number(a[index]);
    const valueB = Number(b[index]);
    if (!Number.isFinite(valueA) || !Number.isFinite(valueB)) {
      throw new Error('Stored identity reference contains an invalid value.');
    }
    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }

  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  if (!Number.isFinite(denominator) || denominator < 0.000001) {
    throw new Error('Identity reference could not be compared.');
  }
  return Math.max(-1, Math.min(1, dot / denominator));
}

function makeAdditionalData(eligibleVoterId) {
  return Buffer.from(
    `securevote:identity-reference:v1:eligible-voter:${eligibleVoterId}`,
    'utf8'
  );
}

function decryptReference({ eligibleVoterId, row, key }) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(row.template_iv, 'base64')
  );
  decipher.setAAD(makeAdditionalData(eligibleVoterId));
  decipher.setAuthTag(Buffer.from(row.template_auth_tag, 'base64'));

  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(row.encrypted_template, 'base64')),
    decipher.final(),
  ]);

  const expected = Buffer.from(row.template_digest, 'hex');
  const actual = createHmac('sha256', key).update(plaintext).digest();
  if (
    expected.length !== actual.length ||
    !timingSafeEqual(expected, actual)
  ) {
    throw new Error(
      'The encrypted identity reference failed integrity verification.'
    );
  }

  const parsed = JSON.parse(plaintext.toString('utf8'));
  if (
    parsed.version !== 1 ||
    parsed.model_id !== FACE_MODEL_ID ||
    !Array.isArray(parsed.embedding) ||
    parsed.embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new Error('Stored identity reference has an unsupported format.');
  }
  return parsed;
}

function createIdentityReferenceMatcher({ db }) {
  if (!db || typeof db.prepare !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  const encryptionKey = readEncryptionKey();
  const threshold = readMatchThreshold();

  const findReferenceForVoter = db.prepare(`
    SELECT
      registry.id AS eligible_voter_id,
      registry.eligibility_status,
      registry.identity_reference_status,
      reference.model_id,
      reference.embedding_dimensions,
      reference.encrypted_template,
      reference.template_iv,
      reference.template_auth_tag,
      reference.template_digest,
      reference.updated_at
    FROM eligible_voters AS registry
    LEFT JOIN eligible_voter_identity_references AS reference
      ON reference.eligible_voter_id = registry.id
    WHERE registry.claimed_by_voter_id = ?
  `);

  function getStatusForVoter(voterId) {
    const row = findReferenceForVoter.get(voterId);
    const ready = Boolean(
      row &&
      row.eligibility_status === 'ELIGIBLE' &&
      row.identity_reference_status === 'VERIFIED' &&
      row.encrypted_template
    );

    return {
      identity_reference_ready: ready,
      registry_eligibility_status: row ? row.eligibility_status : 'NOT_LINKED',
      identity_reference_status: row
        ? row.identity_reference_status
        : 'NOT_LINKED',
      identity_reference_updated_at: ready ? row.updated_at : null,
    };
  }

  function compareForVoter({ voterId, modelId, embedding }) {
    if (modelId !== FACE_MODEL_ID) {
      throw new IdentityReferenceMatchError(
        400,
        'Unsupported live face descriptor model.'
      );
    }

    const row = findReferenceForVoter.get(voterId);
    if (row && row.eligibility_status !== 'ELIGIBLE') {
      throw new IdentityReferenceMatchError(
        403,
        'Your registry eligibility requires administrator review before face enrolment.'
      );
    }
    if (
      !row ||
      row.identity_reference_status !== 'VERIFIED' ||
      !row.encrypted_template
    ) {
      throw new IdentityReferenceMatchError(
        409,
        'An administrator-approved identity reference is required before face enrolment.'
      );
    }

    const reference = decryptReference({
      eligibleVoterId: row.eligible_voter_id,
      row,
      key: encryptionKey,
    });
    const live = normalizeEmbedding(embedding);
    const similarity = Math.max(...samplesOf(reference).map(sample => cosineSimilarity(sample, live)));

    return {
      matched: similarity >= threshold,
      threshold,
    };
  }

  return {
    compareForVoter,
    getStatusForVoter,
  };
}

module.exports = {
  IdentityReferenceMatchError,
  createIdentityReferenceMatcher,
};
