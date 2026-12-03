import { network } from "hardhat";

const { ethers, networkName } = await network.create();
const [deployer] = await ethers.getSigners();

if (deployer === undefined) {
  throw new Error("No local deployment account is available");
}

const contract = await ethers.deployContract(
  "SecureVoteBallotAnchor",
  [],
  deployer,
);

await contract.waitForDeployment();

const address = await contract.getAddress();
const authority = await contract.authority();
const code = await ethers.provider.getCode(address);
const anchorCount = await contract.getAnchorCount(1n);

if (code === "0x") {
  throw new Error("The temporary deployment has no contract code");
}

if (authority.toLowerCase() !== deployer.address.toLowerCase()) {
  throw new Error("The deployed authority does not match the deployer");
}

if (anchorCount !== 0n) {
  throw new Error("A new contract must begin with zero ballot anchors");
}

console.log("Temporary SecureVote deployment passed");
console.log("Network:", networkName);
console.log("Contract:", address);
console.log("Authority:", authority);
console.log("Stored voter identities: none");
console.log("Stored ballot choices: none");