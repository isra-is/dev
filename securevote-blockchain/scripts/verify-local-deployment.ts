import fs from "node:fs";
import path from "node:path";
import { network } from "hardhat";

type DeploymentRecord = {
  chainId: number;
  contractName: string;
  contractAddress: string;
  authority: string;
  deploymentTransactionHash: string;
};

const deploymentFile = path.join(
  process.cwd(),
  "deployments",
  "localhost.json",
);

if (!fs.existsSync(deploymentFile)) {
  throw new Error(
    "deployments/localhost.json is missing. Deploy the contract first.",
  );
}

const deployment = JSON.parse(
  fs.readFileSync(deploymentFile, "utf8"),
) as DeploymentRecord;

const { ethers, networkName } = await network.create();
const providerNetwork = await ethers.provider.getNetwork();
const code = await ethers.provider.getCode(deployment.contractAddress);

if (networkName !== "localhost") {
  throw new Error(`Expected localhost network, received ${networkName}`);
}

if (Number(providerNetwork.chainId) !== deployment.chainId) {
  throw new Error("The running blockchain chain ID does not match deployment");
}

if (code === "0x") {
  throw new Error(
    "No contract exists at the saved address. The local chain may have restarted; deploy again.",
  );
}

const contract = await ethers.getContractAt(
  deployment.contractName,
  deployment.contractAddress,
);

const authority = await contract.authority();

if (authority.toLowerCase() !== deployment.authority.toLowerCase()) {
  throw new Error("Saved and on-chain authority values do not match");
}

const transaction = await ethers.provider.getTransaction(
  deployment.deploymentTransactionHash,
);

if (transaction === null) {
  throw new Error("The recorded deployment transaction was not found");
}

console.log("SecureVote local deployment verified");
console.log("Network:", networkName);
console.log("Chain ID:", providerNetwork.chainId.toString());
console.log("Contract address:", deployment.contractAddress);
console.log("Authority:", authority);
console.log("Contract code present: yes");
console.log("Deployment transaction present: yes");