'use strict';
const { id, solidityPackedKeccak256 } = require('ethers/hash');
const { isAddress } = require('ethers/address');
const ALGORITHM = 'SECUREVOTE_MERKLE_V1';
const FORMAT = 'SECUREVOTE_RECEIPT_PROOF_V1';
const LEAF_DOMAIN = id('SECUREVOTE_BALLOT_LEAF_V1');
const NODE_DOMAIN = id('SECUREVOTE_MERKLE_NODE_V1');
const hash32 = value => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
const positive = value => Number.isSafeInteger(value) && value > 0;
function normalizeHash(value) {
  if (typeof value !== 'string' || !/^(0x)?[0-9a-f]{64}$/i.test(value)) throw new Error('Invalid ballot hash.');
  return '0x' + value.replace(/^0x/i, '').toLowerCase();
}
function leaf(electionId, index, ballotHash) {
  return solidityPackedKeccak256(['bytes32', 'uint256', 'uint256', 'bytes32'], [LEAF_DOMAIN, BigInt(electionId), BigInt(index), normalizeHash(ballotHash)]);
}
function parent(left, right) {
  return solidityPackedKeccak256(['bytes32', 'bytes32', 'bytes32'], [NODE_DOMAIN, left, right]);
}
function createInclusionProof(ballotHashes, electionId, leafIndex) {
  if (!Array.isArray(ballotHashes) || !ballotHashes.length || !positive(electionId) || !Number.isSafeInteger(leafIndex) || leafIndex < 0 || leafIndex >= ballotHashes.length) throw new Error('Invalid ballot proof input.');
  let level = ballotHashes.map((hash, index) => leaf(electionId, index, hash));
  let position = leafIndex;
  const siblings = [];
  while (level.length > 1) {
    const siblingIndex = position % 2 === 0 ? position + 1 : position - 1;
    siblings.push({ side: position % 2 === 0 ? 'right' : 'left', hash: level[siblingIndex] || level[position] });
    const next = [];
    for (let i = 0; i < level.length; i += 2) next.push(parent(level[i], level[i + 1] || level[i]));
    level = next; position = Math.floor(position / 2);
  }
  return { algorithm: ALGORITHM, election_id: electionId, ballot_hash: normalizeHash(ballotHashes[leafIndex]),
    leaf_index: leafIndex, leaf_count: ballotHashes.length, siblings, merkle_root: level[0] };
}
function verifyInclusionProof(proof) {
  try {
    if (!proof || proof.algorithm !== ALGORITHM || !positive(proof.election_id) || !positive(proof.leaf_count) || !Number.isSafeInteger(proof.leaf_index) || proof.leaf_index < 0 || proof.leaf_index >= proof.leaf_count || !hash32(proof.merkle_root) || !Array.isArray(proof.siblings) || proof.siblings.length > 53) return false;
    let value = leaf(proof.election_id, proof.leaf_index, proof.ballot_hash);
    let index = proof.leaf_index, width = proof.leaf_count, step = 0;
    while (width > 1) {
      const item = proof.siblings[step++], expectedSide = index % 2 === 0 ? 'right' : 'left';
      if (!item || item.side !== expectedSide || !hash32(item.hash)) return false;
      if (index % 2 === 0 && index + 1 === width && item.hash.toLowerCase() !== value) return false;
      value = item.side === 'left' ? parent(item.hash, value) : parent(value, item.hash);
      index = Math.floor(index / 2); width = Math.ceil(width / 2);
    }
    return step === proof.siblings.length && value === proof.merkle_root.toLowerCase();
  } catch { return false; }
}
function verifyReceiptDocument(document, expectedReceipt) {
  try {
    const { receipt, proof, anchor } = document || {};
    if (document.format !== FORMAT || !expectedReceipt || !receipt || !anchor || !verifyInclusionProof(proof)) return false;
    return typeof receipt.transaction_id === 'string' && receipt.transaction_id === expectedReceipt.transaction_id &&
      positive(receipt.election_id) && receipt.election_id === Number(expectedReceipt.election_id) && receipt.election_id === proof.election_id &&
      normalizeHash(receipt.ballot_hash) === normalizeHash(expectedReceipt.ballot_hash) && normalizeHash(receipt.ballot_hash) === proof.ballot_hash &&
      anchor.election_id === receipt.election_id && anchor.merkle_root === proof.merkle_root && anchor.ballot_count === proof.leaf_count &&
      anchor.chain_id === 31337 && isAddress(anchor.contract_address) && hash32(anchor.transaction_hash) && Number.isSafeInteger(anchor.block_number) && anchor.block_number >= 0;
  } catch { return false; }
}
module.exports = { ALGORITHM, FORMAT, createInclusionProof, verifyInclusionProof, verifyReceiptDocument };
