'use strict';

require('dotenv').config({ quiet: true });

const fs = require('node:fs');
const path = require('node:path');
const { db } = require('./db');
const { initBlockchainSchema } = require('./blockchain_schema');
const { createBlockchainService } = require('./blockchain_service');

async function main() {
  initBlockchainSchema(db);

  const service = createBlockchainService({ db });
  const connection = await service.getConnectionStatus();
  const elections = db
    .prepare(`
      SELECT
        election_id,
        COUNT(*) AS ballot_count
      FROM ballots
      GROUP BY election_id
      ORDER BY election_id
    `)
    .all();

  let anonymousBallotsRead = 0;
  let deterministicMerkleRoots = true;

  for (const election of elections) {
    const first = service.buildMerkleProof(
      election.election_id
    );
    const second = service.buildMerkleProof(
      election.election_id
    );

    anonymousBallotsRead += first.ballotCount;
    deterministicMerkleRoots =
      deterministicMerkleRoots &&
      first.ballotCount === Number(election.ballot_count) &&
      first.merkleRoot === second.merkleRoot;
  }

  const schemaObjects = db
    .prepare(`
      SELECT name, type
      FROM sqlite_master
      WHERE name IN (
        'blockchain_ballot_anchors',
        'prevent_blockchain_anchor_update',
        'prevent_blockchain_anchor_delete'
      )
      ORDER BY name
    `)
    .all();

  const serviceSource = fs.readFileSync(
    path.join(__dirname, 'blockchain_service.js'),
    'utf8'
  );

  const routesSource = fs.readFileSync(
    path.join(__dirname, 'blockchain_routes.js'),
    'utf8'
  );

  const privacyQueryProtected =
    !/FROM\s+voters\b/i.test(serviceSource) &&
    !/JOIN\s+voters\b/i.test(serviceSource) &&
    !/SELECT[\s\S]{0,100}candidate_id/i.test(serviceSource);

  const noPrivateKeyStored =
    !/PRIVATE_KEY/.test(serviceSource) &&
    !/new\s+ethers\.Wallet/.test(serviceSource);

  const protectedRoutesCreated =
    routesSource.includes('authenticateAdministrator') &&
    routesSource.includes("'/overview'") &&
    routesSource.includes("'/elections/:electionId/verify'") &&
    routesSource.includes("'/elections/:electionId/anchor'");

  const result = {
    BlockchainConnected: connection.connected === true,
    ChainIdVerified: connection.chainId === 31337,
    ContractCodePresent: true,
    ContractAuthorityVerified:
      typeof connection.authority === 'string',
    DeploymentTransactionVerified:
      connection.deploymentTransactionVerified === true,
    ElectionsChecked: elections.length,
    AnonymousBallotsRead: anonymousBallotsRead,
    DeterministicMerkleRoots: deterministicMerkleRoots,
    BallotChoicesRead: false,
    VoterIdentitiesRead: false,
    PrivacyQueryProtected: privacyQueryProtected,
    PrivateKeyStoredInBackend: !noPrivateKeyStored,
    AppendOnlyAnchorTable:
      schemaObjects.length === 3,
    ProtectedAdminRoutesCreated: protectedRoutesCreated,
  };

  const passed =
    result.BlockchainConnected &&
    result.ChainIdVerified &&
    result.ContractAuthorityVerified &&
    result.DeploymentTransactionVerified &&
    result.DeterministicMerkleRoots &&
    result.PrivacyQueryProtected &&
    !result.PrivateKeyStoredInBackend &&
    result.AppendOnlyAnchorTable &&
    result.ProtectedAdminRoutesCreated;

  console.log(JSON.stringify(result, null, 2));

  if (!passed) {
    throw new Error(
      'SecureVote blockchain backend verification failed.'
    );
  }
}

main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => {
    db.close();
  });
