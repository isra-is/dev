'use strict';
const { samplesOf, packAdditionalSamples, validateBatch, compareBatch } = require('./face_sample_policy');

const {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
  timingSafeEqual,
} = require('node:crypto');

const FACE_MODEL_ID = 'SECUREVOTE_HUMAN_FACERES_V1';
const FACE_EMBEDDING_DIMENSIONS = 1024;

class FaceEnrollmentError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'FaceEnrollmentError';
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

function normalizeEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new FaceEnrollmentError(
      400,
      `The face descriptor must contain exactly ${FACE_EMBEDDING_DIMENSIONS} values.`
    );
  }

  const values = embedding.map((value) => Number(value));

  if (
    values.some(
      (value) => !Number.isFinite(value) || Math.abs(value) > 10
    )
  ) {
    throw new FaceEnrollmentError(
      400,
      'The face descriptor contains an invalid value.'
    );
  }

  const magnitude = Math.sqrt(
    values.reduce((total, value) => total + (value * value), 0)
  );

  if (!Number.isFinite(magnitude) || magnitude < 0.000001) {
    throw new FaceEnrollmentError(
      400,
      'The face descriptor is empty or invalid.'
    );
  }

  return values.map(
    (value) => Number((value / magnitude).toFixed(8))
  );
}

function readMatchThreshold() {
  const configured =
    process.env.FACE_MATCH_THRESHOLD;

  if (
    configured === undefined ||
    configured === null ||
    configured === ''
  ) {
    return 0.72;
  }

  const value = Number(configured);

  if (
    !Number.isFinite(value) ||
    value < 0.5 ||
    value > 0.99
  ) {
    throw new Error(
      'FACE_MATCH_THRESHOLD must be a number between 0.5 and 0.99.'
    );
  }

  return value;
}

function cosineSimilarity(a, b) {
  if (
    !Array.isArray(a) ||
    !Array.isArray(b) ||
    a.length !== FACE_EMBEDDING_DIMENSIONS ||
    b.length !== FACE_EMBEDDING_DIMENSIONS
  ) {
    throw new FaceEnrollmentError(
      400,
      'Face descriptors could not be compared.'
    );
  }

  let dot = 0;
  let magA = 0;
  let magB = 0;

  for (let index = 0; index < a.length; index += 1) {
    const valueA = Number(a[index]);
    const valueB = Number(b[index]);

    if (
      !Number.isFinite(valueA) ||
      !Number.isFinite(valueB)
    ) {
      throw new FaceEnrollmentError(
        400,
        'Face descriptor comparison contains an invalid value.'
      );
    }

    dot += valueA * valueB;
    magA += valueA * valueA;
    magB += valueB * valueB;
  }

  const denominator =
    Math.sqrt(magA) * Math.sqrt(magB);

  if (
    !Number.isFinite(denominator) ||
    denominator < 0.000001
  ) {
    throw new FaceEnrollmentError(
      400,
      'Face descriptors could not be compared.'
    );
  }

  return Math.max(
    -1,
    Math.min(1, dot / denominator)
  );
}
function makeAdditionalData(voterId) {
  return Buffer.from(
    `securevote:face-template:v1:voter:${voterId}`,
    'utf8'
  );
}

function encryptTemplate({ voterId, embedding, samples, enrolledAt, key }) {
  const payload = Buffer.from(
    JSON.stringify({
      version: 1,
      model_id: FACE_MODEL_ID,
      embedding,
      additional_samples_f32: packAdditionalSamples(samples),
      enrolled_at: enrolledAt,
    }),
    'utf8'
  );

  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(makeAdditionalData(voterId));

  const encrypted = Buffer.concat([
    cipher.update(payload),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();
  const digest = createHmac('sha256', key)
    .update(payload)
    .digest('hex');

  return {
    encryptedTemplate: encrypted.toString('base64'),
    templateIv: iv.toString('base64'),
    templateAuthTag: authTag.toString('base64'),
    templateDigest: digest,
  };
}

function decryptAndVerifyTemplate({ voterId, row, key }) {
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(row.template_iv, 'base64')
  );

  decipher.setAAD(makeAdditionalData(voterId));
  decipher.setAuthTag(
    Buffer.from(row.template_auth_tag, 'base64')
  );

  const plaintext = Buffer.concat([
    decipher.update(
      Buffer.from(row.encrypted_template, 'base64')
    ),
    decipher.final(),
  ]);

  const expectedDigest = Buffer.from(row.template_digest, 'hex');
  const actualDigest = createHmac('sha256', key)
    .update(plaintext)
    .digest();

  if (
    expectedDigest.length !== actualDigest.length ||
    !timingSafeEqual(expectedDigest, actualDigest)
  ) {
    throw new Error('The encrypted face template failed integrity verification.');
  }

  return JSON.parse(plaintext.toString('utf8'));
}

function createFaceEnrollmentService({
  db,
  identityReferenceMatcher,
}) {
  if (!db || typeof db.prepare !== 'function') {
    throw new TypeError('A valid database connection is required.');
  }

  if (!identityReferenceMatcher) {
    throw new TypeError(
      'The identity-reference matcher is required.'
    );
  }

  const encryptionKey = readEncryptionKey();

  const findVoterVerification = db.prepare(`
    SELECT
      voter.id,
      verification.status AS verification_status
    FROM voters AS voter
    LEFT JOIN voter_verifications AS verification
      ON verification.voter_id = voter.id
    WHERE voter.id = ?
  `);

  const findEnrollment = db.prepare(`
    SELECT
      voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      enrolled_at
    FROM voter_face_enrollments
    WHERE voter_id = ?
  `);

  const insertEnrollment = db.prepare(`
    INSERT INTO voter_face_enrollments (
      voter_id,
      model_id,
      embedding_dimensions,
      encrypted_template,
      template_iv,
      template_auth_tag,
      template_digest,
      enrolled_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  function getEnrollmentStatus(voterId) {
    const voter = findVoterVerification.get(voterId);

    if (!voter) {
      throw new FaceEnrollmentError(404, 'Voter account not found.');
    }

    const enrollment = findEnrollment.get(voterId);

    return {
      verified_voter: voter.verification_status === 'VERIFIED',
      enrolled: Boolean(enrollment),
      model_id: enrollment ? enrollment.model_id : FACE_MODEL_ID,
      embedding_dimensions: FACE_EMBEDDING_DIMENSIONS,
      enrolled_at: enrollment ? enrollment.enrolled_at : null,
      ...identityReferenceMatcher.getStatusForVoter(voterId),
    };
  }

  function enrollFaceTemplate({ voterId, modelId, embeddings }) {
    let samples;
    try { samples = validateBatch(embeddings); } catch (error) { throw new FaceEnrollmentError(400, error.message); }
    const embedding = samples[0];
    const voter = findVoterVerification.get(voterId);

    if (!voter) {
      throw new FaceEnrollmentError(404, 'Voter account not found.');
    }

    if (voter.verification_status !== 'VERIFIED') {
      throw new FaceEnrollmentError(
        403,
        'Voter verification is required before face enrolment.'
      );
    }

    if (modelId !== FACE_MODEL_ID) {
      throw new FaceEnrollmentError(400, 'Unsupported face descriptor model.');
    }

    if (findEnrollment.get(voterId)) {
      throw new FaceEnrollmentError(
        409,
        'A face template is already enrolled for this voter.'
      );
    }

    // Every enrolment view must pass the approved reference; none is auto-trusted.
    for (const sample of samples) {
      let referenceMatch;
      try {
        referenceMatch = identityReferenceMatcher.compareForVoter({ voterId, modelId, embedding: sample });
      } catch (error) {
        if (Number.isInteger(error?.statusCode)) throw new FaceEnrollmentError(error.statusCode, error.message);
        throw error;
      }
      if (!referenceMatch.matched) throw new FaceEnrollmentError(403,
        'Enrolment needs administrator identity review. A captured view did not match the approved reference.');
    }
    if (!compareBatch(samples, samples, readMatchThreshold()).consistent_capture) {
      throw new FaceEnrollmentError(400, 'Face captures were inconsistent. Keep one face steady and try again.');
    }

    const normalizedEmbedding = normalizeEmbedding(embedding);
    const enrolledAt = new Date().toISOString();
    const encrypted = encryptTemplate({
      voterId,
      embedding: normalizedEmbedding,
      samples,
      enrolledAt,
      key: encryptionKey,
    });

    try {
      insertEnrollment.run(
        voterId,
        FACE_MODEL_ID,
        FACE_EMBEDDING_DIMENSIONS,
        encrypted.encryptedTemplate,
        encrypted.templateIv,
        encrypted.templateAuthTag,
        encrypted.templateDigest,
        enrolledAt
      );
    } catch (error) {
      if (
        error &&
        typeof error.code === 'string' &&
        error.code.startsWith('SQLITE_CONSTRAINT')
      ) {
        throw new FaceEnrollmentError(
          409,
          'A face template is already enrolled for this voter.'
        );
      }

      throw error;
    }

    return getEnrollmentStatus(voterId);
  }

  function compareFaceTemplate({
    voterId,
    modelId,
    embeddings,
  }) {
    const voter = findVoterVerification.get(voterId);

    if (!voter) {
      throw new FaceEnrollmentError(
        404,
        'Voter account not found.'
      );
    }

    if (voter.verification_status !== 'VERIFIED') {
      throw new FaceEnrollmentError(
        403,
        'Voter verification is required before face comparison.'
      );
    }

    if (modelId !== FACE_MODEL_ID) {
      throw new FaceEnrollmentError(
        400,
        'Unsupported face descriptor model.'
      );
    }

    const row = findEnrollment.get(voterId);

    if (!row) {
      throw new FaceEnrollmentError(
        409,
        'No enrolled face template is available for this voter.'
      );
    }

    const storedTemplate =
      decryptAndVerifyTemplate({
        voterId,
        row,
        key: encryptionKey,
      });

    if (
      storedTemplate.version !== 1 ||
      storedTemplate.model_id !== FACE_MODEL_ID ||
      !Array.isArray(storedTemplate.embedding) ||
      storedTemplate.embedding.length !==
        FACE_EMBEDDING_DIMENSIONS
    ) {
      throw new Error(
        'Stored face template has an unsupported format.'
      );
    }

    let comparison;
    try {
      comparison = compareBatch(embeddings, samplesOf(storedTemplate), readMatchThreshold());
    } catch (error) { throw new FaceEnrollmentError(400, error.message); }
    return {
      model_id: FACE_MODEL_ID,
      embedding_dimensions: FACE_EMBEDDING_DIMENSIONS,
      ...comparison,
      reference_sample_count: samplesOf(storedTemplate).length,
      advisory_only: true,
      review_recommended: !comparison.face_signal_match,
    };
  }
  function verifyStoredTemplate(voterId) {
    const row = findEnrollment.get(voterId);

    if (!row) {
      return false;
    }

    const template = decryptAndVerifyTemplate({
      voterId,
      row,
      key: encryptionKey,
    });

    return (
      template.version === 1 &&
      template.model_id === FACE_MODEL_ID &&
      Array.isArray(template.embedding) &&
      template.embedding.length === FACE_EMBEDDING_DIMENSIONS
    );
  }

  return {
    compareFaceTemplate,
    enrollFaceTemplate,
    getEnrollmentStatus,
    verifyStoredTemplate,
  };
}

module.exports = {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
  FaceEnrollmentError,
  createFaceEnrollmentService,
};


