'use strict';
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { createInclusionProof, verifyReceiptDocument, FORMAT } = require('./receipt_merkle');

function createReceiptBlockchainRouter({ db, authenticateVoter, verifyBallotChain, blockchainService }) {
  const router = express.Router();
  const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false,
    message: { status: 'unavailable', verified: false, code: 'RATE_LIMITED' } });

  function snapshot(transactionId) {
    const ballot = db.prepare('SELECT transaction_id, ballot_hash, election_id FROM ballots WHERE transaction_id = ?').get(transactionId);
    if (!ballot) return null;
    const integrity = verifyBallotChain(db);
    const ballots = db.prepare('SELECT id, transaction_id, ballot_hash FROM ballots WHERE election_id = ? ORDER BY id ASC').all(ballot.election_id);
    const count = db.prepare('SELECT COUNT(*) AS total FROM voter_election_participation WHERE election_id = ?').get(ballot.election_id).total;
    if (!integrity.valid || Number(count) !== ballots.length) {
      const error = new Error('The current ballot records failed integrity checks.'); error.code = 'INTEGRITY_FAILED'; throw error;
    }
    return { receipt: { transaction_id: ballot.transaction_id, ballot_hash: ballot.ballot_hash, election_id: Number(ballot.election_id) }, ballots };
  }

  router.get('/:transactionId/blockchain-proof', authenticateVoter, limiter, async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const transactionId = req.params.transactionId;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(transactionId)) return res.status(400).json({ status: 'mismatch', verified: false, code: 'INVALID_RECEIPT' });
    try {
      const before = snapshot(transactionId);
      if (!before) return res.status(404).json({ status: 'mismatch', verified: false, code: 'RECEIPT_NOT_FOUND' });
      const deployment = blockchainService.getDeploymentInfo();
      // Existing anchors cover cumulative prefixes in ballot-ID order. Never
      // fall back to a smaller anchor to hide a changed or deleted newer prefix.
      const anchor = db.prepare(`SELECT * FROM blockchain_ballot_anchors
        WHERE deployment_id = ? AND election_id = ? ORDER BY ballot_count DESC, id DESC LIMIT 1`).get(deployment.deploymentId, before.receipt.election_id);
      const leafIndex = before.ballots.findIndex(ballot => ballot.transaction_id === transactionId);
      if (!anchor) return res.json({ status: 'pending', verified: false, code: 'NOT_ANCHORED', receipt: before.receipt });
      if (Number(anchor.ballot_count) > before.ballots.length) return res.status(409).json({ status: 'mismatch', verified: false, code: 'ANCHORED_BALLOTS_MISSING' });
      // Validate the recorded prefix even if this particular receipt is newer.
      const prefix = before.ballots.slice(0, Number(anchor.ballot_count));
      const proof = createInclusionProof(prefix.map(ballot => ballot.ballot_hash), before.receipt.election_id, Math.min(leafIndex, prefix.length - 1));
      if (proof.merkle_root !== anchor.merkle_root) return res.status(409).json({ status: 'mismatch', verified: false, code: 'ANCHOR_ROOT_MISMATCH' });
      if (leafIndex >= prefix.length) return res.json({ status: 'pending', verified: false, code: 'NOT_ANCHORED', receipt: before.receipt });
      const onChain = await blockchainService.verifyAnchorDetails(anchor);
      if (!onChain.verified) return res.status(409).json({ status: 'mismatch', verified: false, code: 'CHAIN_ANCHOR_MISMATCH' });
      const after = snapshot(transactionId);
      const stable = after && after.receipt.ballot_hash === before.receipt.ballot_hash &&
        after.receipt.election_id === before.receipt.election_id && after.ballots.length >= prefix.length &&
        prefix.every((ballot, index) => ballot.id === after.ballots[index].id && ballot.ballot_hash === after.ballots[index].ballot_hash && ballot.transaction_id === after.ballots[index].transaction_id);
      if (!stable) return res.status(409).json({ status: 'mismatch', verified: false, code: 'SNAPSHOT_CHANGED' });
      const document = { format: FORMAT, receipt: before.receipt, proof, anchor: {
        election_id: before.receipt.election_id, deployment_id: deployment.deploymentId,
        chain_id: Number(anchor.chain_id), contract_address: anchor.contract_address,
        transaction_hash: anchor.transaction_hash, block_number: Number(anchor.block_number),
        merkle_root: anchor.merkle_root, ballot_count: Number(anchor.ballot_count),
        batch_index: onChain.batchIndex, anchored_at: onChain.anchoredAt,
      } };
      if (!verifyReceiptDocument(document, before.receipt)) throw Object.assign(new Error('Proof validation failed.'), { code: 'INTEGRITY_FAILED' });
      return res.json({ status: 'verified', verified: true, document, checked_at: new Date().toISOString(),
        verification_scope: 'this_receipt_in_an_anchored_batch', local_development_only: true,
        current_ballot_count: after.ballots.length, newer_ballots_pending: after.ballots.length > prefix.length });
    } catch (error) {
      const integrity = error.code === 'INTEGRITY_FAILED';
      return res.status(integrity ? 409 : 503).json({ status: integrity ? 'mismatch' : 'unavailable', verified: false,
        code: integrity ? error.code : 'CHAIN_UNAVAILABLE' });
    }
  });
  return router;
}
module.exports = { createReceiptBlockchainRouter };
