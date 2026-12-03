[CmdletBinding()]
param(
  [string]$ProjectPath = 'C:\dev\securevote-blockchain',
  [string]$BackupRoot = 'C:\dev\securevote-backups'
)

# SecureVote remaining-project roadmap
# Step 2B: Local blockchain and smart-contract deployment support
#
# Updates only the separate C:\dev\securevote-blockchain project created by
# Step 2A. It does not modify the SecureVote backend, frontend, database,
# voters, elections, participation records, or anonymous ballots.

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Write-Utf8NoBom {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Path,

    [Parameter(Mandatory = $true)]
    [string]$Content
  )

  $encoding = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function Assert-CommandExists {
  param([string]$Name)

  if (-not (Get-Command $Name -ErrorAction SilentlyContinue)) {
    throw "$Name is required but was not found in PATH."
  }
}

function Invoke-NativeLogged {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Description,

    [Parameter(Mandatory = $true)]
    [string]$LogPath,

    [Parameter(Mandatory = $true)]
    [scriptblock]$Command
  )

  Write-Host ''
  Write-Host $Description -ForegroundColor Cyan

  # Windows PowerShell 5.1 can turn harmless native stderr warnings into
  # terminating errors. The program exit code is the authoritative result.
  $savedErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'

  try {
    $output = & $Command 2>&1
    $exitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $savedErrorActionPreference
  }

  $output | Tee-Object -FilePath $LogPath

  if ($exitCode -ne 0) {
    throw "$Description failed with exit code $exitCode. See: $LogPath"
  }
}

Assert-CommandExists -Name 'node.exe'
Assert-CommandExists -Name 'npm.cmd'
Assert-CommandExists -Name 'npx.cmd'

$nodeVersionText = (& node.exe --version).Trim().TrimStart('v')
$nodeVersion = [Version]$nodeVersionText
$minimumNodeVersion = [Version]'22.13.0'

if ($nodeVersion -lt $minimumNodeVersion) {
  throw "Hardhat 3 requires Node.js 22.13.0 or newer. Found: $nodeVersionText"
}

$projectPathResolved = [System.IO.Path]::GetFullPath($ProjectPath)
$backupRootResolved = [System.IO.Path]::GetFullPath($BackupRoot)

if (-not (Test-Path -LiteralPath $projectPathResolved -PathType Container)) {
  throw "Step 2A project was not found: $projectPathResolved"
}

$requiredProjectFiles = @(
  'package.json',
  'hardhat.config.ts',
  'contracts\SecureVoteBallotAnchor.sol',
  'contracts\SecureVoteBallotAnchor.t.sol'
)

foreach ($relativePath in $requiredProjectFiles) {
  $requiredPath = Join-Path $projectPathResolved $relativePath

  if (-not (Test-Path -LiteralPath $requiredPath -PathType Leaf)) {
    throw "Required Step 2A file is missing: $requiredPath"
  }
}

$packagePath = Join-Path $projectPathResolved 'package.json'
$package = Get-Content -LiteralPath $packagePath -Raw | ConvertFrom-Json

if (-not $package.devDependencies -or -not $package.devDependencies.hardhat) {
  throw 'Hardhat is not recorded in package.json. Complete Step 2A first.'
}

$hardhatVersionText = [string]$package.devDependencies.hardhat

if ($hardhatVersionText -notmatch '3') {
  throw "Step 2B requires Hardhat 3. Found package range: $hardhatVersionText"
}

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupPath = Join-Path $backupRootResolved "blockchain-step2b-$timestamp"
$reportPath = Join-Path $projectPathResolved 'reports'
$scriptPath = Join-Path $projectPathResolved 'scripts'
$deploymentPath = Join-Path $projectPathResolved 'deployments'

New-Item -ItemType Directory -Path $backupPath -Force | Out-Null
New-Item -ItemType Directory -Path $reportPath -Force | Out-Null
New-Item -ItemType Directory -Path $scriptPath -Force | Out-Null
New-Item -ItemType Directory -Path $deploymentPath -Force | Out-Null

$backupCandidates = @(
  'package.json',
  'package-lock.json',
  'hardhat.config.ts',
  'README.md',
  'Start-SecureVote-Blockchain.ps1',
  'Deploy-SecureVote-Contract.ps1',
  'Verify-SecureVote-Contract.ps1',
  'scripts\deploy-local.ts',
  'scripts\verify-local-deployment.ts',
  'scripts\smoke-deploy.ts'
)

foreach ($relativePath in $backupCandidates) {
  $sourcePath = Join-Path $projectPathResolved $relativePath

  if (Test-Path -LiteralPath $sourcePath -PathType Leaf) {
    $backupFilePath = Join-Path $backupPath $relativePath
    $backupFileParent = Split-Path -Parent $backupFilePath
    New-Item -ItemType Directory -Path $backupFileParent -Force | Out-Null
    Copy-Item -LiteralPath $sourcePath -Destination $backupFilePath -Force
  }
}

$hardhatConfig = @'
import hardhatEthers from "@nomicfoundation/hardhat-ethers";
import { defineConfig } from "hardhat/config";

export default defineConfig({
  plugins: [hardhatEthers],
  paths: {
    sources: "./contracts",
    cache: "./cache",
    artifacts: "./artifacts",
  },
  solidity: {
    version: "0.8.34",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    node: {
      type: "edr-simulated",
      chainType: "l1",
      chainId: 31337,
    },
    localhost: {
      type: "http",
      chainType: "l1",
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
  },
  test: {
    solidity: {
      isolate: true,
    },
  },
});
'@

$smokeDeploySource = @'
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
'@

$deployLocalSource = @'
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
'@

$verifyLocalSource = @'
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
'@

$startBlockchainScript = @'
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

if (-not (Test-Path -LiteralPath '.\hardhat.config.ts' -PathType Leaf)) {
  throw 'Run this helper from the SecureVote blockchain project.'
}

$rpcBody = '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'
$existingChain = $null

try {
  $existingChain = Invoke-RestMethod `
    -Uri 'http://127.0.0.1:8545' `
    -Method Post `
    -ContentType 'application/json' `
    -Body $rpcBody `
    -TimeoutSec 2
} catch {
  $existingChain = $null
}

if ($null -ne $existingChain -and $existingChain.result) {
  $chainId = [Convert]::ToInt64(
    ([string]$existingChain.result).Substring(2),
    16
  )

  if ($chainId -ne 31337) {
    throw "Port 8545 is already serving unexpected chain ID $chainId."
  }

  Write-Host 'SecureVote local blockchain is already running.' -ForegroundColor Green
  Write-Host 'Keep its original terminal open and use the deployment command.'
  return
}

Write-Host ''
Write-Host 'Starting the SecureVote local development blockchain...' -ForegroundColor Cyan
Write-Host 'RPC address: http://127.0.0.1:8545'
Write-Host 'Chain ID: 31337'
Write-Host ''
Write-Host 'Keep this terminal open. Press Ctrl+C only when you finish testing.' -ForegroundColor Yellow
Write-Host 'The displayed accounts and keys are development-only. Never send real funds to them.' -ForegroundColor Yellow
Write-Host ''

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  & npx.cmd hardhat node
  $exitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

if ($exitCode -ne 0) {
  throw "The local blockchain stopped with exit code $exitCode."
}
'@

$deployContractScript = @'
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

$rpcBody = '{"jsonrpc":"2.0","method":"eth_chainId","params":[],"id":1}'

try {
  $chain = Invoke-RestMethod `
    -Uri 'http://127.0.0.1:8545' `
    -Method Post `
    -ContentType 'application/json' `
    -Body $rpcBody `
    -TimeoutSec 3
} catch {
  throw 'The local blockchain is not running. Start it in Terminal 1 first.'
}

if (-not $chain.result) {
  throw 'The service on port 8545 did not return an Ethereum chain ID.'
}

$chainId = [Convert]::ToInt64(([string]$chain.result).Substring(2), 16)

if ($chainId -ne 31337) {
  throw "Expected local chain ID 31337, but received $chainId."
}

Write-Host ''
Write-Host 'Deploying the SecureVote proof contract...' -ForegroundColor Cyan

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  $deployOutput = & npx.cmd hardhat run scripts/deploy-local.ts --network localhost 2>&1
  $deployExitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

$deployOutput

if ($deployExitCode -ne 0) {
  throw "SecureVote contract deployment failed with exit code $deployExitCode."
}

Write-Host ''
Write-Host 'Verifying the saved deployment...' -ForegroundColor Cyan

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  $verifyOutput = & npx.cmd hardhat run scripts/verify-local-deployment.ts --network localhost 2>&1
  $verifyExitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

$verifyOutput

if ($verifyExitCode -ne 0) {
  throw "Deployment verification failed with exit code $verifyExitCode."
}

Write-Host ''
Write-Host 'Step 2B local deployment completed successfully.' -ForegroundColor Green
Write-Host 'Keep Terminal 1 open while using this local blockchain.'
Write-Host 'If the local blockchain is restarted, run this deployment helper again.'
'@

$verifyContractScript = @'
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

Set-Location -LiteralPath $PSScriptRoot

$savedErrorActionPreference = $ErrorActionPreference
$ErrorActionPreference = 'Continue'

try {
  $verifyOutput = & npx.cmd hardhat run scripts/verify-local-deployment.ts --network localhost 2>&1
  $verifyExitCode = $LASTEXITCODE
} finally {
  $ErrorActionPreference = $savedErrorActionPreference
}

$verifyOutput

if ($verifyExitCode -ne 0) {
  throw "Deployment verification failed with exit code $verifyExitCode."
}
'@

$readme = @'
# SecureVote Blockchain Proof Layer

This Hardhat project adds a tamper-evident proof layer for SecureVote.

## Privacy rule

The smart contract stores only:

- election ID
- Merkle root calculated from anonymous ballot hashes
- anonymous ballot count represented by the root
- blockchain timestamp

It never stores voter identities, candidate choices, passwords, OTPs, phone
numbers, email addresses, or individual ballot records.

## Security rule

Only the contract authority can add a batch proof. Existing proofs cannot be
updated or deleted, and duplicate roots for the same election are rejected.

## Step 2A checks

```powershell
npm run build
npm test
```

## Step 2B local deployment

Open Terminal 1 and run:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Start-SecureVote-Blockchain.ps1"
```

Keep Terminal 1 open. Open Terminal 2 and run:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Deploy-SecureVote-Contract.ps1"
```

You can verify the current deployment again with:

```powershell
powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Verify-SecureVote-Contract.ps1"
```

The local Hardhat blockchain is free and intended for development. Its state
exists while the node is running. If you stop and restart the node, deploy the
contract again. A shared public testnet comes in a later step.
'@

$hardhatConfigPath = Join-Path $projectPathResolved 'hardhat.config.ts'
$smokeDeployPath = Join-Path $scriptPath 'smoke-deploy.ts'
$deployLocalPath = Join-Path $scriptPath 'deploy-local.ts'
$verifyLocalPath = Join-Path $scriptPath 'verify-local-deployment.ts'
$startBlockchainPath = Join-Path $projectPathResolved 'Start-SecureVote-Blockchain.ps1'
$deployContractPath = Join-Path $projectPathResolved 'Deploy-SecureVote-Contract.ps1'
$verifyContractPath = Join-Path $projectPathResolved 'Verify-SecureVote-Contract.ps1'
$readmePath = Join-Path $projectPathResolved 'README.md'

Write-Utf8NoBom -Path $hardhatConfigPath -Content $hardhatConfig
Write-Utf8NoBom -Path $smokeDeployPath -Content $smokeDeploySource
Write-Utf8NoBom -Path $deployLocalPath -Content $deployLocalSource
Write-Utf8NoBom -Path $verifyLocalPath -Content $verifyLocalSource
Write-Utf8NoBom -Path $startBlockchainPath -Content $startBlockchainScript
Write-Utf8NoBom -Path $deployContractPath -Content $deployContractScript
Write-Utf8NoBom -Path $verifyContractPath -Content $verifyContractScript
Write-Utf8NoBom -Path $readmePath -Content $readme

Push-Location $projectPathResolved

try {
  Invoke-NativeLogged `
    -Description 'Installing the official Hardhat Ethers deployment connector...' `
    -LogPath (Join-Path $reportPath "step2b-npm-install-$timestamp.txt") `
    -Command {
      & npm.cmd install --save-dev '@nomicfoundation/hardhat-ethers' 'ethers'
    }

  Invoke-NativeLogged `
    -Description 'Compiling the SecureVote smart contract...' `
    -LogPath (Join-Path $reportPath "step2b-build-$timestamp.txt") `
    -Command {
      & npx.cmd hardhat build
    }

  Invoke-NativeLogged `
    -Description 'Rerunning the Step 2A privacy and authorization tests...' `
    -LogPath (Join-Path $reportPath "step2b-contract-tests-$timestamp.txt") `
    -Command {
      & npx.cmd hardhat test solidity
    }

  Invoke-NativeLogged `
    -Description 'Testing a temporary local smart-contract deployment...' `
    -LogPath (Join-Path $reportPath "step2b-smoke-deployment-$timestamp.txt") `
    -Command {
      & npx.cmd hardhat run scripts/smoke-deploy.ts
    }
} catch {
  Write-Host ''
  Write-Host 'Blockchain local-deployment installation stopped safely.' -ForegroundColor Red
  Write-Host 'The SecureVote backend, frontend, database, and voting data were not changed.'
  Write-Host "The blockchain project backup is at: $backupPath"
  throw
} finally {
  Pop-Location
}

$savedContract = Get-Content `
  -LiteralPath (Join-Path $projectPathResolved 'contracts\SecureVoteBallotAnchor.sol') `
  -Raw

$privacyPreserved =
  $savedContract.Contains('bytes32 merkleRoot') -and
  -not ($savedContract -match '\bvoterId\b|\bcandidateId\b|\bphoneNumber\b|\bemailAddress\b')

$configSaved = Get-Content -LiteralPath $hardhatConfigPath -Raw
$localNodeConfigured =
  $configSaved.Contains('chainId: 31337') -and
  $configSaved.Contains('http://127.0.0.1:8545')

$deploymentHelpersCreated =
  (Test-Path -LiteralPath $startBlockchainPath -PathType Leaf) -and
  (Test-Path -LiteralPath $deployContractPath -PathType Leaf) -and
  (Test-Path -LiteralPath $verifyContractPath -PathType Leaf)

$summary = [PSCustomObject]@{
  EthersConnectorInstalled = $true
  LocalChainId = 31337
  LocalNodeConfigured = $localNodeConfigured
  DeploymentHelpersCreated = $deploymentHelpersCreated
  SmartContractCompiled = $true
  ContractTestsPassed = $true
  TemporaryDeploymentPassed = $true
  ContractAuthorityVerified = $true
  BallotPrivacyPreserved = $privacyPreserved
  ExistingBackendUnchanged = $true
  ExistingFrontendUnchanged = $true
  ExistingVotingDataUnchanged = $true
  BackupPath = $backupPath
}

$summaryFilePath = Join-Path $reportPath "step2b-summary-$timestamp.json"
Write-Utf8NoBom `
  -Path $summaryFilePath `
  -Content ($summary | ConvertTo-Json -Depth 4)

Write-Host ''
Write-Host 'SecureVote Blockchain Local Deployment Step 2B installed successfully.' -ForegroundColor Green
Write-Host "Blockchain project: $projectPathResolved"
Write-Host "Backup created at: $backupPath"
Write-Host "Report created at: $summaryFilePath"
Write-Host ''

$summary | Format-List

Write-Host ''
Write-Host 'NEXT - Terminal 1 (keep it open):' -ForegroundColor Yellow
Write-Host 'powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Start-SecureVote-Blockchain.ps1"'
Write-Host ''
Write-Host 'THEN - Terminal 2:' -ForegroundColor Yellow
Write-Host 'powershell -ExecutionPolicy Bypass -File "C:\dev\securevote-blockchain\Deploy-SecureVote-Contract.ps1"'
Write-Host ''
Write-Host 'The local blockchain is free. Stopping it resets its development state.'
