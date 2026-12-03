'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { ethers } = require('ethers');

const MERKLE_ALGORITHM = 'SECUREVOTE_MERKLE_V1';
const LEAF_DOMAIN = ethers.id('SECUREVOTE_BALLOT_LEAF_V1');
const NODE_DOMAIN = ethers.id('SECUREVOTE_MERKLE_NODE_V1');

class BlockchainServiceError extends Error {
  constructor(code, message, statusCode = 503) {
    super(message);
    this.name = 'BlockchainServiceError';
    this.code = code;
    this.statusCode = statusCode;
  }
}

function parsePositiveInteger(value, label) {
  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed <= 0) {
    throw new BlockchainServiceError(
      'INVALID_CONFIGURATION',
      `${label} must be a positive integer.`,
      500
    );
  }

  return parsed;
}

function readJsonFile(filePath, missingCode, label) {
  let source;

  try {
    source = fs.readFileSync(filePath, 'utf8');
  } catch {
    throw new BlockchainServiceError(
      missingCode,
      `${label} was not found.`,
      503
    );
  }

  try {
    return JSON.parse(source);
  } catch {
    throw new BlockchainServiceError(
      'INVALID_BLOCKCHAIN_FILE',
      `${label} is not valid JSON.`,
      500
    );
  }
}

function createBlockchainService({ db }) {
  const blockchainProjectPath = path.resolve(
    process.env.SECUREVOTE_BLOCKCHAIN_PATH ||
      path.join(__dirname, '..', 'securevote-blockchain')
  );

  const rpcUrl =
    process.env.BLOCKCHAIN_RPC_URL ||
    'http://127.0.0.1:8545';

  const expectedChainId = parsePositiveInteger(
    process.env.BLOCKCHAIN_CHAIN_ID || '31337',
    'BLOCKCHAIN_CHAIN_ID'
  );

  let parsedRpcUrl;

  try {
    parsedRpcUrl = new URL(rpcUrl);
  } catch {
    throw new BlockchainServiceError(
      'INVALID_CONFIGURATION',
      'BLOCKCHAIN_RPC_URL is invalid.',
      500
    );
  }

  const localHostnames = new Set([
    '127.0.0.1',
    'localhost',
    '::1',
  ]);

  if (
    expectedChainId !== 31337 ||
    parsedRpcUrl.protocol !== 'http:' ||
    !localHostnames.has(parsedRpcUrl.hostname)
  ) {
    throw new BlockchainServiceError(
      'UNSAFE_LOCAL_CONFIGURATION',
      'Step 2C permits only the local Hardhat chain (31337).',
      500
    );
  }

  const deploymentFilePath = path.join(
    blockchainProjectPath,
    'deployments',
    'localhost.json'
  );

  const artifactFilePath = path.join(
    blockchainProjectPath,
    'artifacts',
    'contracts',
    'SecureVoteBallotAnchor.sol',
    'SecureVoteBallotAnchor.json'
  );

  function loadDeployment() {
    const deployment = readJsonFile(
      deploymentFilePath,
      'DEPLOYMENT_NOT_FOUND',
      'Local blockchain deployment record'
    );

    const chainId = parsePositiveInteger(
      deployment.chainId,
      'Deployment chain ID'
    );

    if (
      deployment.network !== 'localhost' ||
      chainId !== expectedChainId ||
      deployment.contractName !== 'SecureVoteBallotAnchor' ||
      !ethers.isAddress(deployment.contractAddress) ||
      !ethers.isAddress(deployment.authority) ||
      !/^0x[0-9a-fA-F]{64}$/.test(
        String(deployment.deploymentTransactionHash || '')
      )
    ) {
      throw new BlockchainServiceError(
        'INVALID_DEPLOYMENT_RECORD',
        'The local blockchain deployment record failed validation.',
        500
      );
    }

    const canonicalDeployment = {
      network: deployment.network,
      chainId,
      contractName: deployment.contractName,
      contractAddress: ethers.getAddress(
        deployment.contractAddress
      ),
      authority: ethers.getAddress(
        deployment.authority
      ),
      deploymentTransactionHash:
        deployment.deploymentTransactionHash.toLowerCase(),
      blockchainTimestamp:
        deployment.blockchainTimestamp || null,
    };

    const deploymentId = crypto
      .createHash('sha256')
      .update(
        JSON.stringify(canonicalDeployment),
        'utf8'
      )
      .digest('hex');

    return {
      ...canonicalDeployment,
      deploymentId,
    };
  }

  function loadArtifact() {
    const artifact = readJsonFile(
      artifactFilePath,
      'CONTRACT_ARTIFACT_NOT_FOUND',
      'Compiled smart-contract artifact'
    );

    if (
      artifact.contractName !== 'SecureVoteBallotAnchor' ||
      !Array.isArray(artifact.abi)
    ) {
      throw new BlockchainServiceError(
        'INVALID_CONTRACT_ARTIFACT',
        'The SecureVote contract artifact failed validation.',
        500
      );
    }

    return artifact;
  }

  async function rpcRequest(method, params = []) {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      3000
    );

    try {
      const response = await fetch(rpcUrl, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method,
          params,
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error('RPC returned a non-success status.');
      }

      const payload = await response.json();

      if (
        payload.error ||
        typeof payload.result !== 'string'
      ) {
        throw new Error('RPC returned an invalid response.');
      }

      return payload.result;
    } catch {
      throw new BlockchainServiceError(
        'BLOCKCHAIN_OFFLINE',
        'The SecureVote local blockchain is not running.',
        503
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  function destroyProvider(provider) {
    try {
      provider.destroy();
    } catch {
      // Nothing else is required for a short-lived JSON-RPC connection.
    }
  }

  async function openConnection() {
    const deployment = loadDeployment();
    const artifact = loadArtifact();
    const chainIdHex = await rpcRequest('eth_chainId');
    const actualChainId = Number.parseInt(chainIdHex, 16);

    if (actualChainId !== expectedChainId) {
      throw new BlockchainServiceError(
        'CHAIN_ID_MISMATCH',
        'The running blockchain has an unexpected chain ID.',
        503
      );
    }

    const provider = new ethers.JsonRpcProvider(
      rpcUrl,
      expectedChainId,
      { staticNetwork: true }
    );

    try {
      const code = await provider.getCode(
        deployment.contractAddress
      );

      if (code === '0x') {
        throw new BlockchainServiceError(
          'CONTRACT_NOT_DEPLOYED',
          'The SecureVote contract is not present on the running local chain.',
          503
        );
      }

      const contract = new ethers.Contract(
        deployment.contractAddress,
        artifact.abi,
        provider
      );

      const authority = ethers.getAddress(
        await contract.authority()
      );

      if (authority !== deployment.authority) {
        throw new BlockchainServiceError(
          'AUTHORITY_MISMATCH',
          'The deployed contract authority failed verification.',
          503
        );
      }

      const deploymentReceipt =
        await provider.getTransactionReceipt(
          deployment.deploymentTransactionHash
        );

      if (deploymentReceipt === null) {
        throw new BlockchainServiceError(
          'DEPLOYMENT_TRANSACTION_MISSING',
          'The contract deployment transaction is missing from the local chain.',
          503
        );
      }

      return {
        provider,
        contract,
        deployment,
        authority,
        deploymentReceipt,
      };
    } catch (error) {
      destroyProvider(provider);
      throw error;
    }
  }

  function normalizeBallotHash(value) {
    const hash = String(value || '').toLowerCase();

    if (!/^[0-9a-f]{64}$/.test(hash)) {
      throw new BlockchainServiceError(
        'INVALID_BALLOT_HASH',
        'An anonymous ballot hash failed validation.',
        409
      );
    }

    return `0x${hash}`;
  }

  function buildMerkleProof(electionId) {
    const normalizedElectionId = parsePositiveInteger(
      electionId,
      'Election ID'
    );

    // Privacy boundary: only anonymous ballot IDs and hashes are selected.
    // No voter table, candidate choice, email, phone or voter ID is queried.
    const ballots = db
      .prepare(`
        SELECT
          id,
          ballot_hash
        FROM ballots
        WHERE election_id = ?
        ORDER BY id ASC
      `)
      .all(normalizedElectionId);

    if (ballots.length === 0) {
      return {
        algorithm: MERKLE_ALGORITHM,
        electionId: normalizedElectionId,
        ballotCount: 0,
        merkleRoot: null,
      };
    }

    let level = ballots.map((ballot, index) =>
      ethers.solidityPackedKeccak256(
        ['bytes32', 'uint256', 'uint256', 'bytes32'],
        [
          LEAF_DOMAIN,
          BigInt(normalizedElectionId),
          BigInt(index),
          normalizeBallotHash(ballot.ballot_hash),
        ]
      )
    );

    while (level.length > 1) {
      const nextLevel = [];

      for (let index = 0; index < level.length; index += 2) {
        const left = level[index];
        const right = level[index + 1] || left;

        nextLevel.push(
          ethers.solidityPackedKeccak256(
            ['bytes32', 'bytes32', 'bytes32'],
            [NODE_DOMAIN, left, right]
          )
        );
      }

      level = nextLevel;
    }

    return {
      algorithm: MERKLE_ALGORITHM,
      electionId: normalizedElectionId,
      ballotCount: ballots.length,
      merkleRoot: level[0],
    };
  }

  async function getConnectionStatus() {
    const connection = await openConnection();

    try {
      const blockNumber =
        await connection.provider.getBlockNumber();

      return {
        connected: true,
        network: connection.deployment.network,
        chainId: expectedChainId,
        latestBlock: blockNumber,
        contractAddress:
          connection.deployment.contractAddress,
        authority: connection.authority,
        deploymentId:
          connection.deployment.deploymentId,
        deploymentTransactionVerified: true,
      };
    } finally {
      destroyProvider(connection.provider);
    }
  }

  async function verifyProof(electionId, merkleRoot) {
    const normalizedElectionId = parsePositiveInteger(
      electionId,
      'Election ID'
    );

    if (!/^0x[0-9a-fA-F]{64}$/.test(String(merkleRoot))) {
      throw new BlockchainServiceError(
        'INVALID_MERKLE_ROOT',
        'Merkle root is invalid.',
        400
      );
    }

    const connection = await openConnection();

    try {
      return Boolean(
        await connection.contract.verifyBallotBatch(
          BigInt(normalizedElectionId),
          merkleRoot
        )
      );
    } finally {
      destroyProvider(connection.provider);
    }
  }

  async function findExistingAnchor(connection, electionId, merkleRoot) {
    const filter =
      connection.contract.filters.BallotBatchAnchored(
        BigInt(electionId),
        null,
        merkleRoot
      );

    const events = await connection.contract.queryFilter(
      filter,
      0,
      'latest'
    );

    if (events.length === 0) {
      throw new BlockchainServiceError(
        'ANCHOR_EVENT_MISSING',
        'The on-chain root exists but its event could not be recovered.',
        503
      );
    }

    const event = events[events.length - 1];
    const block = await event.getBlock();

    return {
      transactionHash: event.transactionHash,
      blockNumber: event.blockNumber,
      anchoredAt: new Date(
        Number(block.timestamp) * 1000
      ).toISOString(),
      alreadyOnChain: true,
    };
  }

  async function anchorProof(proof) {
    if (
      !proof ||
      proof.algorithm !== MERKLE_ALGORITHM ||
      proof.ballotCount <= 0 ||
      !/^0x[0-9a-fA-F]{64}$/.test(
        String(proof.merkleRoot)
      )
    ) {
      throw new BlockchainServiceError(
        'INVALID_ANCHOR_PROOF',
        'The ballot proof is not eligible for anchoring.',
        400
      );
    }

    const connection = await openConnection();

    try {
      const alreadyAnchored = Boolean(
        await connection.contract.verifyBallotBatch(
          BigInt(proof.electionId),
          proof.merkleRoot
        )
      );

      if (alreadyAnchored) {
        return {
          ...await findExistingAnchor(
            connection,
            proof.electionId,
            proof.merkleRoot
          ),
          deployment:
            connection.deployment,
          authority: connection.authority,
        };
      }

      if (process.env.NODE_ENV === 'production') {
        throw new BlockchainServiceError(
          'LOCAL_SIGNER_DISABLED',
          'The unlocked local blockchain signer is disabled in production.',
          503
        );
      }

      const signer = await connection.provider.getSigner(0);
      const signerAddress = ethers.getAddress(
        await signer.getAddress()
      );

      if (signerAddress !== connection.authority) {
        throw new BlockchainServiceError(
          'SIGNER_NOT_AUTHORITY',
          'The local blockchain signer is not the contract authority.',
          503
        );
      }

      const writableContract =
        connection.contract.connect(signer);

      const transaction =
        await writableContract.anchorBallotBatch(
          BigInt(proof.electionId),
          proof.merkleRoot,
          BigInt(proof.ballotCount)
        );

      const receipt = await transaction.wait(1);

      if (receipt === null || receipt.status !== 1) {
        throw new BlockchainServiceError(
          'ANCHOR_TRANSACTION_FAILED',
          'The blockchain anchoring transaction was not confirmed.',
          502
        );
      }

      const verified = Boolean(
        await connection.contract.verifyBallotBatch(
          BigInt(proof.electionId),
          proof.merkleRoot
        )
      );

      if (!verified) {
        throw new BlockchainServiceError(
          'ANCHOR_VERIFICATION_FAILED',
          'The blockchain did not verify the confirmed ballot proof.',
          502
        );
      }

      const block = await connection.provider.getBlock(
        receipt.blockNumber
      );

      if (block === null) {
        throw new BlockchainServiceError(
          'ANCHOR_BLOCK_MISSING',
          'The anchoring block could not be loaded.',
          502
        );
      }

      return {
        transactionHash: transaction.hash,
        blockNumber: receipt.blockNumber,
        anchoredAt: new Date(
          Number(block.timestamp) * 1000
        ).toISOString(),
        alreadyOnChain: false,
        deployment: connection.deployment,
        authority: connection.authority,
      };
    } catch (error) {
      if (error instanceof BlockchainServiceError) {
        throw error;
      }

      throw new BlockchainServiceError(
        'BLOCKCHAIN_TRANSACTION_ERROR',
        'Unable to anchor the ballot proof on the local blockchain.',
        502
      );
    } finally {
      destroyProvider(connection.provider);
    }
  }

  async function verifyAnchorDetails(anchor) {
    const connection = await openConnection();
    try {
      const sameAddress = (a, b) => ethers.isAddress(a) && ethers.isAddress(b) && ethers.getAddress(a) === ethers.getAddress(b);
      if (!anchor || Number(anchor.chain_id) !== expectedChainId ||
          anchor.deployment_id !== connection.deployment.deploymentId ||
          !sameAddress(anchor.contract_address, connection.deployment.contractAddress) ||
          !/^0x[0-9a-f]{64}$/i.test(anchor.transaction_hash || '') ||
          !/^0x[0-9a-f]{64}$/i.test(anchor.merkle_root || '') ||
          !Number.isSafeInteger(Number(anchor.ballot_count)) || Number(anchor.ballot_count) <= 0) return { verified: false };
      const receipt = await connection.provider.getTransactionReceipt(anchor.transaction_hash);
      if (!receipt || receipt.status !== 1 || receipt.blockNumber !== Number(anchor.block_number) ||
          !sameAddress(receipt.to, connection.deployment.contractAddress) || !sameAddress(receipt.from, connection.authority)) return { verified: false };
      let event = null;
      for (const log of receipt.logs) {
        if (!sameAddress(log.address, connection.deployment.contractAddress)) continue;
        try {
          const parsed = connection.contract.interface.parseLog(log);
          if (parsed?.name === 'BallotBatchAnchored' && parsed.args.electionId === BigInt(anchor.election_id) &&
              parsed.args.merkleRoot.toLowerCase() === anchor.merkle_root.toLowerCase() && parsed.args.ballotCount === BigInt(anchor.ballot_count)) {
            event = parsed; break;
          }
        } catch { /* Other events are not ballot-anchor evidence. */ }
      }
      if (!event) return { verified: false };
      if (anchor.batch_index !== undefined && BigInt(anchor.batch_index) !== event.args.batchIndex) return { verified: false };
      const stored = await connection.contract.getAnchor(BigInt(anchor.election_id), event.args.batchIndex);
      const block = await connection.provider.getBlock(receipt.blockNumber);
      if (!block || block.hash !== receipt.blockHash || stored.merkleRoot.toLowerCase() !== anchor.merkle_root.toLowerCase() ||
          stored.ballotCount !== BigInt(anchor.ballot_count) || stored.anchoredAt !== event.args.anchoredAt ||
          BigInt(block.timestamp) !== event.args.anchoredAt || !(await connection.contract.verifyBallotBatch(BigInt(anchor.election_id), anchor.merkle_root))) return { verified: false };
      const anchoredAt = new Date(block.timestamp * 1000).toISOString();
      if (anchor.anchored_at !== undefined && anchor.anchored_at !== anchoredAt) return { verified: false };
      return { verified: true, batchIndex: Number(event.args.batchIndex), anchoredAt };
    } finally { destroyProvider(connection.provider); }
  }

  return {
    algorithm: MERKLE_ALGORITHM,
    expectedChainId,
    rpcUrl,
    buildMerkleProof,
    getConnectionStatus,
    getDeploymentInfo: loadDeployment,
    verifyProof,
    verifyAnchorDetails,
    anchorProof,
  };
}

module.exports = {
  BlockchainServiceError,
  createBlockchainService,
};
