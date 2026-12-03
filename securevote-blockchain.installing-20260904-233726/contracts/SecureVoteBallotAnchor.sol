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