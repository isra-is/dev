[CmdletBinding()]
param(
  [string]$ProjectPath = 'C:\dev\securevote-blockchain'
)

# SecureVote remaining-project roadmap
# Step 2A: Blockchain foundation
#
# Creates and tests a separate Hardhat 3 smart-contract project.
# It does not modify C:\dev\backend or C:\dev\voting-app.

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

if (Test-Path -LiteralPath $projectPathResolved) {
  throw "The blockchain folder already exists, so nothing was overwritten: $projectPathResolved"
}

$projectParent = Split-Path -Parent $projectPathResolved

if ([string]::IsNullOrWhiteSpace($projectParent)) {
  throw 'The blockchain project must have a valid parent folder.'
}

New-Item -ItemType Directory -Path $projectParent -Force | Out-Null

$timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$stagingPath = "$projectPathResolved.installing-$timestamp"

New-Item -ItemType Directory -Path $stagingPath -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stagingPath 'contracts') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stagingPath 'reports') -Force | Out-Null

$packageJson = @'
{
  "name": "securevote-blockchain",
  "version": "1.0.0",
  "private": true,
  "description": "Privacy-preserving blockchain proof layer for SecureVote",
  "type": "module",
  "scripts": {
    "build": "hardhat build",
    "test": "hardhat test solidity",
    "clean": "hardhat clean"
  }
}
'@

$hardhatConfig = @'
import { defineConfig } from "hardhat/config";

export default defineConfig({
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
  test: {
    solidity: {
      isolate: true,
    },
  },
});
'@

$contractSource = @'
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

/// @title SecureVote Ballot Proof Anchor
/// @notice Stores privacy-preserving batch proofs for SecureVote elections.
/// @dev No voter identity, candidate choice, phone number, email address,
///      password, OTP, or individual ballot is stored in this contract.
contract SecureVoteBallotAnchor {
    struct BallotBatchAnchor {
        bytes32 merkleRoot;
        uint64 ballotCount;
        uint64 anchoredAt;
    }

    address public immutable authority;

    mapping(uint256 electionId => BallotBatchAnchor[] anchors)
        private electionAnchors;

    mapping(uint256 electionId => mapping(bytes32 merkleRoot => bool anchored))
        public isRootAnchored;

    event BallotBatchAnchored(
        uint256 indexed electionId,
        uint256 indexed batchIndex,
        bytes32 indexed merkleRoot,
        uint64 ballotCount,
        uint64 anchoredAt
    );

    error NotAuthority();
    error EmptyBallotBatch();
    error InvalidMerkleRoot();
    error MerkleRootAlreadyAnchored();
    error AnchorIndexOutOfRange();

    modifier onlyAuthority() {
        if (msg.sender != authority) {
            revert NotAuthority();
        }
        _;
    }

    constructor() {
        authority = msg.sender;
    }

    /// @notice Permanently anchors one batch of anonymous ballot hashes.
    /// @param electionId Public database identifier of the election.
    /// @param merkleRoot Merkle root calculated from anonymous ballot hashes.
    /// @param ballotCount Number of anonymous ballots represented by the root.
    function anchorBallotBatch(
        uint256 electionId,
        bytes32 merkleRoot,
        uint64 ballotCount
    ) external onlyAuthority {
        if (ballotCount == 0) {
            revert EmptyBallotBatch();
        }

        if (merkleRoot == bytes32(0)) {
            revert InvalidMerkleRoot();
        }

        if (isRootAnchored[electionId][merkleRoot]) {
            revert MerkleRootAlreadyAnchored();
        }

        uint64 anchoredAt = uint64(block.timestamp);
        uint256 batchIndex = electionAnchors[electionId].length;

        electionAnchors[electionId].push(
            BallotBatchAnchor({
                merkleRoot: merkleRoot,
                ballotCount: ballotCount,
                anchoredAt: anchoredAt
            })
        );

        isRootAnchored[electionId][merkleRoot] = true;

        emit BallotBatchAnchored(
            electionId,
            batchIndex,
            merkleRoot,
            ballotCount,
            anchoredAt
        );
    }

    function getAnchorCount(uint256 electionId)
        external
        view
        returns (uint256)
    {
        return electionAnchors[electionId].length;
    }

    function getAnchor(uint256 electionId, uint256 batchIndex)
        external
        view
        returns (BallotBatchAnchor memory)
    {
        if (batchIndex >= electionAnchors[electionId].length) {
            revert AnchorIndexOutOfRange();
        }

        return electionAnchors[electionId][batchIndex];
    }

    function verifyBallotBatch(uint256 electionId, bytes32 merkleRoot)
        external
        view
        returns (bool)
    {
        return isRootAnchored[electionId][merkleRoot];
    }
}
'@

$testSource = @'
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.34;

import { SecureVoteBallotAnchor } from "./SecureVoteBallotAnchor.sol";

contract UnauthorizedAnchorCaller {
    function tryToAnchor(
        SecureVoteBallotAnchor anchor,
        uint256 electionId,
        bytes32 merkleRoot,
        uint64 ballotCount
    ) external returns (bool) {
        (bool succeeded,) = address(anchor).call(
            abi.encodeCall(
                anchor.anchorBallotBatch,
                (electionId, merkleRoot, ballotCount)
            )
        );

        return succeeded;
    }
}

contract SecureVoteBallotAnchorTest {
    SecureVoteBallotAnchor private anchor;

    function setUp() public {
        anchor = new SecureVoteBallotAnchor();
    }

    function test_AuthorityIsTheDeployer() public view {
        require(
            anchor.authority() == address(this),
            "The deployer must be the anchoring authority"
        );
    }

    function test_AuthorizedBatchCanBeAnchoredAndVerified() public {
        bytes32 root = keccak256("securevote-election-1-batch-1");

        anchor.anchorBallotBatch(1, root, 2);

        require(anchor.getAnchorCount(1) == 1, "Expected one anchor");
        require(anchor.verifyBallotBatch(1, root), "Root should verify");

        SecureVoteBallotAnchor.BallotBatchAnchor memory stored =
            anchor.getAnchor(1, 0);

        require(stored.merkleRoot == root, "Stored root mismatch");
        require(stored.ballotCount == 2, "Stored ballot count mismatch");
        require(stored.anchoredAt > 0, "Anchor timestamp is missing");
    }

    function test_ZeroRootIsRejected() public {
        (bool succeeded,) = address(anchor).call(
            abi.encodeCall(
                anchor.anchorBallotBatch,
                (1, bytes32(0), uint64(2))
            )
        );

        require(!succeeded, "A zero Merkle root must be rejected");
    }

    function test_EmptyBatchIsRejected() public {
        bytes32 root = keccak256("empty-batch");

        (bool succeeded,) = address(anchor).call(
            abi.encodeCall(
                anchor.anchorBallotBatch,
                (1, root, uint64(0))
            )
        );

        require(!succeeded, "An empty ballot batch must be rejected");
    }

    function test_DuplicateRootIsRejectedForSameElection() public {
        bytes32 root = keccak256("duplicate-root");
        anchor.anchorBallotBatch(1, root, 2);

        (bool succeeded,) = address(anchor).call(
            abi.encodeCall(
                anchor.anchorBallotBatch,
                (1, root, uint64(2))
            )
        );

        require(!succeeded, "A duplicate root must be rejected");
        require(anchor.getAnchorCount(1) == 1, "Duplicate changed state");
    }

    function test_UnauthorizedCallerIsRejected() public {
        UnauthorizedAnchorCaller attacker = new UnauthorizedAnchorCaller();
        bytes32 root = keccak256("unauthorized-root");

        bool succeeded = attacker.tryToAnchor(anchor, 1, root, 2);

        require(!succeeded, "An unauthorized account anchored a batch");
        require(anchor.getAnchorCount(1) == 0, "Unauthorized state change");
    }

    function test_SameRootMayBeUsedByDifferentElections() public {
        bytes32 root = keccak256("domain-separated-root");

        anchor.anchorBallotBatch(1, root, 2);
        anchor.anchorBallotBatch(2, root, 3);

        require(anchor.verifyBallotBatch(1, root), "Election 1 missing");
        require(anchor.verifyBallotBatch(2, root), "Election 2 missing");
    }

    function test_UnknownRootDoesNotVerify() public view {
        bytes32 unknownRoot = keccak256("not-anchored");
        require(
            !anchor.verifyBallotBatch(1, unknownRoot),
            "An unknown root must not verify"
        );
    }
}
'@

$gitignore = @'
node_modules/
artifacts/
cache/
coverage/
*.log
.env
.env.*
!.env.example
'@

$readme = @'
# SecureVote Blockchain Proof Layer

This Hardhat project stores tamper-evident proofs of anonymous ballot batches.

## Privacy rule

The blockchain stores only:

- election ID
- Merkle root of anonymous ballot hashes
- number of ballots in the batch
- blockchain timestamp

It never stores voter identities, candidate choices, passwords, OTPs, phone
numbers, email addresses, or individual ballot records.

## Security rule

Only the deployed contract authority can add a batch proof. Existing proofs
cannot be updated or deleted, and duplicate roots for the same election are
rejected.

## Commands

```powershell
npm run build
npm test
```

This is Roadmap Step 2A. Backend connection, local-node deployment, Merkle-root
generation, and the administrator blockchain verification UI follow in later
Step 2 substeps.
'@

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath 'package.json') `
  -Content $packageJson

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath 'hardhat.config.ts') `
  -Content $hardhatConfig

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath 'contracts\SecureVoteBallotAnchor.sol') `
  -Content $contractSource

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath 'contracts\SecureVoteBallotAnchor.t.sol') `
  -Content $testSource

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath '.gitignore') `
  -Content $gitignore

Write-Utf8NoBom `
  -Path (Join-Path $stagingPath 'README.md') `
  -Content $readme

Push-Location $stagingPath

try {
  Write-Host ''
  Write-Host 'Installing Hardhat 3...' -ForegroundColor Cyan

  # Windows PowerShell 5.1 can convert harmless native-program warnings from
  # stderr into terminating errors when ErrorActionPreference is Stop. Use the
  # process exit code as the authoritative success/failure signal instead.
  $savedErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'

  try {
    $installOutput = & npm.cmd install --save-dev 'hardhat@^3' 2>&1
    $installExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $savedErrorActionPreference
  }

  $installOutput | Tee-Object -FilePath (Join-Path $stagingPath 'reports\npm-install.txt')

  if ($installExitCode -ne 0) {
    throw "Hardhat installation failed with exit code $installExitCode."
  }

  Write-Host ''
  Write-Host 'Compiling the SecureVote smart contract...' -ForegroundColor Cyan

  $savedErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'

  try {
    $buildOutput = & npx.cmd hardhat build 2>&1
    $buildExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $savedErrorActionPreference
  }

  $buildOutput | Tee-Object -FilePath (Join-Path $stagingPath 'reports\hardhat-build.txt')

  if ($buildExitCode -ne 0) {
    throw "Smart-contract compilation failed with exit code $buildExitCode."
  }

  Write-Host ''
  Write-Host 'Running privacy and authorization contract tests...' -ForegroundColor Cyan

  $savedErrorActionPreference = $ErrorActionPreference
  $ErrorActionPreference = 'Continue'

  try {
    $testOutput = & npx.cmd hardhat test solidity 2>&1
    $testExitCode = $LASTEXITCODE
  } finally {
    $ErrorActionPreference = $savedErrorActionPreference
  }

  $testOutput | Tee-Object -FilePath (Join-Path $stagingPath 'reports\hardhat-tests.txt')

  if ($testExitCode -ne 0) {
    throw "Smart-contract tests failed with exit code $testExitCode."
  }
} catch {
  Write-Host ''
  Write-Host 'Blockchain foundation installation stopped safely.' -ForegroundColor Red
  Write-Host "The existing SecureVote backend and frontend were not changed."
  Write-Host "Diagnostic files remain at: $stagingPath"
  throw
} finally {
  Pop-Location
}

$contractPath = Join-Path $stagingPath 'contracts\SecureVoteBallotAnchor.sol'
$savedContract = Get-Content -LiteralPath $contractPath -Raw

$privacyPreserved =
  $savedContract.Contains('bytes32 merkleRoot') -and
  -not ($savedContract -match '\bvoterId\b|\bcandidateId\b|\bphoneNumber\b|\bemailAddress\b')

$authorityProtected =
  $savedContract.Contains('modifier onlyAuthority()') -and
  $savedContract.Contains('external onlyAuthority')

$duplicateRootBlocked =
  $savedContract.Contains('MerkleRootAlreadyAnchored') -and
  $savedContract.Contains('isRootAnchored[electionId][merkleRoot]')

$manifestPath = Join-Path $stagingPath 'reports\source-manifest.sha256.txt'
$manifestLines = Get-ChildItem `
  -LiteralPath $stagingPath `
  -Recurse `
  -File |
  Where-Object {
    $_.FullName -notmatch '\\node_modules\\' -and
    $_.FullName -notmatch '\\artifacts\\' -and
    $_.FullName -notmatch '\\cache\\' -and
    $_.FullName -ne $manifestPath
  } |
  Sort-Object FullName |
  ForEach-Object {
    $relativePath = $_.FullName.Substring($stagingPath.Length).TrimStart('\')
    $hash = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
    "$hash  $relativePath"
  }

Write-Utf8NoBom -Path $manifestPath -Content ($manifestLines -join "`r`n")

$summary = [PSCustomObject]@{
  BlockchainProjectCreated = $true
  Hardhat3Installed = $true
  SmartContractCompiled = $true
  ContractTestsPassed = $true
  BallotPrivacyPreserved = $privacyPreserved
  AuthorityOnlyAnchoring = $authorityProtected
  DuplicateRootProtection = $duplicateRootBlocked
  ExistingBackendUnchanged = $true
  ExistingFrontendUnchanged = $true
}

$summaryPath = Join-Path $stagingPath 'reports\foundation-summary.json'
Write-Utf8NoBom `
  -Path $summaryPath `
  -Content ($summary | ConvertTo-Json -Depth 4)

Move-Item -LiteralPath $stagingPath -Destination $projectPathResolved

Write-Host ''
Write-Host 'SecureVote Blockchain Foundation Step 2A installed successfully.' -ForegroundColor Green
Write-Host "Project created at: $projectPathResolved"
Write-Host 'The existing backend, database, ballots, voters, election, and frontend were not changed.'
Write-Host ''

$summary | Format-List
