'use strict';

const crypto = require('node:crypto');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { authenticateAdministrator } = require('./auth');
const {
  BlockchainServiceError,
} = require('./blockchain_service');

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

function createBlockchainRouter({
  db,
  verifyBallotChain,
  blockchainService,
}) {
  const router = express.Router();
  const anchoringInProgress = new Set();

  const readLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many blockchain checks. Please try again later.',
    },
  });

  const anchorLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error:
        'Too many blockchain anchoring attempts. Please try again later.',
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

        if (!allowedRoles.includes(administrator.role)) {
          return res.status(403).json({
            error:
              'You do not have permission to perform this administrator action.',
          });
        }

        req.administrator = administrator;
        return next();
      } catch (error) {
        console.error(
          'blockchain administrator authorization error:',
          error
        );

        return res.status(500).json({
          error: 'Server error.',
        });
      }
    };
  }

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
    adminId,
    adminRole,
    electionId,
    anchor,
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
      administrator_id: Number(adminId),
      administrator_role: adminRole,
      action: 'BALLOT_PROOF_ANCHORED',
      resource_type: 'BLOCKCHAIN',
      resource_id: String(electionId),
      outcome: 'SUCCESS',
      details_json: JSON.stringify({
        election_id: electionId,
        merkle_root: anchor.merkleRoot,
        ballot_count: anchor.ballotCount,
        chain_id: anchor.chainId,
        contract_address: anchor.contractAddress,
        transaction_hash: anchor.transactionHash,
        block_number: anchor.blockNumber,
      }),
      created_at: new Date().toISOString(),
      previous_hash: previous
        ? previous.entry_hash
        : null,
    };

    const entryHash = calculateAuditHash(entry);

    db.prepare(`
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
    `).run(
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
  }

  const recordAnchorTransaction = db.transaction(
    ({ proof, chainResult, administrator }) => {
      const existing = db
        .prepare(`
          SELECT *
          FROM blockchain_ballot_anchors
          WHERE
            deployment_id = ? AND
            election_id = ? AND
            merkle_root = ?
        `)
        .get(
          chainResult.deployment.deploymentId,
          proof.electionId,
          proof.merkleRoot
        );

      if (existing) {
        return existing;
      }

      const result = db
        .prepare(`
          INSERT INTO blockchain_ballot_anchors (
            deployment_id,
            election_id,
            merkle_root,
            ballot_count,
            chain_id,
            contract_address,
            authority_address,
            transaction_hash,
            block_number,
            anchored_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          chainResult.deployment.deploymentId,
          proof.electionId,
          proof.merkleRoot,
          proof.ballotCount,
          chainResult.deployment.chainId,
          chainResult.deployment.contractAddress,
          chainResult.authority,
          chainResult.transactionHash,
          chainResult.blockNumber,
          chainResult.anchoredAt
        );

      const anchor = {
        id: Number(result.lastInsertRowid),
        deploymentId:
          chainResult.deployment.deploymentId,
        electionId: proof.electionId,
        merkleRoot: proof.merkleRoot,
        ballotCount: proof.ballotCount,
        chainId: chainResult.deployment.chainId,
        contractAddress:
          chainResult.deployment.contractAddress,
        authorityAddress: chainResult.authority,
        transactionHash: chainResult.transactionHash,
        blockNumber: chainResult.blockNumber,
        anchoredAt: chainResult.anchoredAt,
      };

      appendAdminAuditEntry({
        adminId: administrator.id,
        adminRole: administrator.role,
        electionId: proof.electionId,
        anchor,
      });

      return db
        .prepare(`
          SELECT *
          FROM blockchain_ballot_anchors
          WHERE id = ?
        `)
        .get(anchor.id);
    }
  );

  function serializeAnchor(row) {
    if (!row) {
      return null;
    }

    return {
      id: Number(row.id),
      election_id: Number(row.election_id),
      merkle_root: row.merkle_root,
      ballot_count: Number(row.ballot_count),
      chain_id: Number(row.chain_id),
      contract_address: row.contract_address,
      authority_address: row.authority_address,
      transaction_hash: row.transaction_hash,
      block_number: Number(row.block_number),
      anchored_at: row.anchored_at,
      recorded_at: row.recorded_at,
    };
  }

  function sendBlockchainError(res, error) {
    if (error instanceof BlockchainServiceError) {
      return res.status(error.statusCode).json({
        error: error.message,
        code: error.code,
      });
    }

    console.error('administrator blockchain error:', error);

    return res.status(500).json({
      error: 'Unable to complete the blockchain operation.',
    });
  }

  // GET /api/admin/blockchain/overview
  // Returns aggregate ballot-proof status only.
  router.get(
    '/overview',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    readLimiter,
    async (req, res) => {
      try {
        const elections = db
          .prepare(`
            SELECT
              election.id,
              election.title,
              election.status,
              (
                SELECT COUNT(*)
                FROM voter_election_participation AS participation
                WHERE participation.election_id = election.id
              ) AS participation_records,
              (
                SELECT COUNT(*)
                FROM ballots AS ballot
                WHERE ballot.election_id = election.id
              ) AS anonymous_ballots
            FROM elections AS election
            ORDER BY election.id DESC
          `)
          .all();

        let connection = null;
        let connectionError = null;

        try {
          connection =
            await blockchainService.getConnectionStatus();
        } catch (error) {
          if (error instanceof BlockchainServiceError) {
            connectionError = {
              code: error.code,
              message: error.message,
            };
          } else {
            throw error;
          }
        }

        const deployment =
          blockchainService.getDeploymentInfo();

        const ballotIntegrity = verifyBallotChain(db);

        const electionProofs = [];

        for (const election of elections) {
          const proof =
            blockchainService.buildMerkleProof(election.id);

          const recordedAnchor = proof.merkleRoot
            ? db
                .prepare(`
                  SELECT *
                  FROM blockchain_ballot_anchors
                  WHERE
                    deployment_id = ? AND
                    election_id = ? AND
                    merkle_root = ? AND
                    ballot_count = ?
                  ORDER BY id DESC
                  LIMIT 1
                `)
                .get(
                  deployment.deploymentId,
                  election.id,
                  proof.merkleRoot,
                  proof.ballotCount
                )
            : null;

          let verifiedOnChain = false;

          if (connection && recordedAnchor) {
            verifiedOnChain =
              await blockchainService.verifyProof(
                election.id,
                proof.merkleRoot
              );
          }

          electionProofs.push({
            election_id: Number(election.id),
            title: election.title,
            status: election.status,
            participation_records: Number(
              election.participation_records
            ),
            anonymous_ballots: Number(
              election.anonymous_ballots
            ),
            counts_consistent:
              Number(election.participation_records) ===
              Number(election.anonymous_ballots),
            merkle_algorithm: proof.algorithm,
            current_merkle_root: proof.merkleRoot,
            current_snapshot_recorded:
              Boolean(recordedAnchor),
            current_snapshot_verified_on_chain:
              verifiedOnChain,
            ballot_chain_valid: ballotIntegrity.valid,
            current_snapshot_protected:
              ballotIntegrity.valid &&
              Number(election.participation_records) ===
                Number(election.anonymous_ballots) &&
              Boolean(recordedAnchor) &&
              verifiedOnChain,
            latest_matching_anchor:
              serializeAnchor(recordedAnchor),
          });
        }

        const totals = db
          .prepare(`
            SELECT COUNT(*) AS total
            FROM blockchain_ballot_anchors
          `)
          .get();

        return res.json({
          checked_at: new Date().toISOString(),
          local_development_only: true,
          connection: connection || {
            connected: false,
            expected_chain_id:
              blockchainService.expectedChainId,
            error: connectionError,
          },
          contract: {
            name: deployment.contractName,
            address: deployment.contractAddress,
            authority: deployment.authority,
          },
          merkle_algorithm: blockchainService.algorithm,
          permanent_anchor_records: Number(totals.total),
          elections: electionProofs,
          privacy: {
            voter_identities_on_chain: false,
            candidate_choices_on_chain: false,
            individual_ballots_on_chain: false,
          },
        });
      } catch (error) {
        return sendBlockchainError(res, error);
      }
    }
  );

  // GET /api/admin/blockchain/elections/:electionId/verify
  router.get(
    '/elections/:electionId/verify',
    authenticateAdministrator,
    requireAdministratorRole(
      'ELECTION_ADMIN',
      'AUDITOR'
    ),
    readLimiter,
    async (req, res) => {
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
            SELECT id, title, status
            FROM elections
            WHERE id = ?
          `)
          .get(electionId);

        if (!election) {
          return res.status(404).json({
            error: 'Election not found.',
          });
        }

        const proof =
          blockchainService.buildMerkleProof(electionId);

        const readCounts = () => db
          .prepare(`
            SELECT
              (
                SELECT COUNT(*)
                FROM voter_election_participation
                WHERE election_id = ?
              ) AS participation_records,
              (
                SELECT COUNT(*)
                FROM ballots
                WHERE election_id = ?
              ) AS anonymous_ballots
          `)
          .get(electionId, electionId);

        const countsBefore = readCounts();
        const integrityBefore = verifyBallotChain(db);

        if (proof.ballotCount === 0) {
          return res.json({
            checked_at: new Date().toISOString(),
            election,
            proof,
            database_recorded: false,
            verified_on_chain: false,
            current_snapshot_protected: false,
            checks: {
              ballot_chain_valid: integrityBefore.valid,
              counts_consistent:
                Number(countsBefore.participation_records) === 0,
              exact_anchor_recorded: false,
              anchor_count_matches: false,
              blockchain_root_verified: false,
              snapshot_stable: true,
            },
            message:
              'This election has no anonymous ballots to verify.',
          });
        }

        const deployment =
          blockchainService.getDeploymentInfo();

        const recordedAnchor = db
          .prepare(`
            SELECT *
            FROM blockchain_ballot_anchors
            WHERE
              deployment_id = ? AND
              election_id = ? AND
              merkle_root = ? AND
              ballot_count = ?
            ORDER BY id DESC
            LIMIT 1
          `)
          .get(
            deployment.deploymentId,
            electionId,
            proof.merkleRoot,
            proof.ballotCount
          );

        const verifiedOnChain =
          await blockchainService.verifyProof(
            electionId,
            proof.merkleRoot
          );

        // Re-read after the asynchronous blockchain request. A vote may be
        // submitted while verification is running, so an old proof must not
        // be reported as protecting a newer database snapshot.
        const proofAfter =
          blockchainService.buildMerkleProof(electionId);
        const countsAfter = readCounts();
        const integrityAfter = verifyBallotChain(db);

        const snapshotStable =
          proof.merkleRoot === proofAfter.merkleRoot &&
          proof.ballotCount === proofAfter.ballotCount &&
          Number(countsBefore.participation_records) ===
            Number(countsAfter.participation_records) &&
          Number(countsBefore.anonymous_ballots) ===
            Number(countsAfter.anonymous_ballots);

        const ballotChainValid =
          integrityBefore.valid && integrityAfter.valid;
        const countsConsistent =
          Number(countsBefore.participation_records) ===
            Number(countsBefore.anonymous_ballots) &&
          Number(countsAfter.participation_records) ===
            Number(countsAfter.anonymous_ballots);
        const anchorCountMatches = Boolean(
          recordedAnchor &&
          Number(recordedAnchor.ballot_count) === proof.ballotCount
        );
        const currentSnapshotProtected =
          snapshotStable &&
          ballotChainValid &&
          countsConsistent &&
          Boolean(recordedAnchor) &&
          anchorCountMatches &&
          verifiedOnChain;

        let message =
          'Combined verification passed. The ballot hash chain, counts, exact anchor receipt and blockchain root all match.';

        if (!snapshotStable) {
          message =
            'The ballot snapshot changed during verification. Refresh and verify the new snapshot again.';
        } else if (!ballotChainValid) {
          message =
            'Tampering warning: the ballot hash chain is invalid. This snapshot is not accepted.';
        } else if (!countsConsistent) {
          message =
            'Integrity warning: participation and anonymous ballot counts do not match.';
        } else if (!recordedAnchor || !anchorCountMatches) {
          message =
            'The exact Merkle root and ballot count do not have a matching local anchor receipt.';
        } else if (!verifiedOnChain) {
          message =
            'The exact anchored Merkle root was not verified on the running blockchain.';
        }

        return res.json({
          checked_at: new Date().toISOString(),
          election,
          proof: snapshotStable ? proof : proofAfter,
          database_recorded:
            snapshotStable && Boolean(recordedAnchor),
          verified_on_chain:
            snapshotStable && verifiedOnChain,
          current_snapshot_protected:
            currentSnapshotProtected,
          checks: {
            ballot_chain_valid: ballotChainValid,
            counts_consistent: countsConsistent,
            exact_anchor_recorded: Boolean(recordedAnchor),
            anchor_count_matches: anchorCountMatches,
            blockchain_root_verified: verifiedOnChain,
            snapshot_stable: snapshotStable,
          },
          anchor: serializeAnchor(recordedAnchor),
          message,
        });
      } catch (error) {
        return sendBlockchainError(res, error);
      }
    }
  );

  // POST /api/admin/blockchain/elections/:electionId/anchor
  router.post(
    '/elections/:electionId/anchor',
    authenticateAdministrator,
    requireAdministratorRole('ELECTION_ADMIN'),
    anchorLimiter,
    async (req, res) => {
      const electionId = parsePositiveId(
        req.params.electionId
      );

      if (electionId === null) {
        return res.status(400).json({
          error: 'Invalid election ID.',
        });
      }

      if (anchoringInProgress.has(electionId)) {
        return res.status(409).json({
          error:
            'This election is already being anchored. Please wait.',
        });
      }

      anchoringInProgress.add(electionId);

      try {
        const election = db
          .prepare(`
            SELECT
              election.id,
              election.title,
              election.status,
              (
                SELECT COUNT(*)
                FROM voter_election_participation AS participation
                WHERE participation.election_id = election.id
              ) AS participation_records,
              (
                SELECT COUNT(*)
                FROM ballots AS ballot
                WHERE ballot.election_id = election.id
              ) AS anonymous_ballots
            FROM elections AS election
            WHERE election.id = ?
          `)
          .get(electionId);

        if (!election) {
          return res.status(404).json({
            error: 'Election not found.',
          });
        }

        const integrity = verifyBallotChain(db);

        if (!integrity.valid) {
          return res.status(409).json({
            error:
              'Ballot-chain integrity failed. Blockchain anchoring was blocked.',
          });
        }

        if (
          Number(election.participation_records) !==
          Number(election.anonymous_ballots)
        ) {
          return res.status(409).json({
            error:
              'Participation and anonymous ballot counts do not match.',
          });
        }

        const proof =
          blockchainService.buildMerkleProof(electionId);

        if (proof.ballotCount === 0) {
          return res.status(409).json({
            error:
              'This election has no anonymous ballots to anchor.',
          });
        }

        const deployment =
          blockchainService.getDeploymentInfo();

        const existing = db
          .prepare(`
            SELECT *
            FROM blockchain_ballot_anchors
            WHERE
              deployment_id = ? AND
              election_id = ? AND
              merkle_root = ?
            ORDER BY id DESC
            LIMIT 1
          `)
          .get(
            deployment.deploymentId,
            electionId,
            proof.merkleRoot
          );

        if (existing) {
          const verified =
            await blockchainService.verifyProof(
              electionId,
              proof.merkleRoot
            );

          if (!verified) {
            return res.status(409).json({
              error:
                'The saved anchor is missing from the running local chain. Redeploy the contract before continuing.',
            });
          }

          return res.json({
            message:
              'The current anonymous ballot snapshot is already anchored.',
            already_anchored: true,
            proof,
            anchor: serializeAnchor(existing),
          });
        }

        const chainResult =
          await blockchainService.anchorProof(proof);

        const recorded =
          recordAnchorTransaction.immediate({
            proof,
            chainResult,
            administrator: req.administrator,
          });

        return res.status(201).json({
          message:
            'Anonymous ballot proof anchored successfully.',
          already_anchored:
            Boolean(chainResult.alreadyOnChain),
          proof,
          anchor: serializeAnchor(recorded),
          privacy: {
            voter_identities_written: false,
            candidate_choices_written: false,
            individual_ballots_written: false,
          },
        });
      } catch (error) {
        return sendBlockchainError(res, error);
      } finally {
        anchoringInProgress.delete(electionId);
      }
    }
  );

  return router;
}

module.exports = {
  createBlockchainRouter,
};
