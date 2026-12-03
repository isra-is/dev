import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";

const { ethers, networkName } = await network.create();
const [deployer] = await ethers.getSigners();

if (deployer === undefined) {
  throw new Error("No deployment account is available from the local node");
}

console.log(`Deploying SecureVoteBallotAnchor to ${networkName}...`);

const contract = await ethers.deployContract(
  "SecureVoteBallotAnchor",
  [],
  deployer,
);

const deploymentTransaction = contract.deploymentTransaction();

if (deploymentTransaction === null) {
  throw new Error("Deployment transaction was not created");
}

console.log("Waiting for the deployment transaction to be confirmed...");
await contract.waitForDeployment();

const receipt = await deploymentTransaction.wait();

if (receipt === null) {
  throw new Error("Deployment transaction receipt is unavailable");
}

const address = await contract.getAddress();
const authority = await contract.authority();
const code = await ethers.provider.getCode(address);
const providerNetwork = await ethers.provider.getNetwork();
const block = await ethers.provider.getBlock(receipt.blockNumber);

if (code === "0x") {
  throw new Error("The deployed address contains no contract code");
}

if (authority.toLowerCase() !== deployer.address.toLowerCase()) {
  throw new Error("Contract authority verification failed");
}

const deploymentDirectory = path.join(process.cwd(), "deployments");
fs.mkdirSync(deploymentDirectory, { recursive: true });

const deploymentFile = path.join(
  deploymentDirectory,
  `${networkName}.json`,
);

const deploymentRecord = {
  schemaVersion: 1,
  network: networkName,
  rpcUrl: "http://127.0.0.1:8545",
  chainId: Number(providerNetwork.chainId),
  contractName: "SecureVoteBallotAnchor",
  contractAddress: address,
  authority,
  deploymentTransactionHash: deploymentTransaction.hash,
  deploymentBlockNumber: receipt.blockNumber,
  blockchainTimestamp:
    block === null ? null : new Date(Number(block.timestamp) * 1000).toISOString(),
  artifact:
    "artifacts/contracts/SecureVoteBallotAnchor.sol/SecureVoteBallotAnchor.json",
  privacy: {
    voterIdentitiesStored: false,
    candidateChoicesStored: false,
    individualBallotsStored: false,
  },
};

fs.writeFileSync(
  deploymentFile,
  `${JSON.stringify(deploymentRecord, null, 2)}\n`,
  "utf8",
);

console.log("");
console.log("SecureVote contract deployed successfully");
console.log("Contract address:", address);
console.log("Authority:", authority);
console.log("Chain ID:", providerNetwork.chainId.toString());
console.log("Transaction:", deploymentTransaction.hash);
console.log("Deployment record:", deploymentFile);
console.log("No voter identity or ballot choice was written to the blockchain");