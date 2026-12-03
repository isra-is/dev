'use strict';
const { samplesOf, packAdditionalSamples } = require('./face_sample_policy');

const {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} = require('node:crypto');

const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
} = require('./face_enrollment_service');

const DEFAULT_DUPLICATE_THRESHOLD = 0.92;

class IdentityReferenceError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'IdentityReferenceError';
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

function readDuplicateThreshold() {
  const configured = process.env.IDENTITY_REFERENCE_DUPLICATE_THRESHOLD;

  if (configured === undefined || configured === '') {
    return DEFAULT_DUPLICATE_THRESHOLD;
  }

  const value = Number(configured);
  if (!Number.isFinite(value) || value < 0.8 || value > 0.99) {
    throw new Error(
      'IDENTITY_REFERENCE_DUPLICATE_THRESHOLD must be between 0.8 and 0.99.'
    );
  }

  return value;
}

function normalizeEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new IdentityReferenceError(
      400,
      `The identity reference must contain exactly ${FACE_EMBEDDING_DIMENSIONS} face values.`
    );
  }

  const values = embedding.map((value) => Number(value));
  if (
    values.some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 10
    )
  ) {
    throw new IdentityReferenceError(
      400,
      'The identity reference contains an invalid face value.'
    );
  }

  const magnitude = Math.sqrt(
    values.reduce((total, value) => total + (value * value), 0)
  );

  if (!Number.isFinite(magnitude) || magnitude < 0.000001) {
    throw new IdentityReferenceError(
      400,
      'The identity reference face descriptor is empty or invalid.'
    );
  }

  return values.map(
    (value) => Number((value / magnitude).toFixed(8))
  );
}

function cosineSimilarity(a, b) {
  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < FACE_EMBEDDING_DIMENSIONS; index += 1) {
    const valueA = Number(a[index]);
    const valueB = Number(b[index]);
    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }

  const denominator = Math.sqrt(magA) * Math.sqrt(magB);
  if (!Number.isFinite(denominator) || denominator < 0.000001) {
    throw new Error('Stored identity reference could not be compared.');
  }

  return Math.max(-1, Math.min(1, dot / denominator));
}

function makeAdditionalData(eligibleVoterId) {
  return Buffer.from(
    `securevote:identity-reference:v1:eligible-voter:${eligibleVoterId}`,
    'utf8'
  );
}

function encryptTemplate({ eligibleVoterId, embedding, samples, capturedAt, key }) {
  const plaintext = Buffer.from(
    JSON.stringify({
      version: 1,
      model_id: FACE_MODEL_ID,
      embedding,
      additional_samples_f32: packAdditionalSamples(samples),
      captured_at: capturedAt,
    }),
    'utf8'
  );

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(makeAdditionalData(eligibleVoterId));

  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
  ]);

  return {
    encryptedTemplate: ciphertext.toString('base64'),
    templateIv: iv.toString('base64'),
    templateAuthTag: cipher.getAuthTag().toString('base64'),
    templateDigest: createHmac('sha256', key)
      .update(plaintext)
      .digest('hex'),
  };
}

function decryptTemplate({ eligibleVoterId, row, key }) {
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
  const actual = createHmac('sha256', key)
    .update(plaintext)
    .digest();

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

function createIdentityReferenceService({ db }) {
  if (!db || typeof db.prepare !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  const encryptionKey = readEncryptionKey();
  const duplicateThreshold = readDuplicateThreshold();

  const findEligibleVoter = db.prepare(`
    SELECT id, voter_id, eligibility_status, identity_reference_status
    FROM eligible_voters
    WHERE id = ?
  `);

  const findReference = db.prepare(`
    SELECT
      eligible_voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      uploaded_by,
      created_at,
      updated_at
    FROM eligible_voter_identity_references
    WHERE eligible_voter_id = ?
  `);

  const listOtherReferences = db.prepare(`
    SELECT
      eligible_voter_id,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest
    FROM eligible_voter_identity_references
    WHERE eligible_voter_id <> ?
  `);

  const upsertReference = db.prepare(`
    INSERT INTO eligible_voter_identity_references (
      eligible_voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      uploaded_by,
      created_at,
      updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(eligible_voter_id) DO UPDATE SET
      model_id = excluded.model_id,
      embedding_dimensions = excluded.embedding_dimensions,
      encrypted_template = excluded.encrypted_template,
      template_iv = excluded.template_iv,
      template_auth_tag = excluded.template_auth_tag,
      template_digest = excluded.template_digest,
      uploaded_by = excluded.uploaded_by,
      updated_at = excluded.updated_at
  `);

  const markReferenceVerified = db.prepare(`
    UPDATE eligible_voters
    SET identity_reference_status = 'VERIFIED'
    WHERE id = ?
  `);

  function setIdentityReference({
    eligibleVoterId,
    modelId,
    embedding,
    embeddings,
    administratorId,
  }) {
    const eligibleVoter = findEligibleVoter.get(eligibleVoterId);
    if (!eligibleVoter) {
      throw new IdentityReferenceError(
        404,
        'Eligible-voter record not found.'
      );
    }

    if (eligibleVoter.eligibility_status !== 'ELIGIBLE') {
      throw new IdentityReferenceError(
        409,
        'Only an eligible voter can receive an identity reference.'
      );
    }

    if (modelId !== FACE_MODEL_ID) {
      throw new IdentityReferenceError(
        400,
        'Unsupported identity-reference face model.'
      );
    }

    const rawSamples = embeddings || [embedding];
    if (!Array.isArray(rawSamples) || rawSamples.length < 1 || rawSamples.length > 3) throw new IdentityReferenceError(400, 'Select one to three approved photographs.');
    const samples = rawSamples.map(normalizeEmbedding);
    const normalized = samples[0];

    for (const row of listOtherReferences.all(eligibleVoterId)) {
      const other = decryptTemplate({
        eligibleVoterId: row.eligible_voter_id,
        row,
        key: encryptionKey,
      });

      const similarity = Math.max(...samples.flatMap(sample => samplesOf(other).map(ref => cosineSimilarity(ref, sample))));
      if (similarity >= duplicateThreshold) {
        throw new IdentityReferenceError(
          409,
          'This face reference is already linked to another eligible Voter ID.'
        );
      }
    }

    const existing = findReference.get(eligibleVoterId);
    const capturedAt = new Date().toISOString();
    const encrypted = encryptTemplate({
      eligibleVoterId,
      embedding: normalized,
      samples,
      capturedAt,
      key: encryptionKey,
    });

    upsertReference.run(
      eligibleVoterId,
      FACE_MODEL_ID,
      FACE_EMBEDDING_DIMENSIONS,
      encrypted.encryptedTemplate,
      encrypted.templateIv,
      encrypted.templateAuthTag,
      encrypted.templateDigest,
      administratorId,
      existing ? existing.created_at : capturedAt,
      capturedAt
    );

    markReferenceVerified.run(eligibleVoterId);

    return {
      replaced: Boolean(existing),
      reference: {
        eligible_voter_id: Number(eligibleVoterId),
        voter_id: eligibleVoter.voter_id,
        identity_reference_status: 'VERIFIED',
        model_id: FACE_MODEL_ID,
        embedding_dimensions: FACE_EMBEDDING_DIMENSIONS,
        updated_at: capturedAt,
        sample_count: samples.length,
      },
    };
  }

  function verifyStoredReference(eligibleVoterId) {
    const row = findReference.get(eligibleVoterId);
    if (!row) {
      return false;
    }

    decryptTemplate({
      eligibleVoterId,
      row,
      key: encryptionKey,
    });
    return true;
  }

  return {
    duplicateThreshold,
    setIdentityReference,
    verifyStoredReference,
  };
}

module.exports = {
  IdentityReferenceError,
  createIdentityReferenceService,
};