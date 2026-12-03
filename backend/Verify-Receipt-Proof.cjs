#!/usr/bin/env node
'use strict';
// A read-only verifier: connects directly to the local chain, not the web API.
const fs = require('node:fs'), path = require('node:path'), { createRequire } = require('node:module');
async function main(argv) {
  const [proofFile, receiptId, ballotHash, election, backendPath = 'C:\\dev\\backend'] = argv;
  if (!proofFile || !receiptId || !ballotHash || !election) throw new Error('Usage: node Verify-Receipt-Proof.cjs <proof.json> <original-receipt-id> <original-ballot-hash> <election-id> [backend-folder]');
  const root = path.resolve(backendPath), req = createRequire(path.join(root, 'package.json'));
  const { verifyReceiptDocument } = req('./receipt_merkle.js');
  const { createBlockchainService } = req('./blockchain_service.js');
  if (fs.statSync(proofFile).size > 65536) throw new Error('The proof file is too large.');
  const document = JSON.parse(fs.readFileSync(proofFile, 'utf8'));
  if (!verifyReceiptDocument(document, { transaction_id: receiptId, ballot_hash: ballotHash, election_id: Number(election) })) throw new Error('Receipt or Merkle inclusion proof does not match.');
  // Deployment and network are taken from the local project, never from a URL
  // supplied inside the proof. This does not load credentials or issue writes.
  const service = createBlockchainService({ db: null });
  const result = await service.verifyAnchorDetails(document.anchor);
  if (!result.verified) throw new Error('The blockchain transaction, event, count or stored root does not match.');
  console.log('PASS: original receipt matches the Merkle inclusion proof.');
  console.log('PASS: anchor transaction and contract state verified directly on local chain 31337.');
  console.log('Scope: this receipt is included in the anchored batch. This is not proof of candidate choice or whole-election correctness.');
}
if (require.main === module) main(process.argv.slice(2)).catch(error => { console.error('NOT VERIFIED: ' + error.message); process.exitCode = 1; });
module.exports = { main };
