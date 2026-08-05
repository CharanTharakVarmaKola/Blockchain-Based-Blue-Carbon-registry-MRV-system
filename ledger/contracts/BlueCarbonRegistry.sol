// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title BlueCarbonRegistry
 * @dev On-chain registry for Blue Carbon Offset Credits minted on EVM networks (e.g. Polygon Amoy).
 * Evidence payload hashes are anchored permanently on-chain while raw data remains off-chain.
 */
contract BlueCarbonRegistry {
    struct CreditToken {
        uint256 id;
        string plotId;
        string period;
        uint256 tCO2e; // Scaled by 1000 (e.g. 52500 = 52.5 tCO2e)
        string verifier;
        bytes32 evidenceHash;
        uint256 timestamp;
        address owner;
    }

    uint256 private _nextTokenId = 1;
    address public registryAdmin;

    mapping(uint256 => CreditToken) public credits;
    mapping(bytes32 => bool) public evidenceAnchored;

    event CreditMinted(
        uint256 indexed tokenId,
        string plotId,
        string period,
        uint256 tCO2e,
        string verifier,
        bytes32 evidenceHash,
        address indexed recipient
    );

    modifier onlyAdmin() {
        require(msg.sender == registryAdmin, "Caller is not registry admin");
        _;
    }

    constructor() {
        registryAdmin = msg.sender;
    }

    /**
     * @dev Mint a new Blue Carbon credit token after independent verification.
     */
    function mintCredit(
        string memory plotId,
        string memory period,
        uint256 tCO2eScaled,
        string memory verifier,
        bytes32 evidenceHash,
        address recipient
    ) external onlyAdmin returns (uint256) {
        require(bytes(plotId).length > 0, "Plot ID required");
        require(bytes(period).length > 0, "Period required");
        require(tCO2eScaled > 0, "tCO2e must be greater than zero");
        require(evidenceHash != bytes32(0), "Evidence hash required");
        require(!evidenceAnchored[evidenceHash], "Evidence hash already anchored");

        uint256 tokenId = _nextTokenId++;
        credits[tokenId] = CreditToken({
            id: tokenId,
            plotId: plotId,
            period: period,
            tCO2e: tCO2eScaled,
            verifier: verifier,
            evidenceHash: evidenceHash,
            timestamp: block.timestamp,
            owner: recipient
        });

        evidenceAnchored[evidenceHash] = true;

        emit CreditMinted(
            tokenId,
            plotId,
            period,
            tCO2eScaled,
            verifier,
            evidenceHash,
            recipient
        );

        return tokenId;
    }

    /**
     * @dev Retrieve credit token details by token ID.
     */
    function getCredit(uint256 tokenId) external view returns (CreditToken memory) {
        require(credits[tokenId].id != 0, "Credit token does not exist");
        return credits[tokenId];
    }
}
