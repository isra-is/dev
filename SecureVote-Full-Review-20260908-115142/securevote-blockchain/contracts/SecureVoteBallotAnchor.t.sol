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