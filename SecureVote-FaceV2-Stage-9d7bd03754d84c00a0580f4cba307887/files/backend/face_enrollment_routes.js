'use strict';

const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { z } = require('zod');

const { authenticateVoter } = require('./auth');
const {
  FACE_EMBEDDING_DIMENSIONS,
  FACE_MODEL_ID,
  FaceEnrollmentError,
} = require('./face_enrollment_service');
const {
  VoteAuthorizationError,
} = require('./vote_authorization_service');

const enrollmentSchema = z
  .object({
    model_id: z.literal(FACE_MODEL_ID),
    embeddings: z
      .array(
        z.number().finite().min(-10).max(10)
      )
      .length(FACE_EMBEDDING_DIMENSIONS)
      .array().length(3),
  })
  .strict();

const votingVerificationSchema = enrollmentSchema
  .extend({
    election_id: z
      .number()
      .int()
      .positive()
      .max(Number.MAX_SAFE_INTEGER),
  })
  .strict();

function createFaceEnrollmentRouter({
  faceEnrollmentService,
  voteAuthorizationService,
}) {
  if (!faceEnrollmentService) {
    throw new TypeError('The face enrolment service is required.');
  }

  if (!voteAuthorizationService) {
    throw new TypeError('The vote authorization service is required.');
  }

  const router = express.Router();

  const enrollmentLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many face enrolment attempts. Please try again later.',
    },
  });

  const verificationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: {
      error: 'Too many face comparison attempts. Please try again later.',
    },
  });

  router.use(authenticateVoter);

  router.get('/', (req, res) => {
    try {
      return res.json({
        ...faceEnrollmentService.getEnrollmentStatus(req.voterId),
        privacy: {
          raw_images_stored: false,
          ballot_data_accessed: false,
          blockchain_data_written: false,
        },
        next_step: 'AI_CAMERA_ENROLMENT_STEP_3B',
      });
    } catch (error) {
      if (error instanceof FaceEnrollmentError) {
        return res.status(error.statusCode).json({
          error: error.message,
        });
      }

      console.error('face enrolment status error:', error);
      return res.status(500).json({ error: 'Server error.' });
    }
  });

  router.post(
    '/verify',
    verificationLimiter,
    (req, res) => {
      const parsed =
        enrollmentSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          error:
            'Invalid face descriptor payload.',
          issues: parsed.error.issues.map(
            (issue) => ({
              path: issue.path.join('.'),
              message: issue.message,
            })
          ),
        });
      }

      try {
        const comparison =
          faceEnrollmentService
            .compareFaceTemplate({
              voterId: req.voterId,
              modelId:
                parsed.data.model_id,
              embeddings: parsed.data.embeddings,
            });

        return res.json({
          message:
            'Face comparison completed.',
          ...comparison,
          security: {
            authoritative_access_control:
              false,
            password_otp_admin_verification_required:
              true,
          },
          privacy: {
            raw_images_stored: false,
            ballot_data_accessed: false,
            blockchain_data_written: false,
          },
        });
      } catch (error) {
        if (
          error instanceof
          FaceEnrollmentError
        ) {
          return res
            .status(error.statusCode)
            .json({
              error: error.message,
            });
        }

        console.error(
          'face comparison error:',
          error
        );

        return res
          .status(500)
          .json({
            error: 'Server error.',
          });
      }
    }
  );

  router.post(
    '/verify-for-vote',
    verificationLimiter,
    (req, res) => {
      const parsed = votingVerificationSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          error: 'Invalid voting-time face descriptor payload.',
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
          })),
        });
      }

      try {
        const comparison =
          faceEnrollmentService.compareFaceTemplate({
            voterId: req.voterId,
            modelId: parsed.data.model_id,
            embeddings: parsed.data.embeddings,
          });

        if (!comparison.face_signal_match) {
          return res.status(403).json({
            error:
              'The live face did not match this voter account. Voting permission was not issued.',
            ...comparison,
            face_signal_match: false,
            review_recommended: true,
          });
        }

        const authorization = voteAuthorizationService.issue({
          voterId: req.voterId,
          electionId: parsed.data.election_id,
        });

        return res.status(201).json({
          message:
            'Voting-time identity verification passed.',
          face_signal_match: true,
          voting_authorization:
            authorization.votingAuthorization,
          expires_at: authorization.expiresAt,
          expires_in_seconds:
            authorization.expiresInSeconds,
          security: {
            authoritative_for_vote: true,
            one_time_permission: true,
            election_bound: true,
            liveness_processed_locally: true,
          },
          privacy: {
            raw_images_stored: false,
            candidate_choice_accessed: false,
            blockchain_data_written: false,
          },
        });
      } catch (error) {
        if (
          error instanceof FaceEnrollmentError ||
          error instanceof VoteAuthorizationError
        ) {
          return res.status(error.statusCode).json({
            error: error.message,
          });
        }

        console.error('voting face authorization error:', error);
        return res.status(500).json({ error: 'Server error.' });
      }
    }
  );

  router.post('/', enrollmentLimiter, (req, res) => {
    const parsed = enrollmentSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid face descriptor payload.',
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    try {
      const enrollment = faceEnrollmentService.enrollFaceTemplate({
        voterId: req.voterId,
        modelId: parsed.data.model_id,
        embeddings: parsed.data.embeddings,
      });

      return res.status(201).json({
        message: 'Encrypted face template enrolled successfully.',
        ...enrollment,
        privacy: {
          raw_images_stored: false,
          ballot_data_accessed: false,
          blockchain_data_written: false,
        },
      });
    } catch (error) {
      if (error instanceof FaceEnrollmentError) {
        return res.status(error.statusCode).json({
          error: error.message,
        });
      }

      console.error('face enrolment error:', error);
      return res.status(500).json({ error: 'Server error.' });
    }
  });

  return router;
}

module.exports = {
  createFaceEnrollmentRouter,
};

