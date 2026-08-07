// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/access/Ownable.sol";

/**
 * @title BlueCarbonRegistry
 * @dev On-chain registry for Blue Carbon Offset Credits minted on EVM networks (e.g. Polygon Amoy).
 * Evidence payload hashes are anchored permanently on-chain while raw data remains off-chain.
 * Inherits OpenZeppelin Ownable for role-based access control.
 */
contract BlueCarbonRegistry is Ownable {
    struct CreditToken {
        uint256 id;
        uint256 plotId;
        uint256 amount;
        string evidenceHash;
        uint256 timestamp;
        address owner;
    }

    uint256 private _nextTokenId = 1;
    uint256 public creditCount;

    mapping(uint256 => CreditToken) public credits;
    mapping(string => bool) public evidenceAnchored;

    event CreditMinted(
        uint256 indexed tokenId,
        uint256 plotId,
        uint256 amount,
        string evidenceHash,
        address indexed recipient
    );

    constructor() Ownable(msg.sender) {}

    /**
     * @dev Mint a new Blue Carbon credit token after independent verification.
     * @param to Recipient address for the minted credit.
     * @param plotId Unique plot identifier.
     * @param amount Amount of tCO2e credits to mint (scaled by 1000).
     * @param evidenceHash SHA-256 hash of the off-chain evidence bundle.
     */
    function mintCredit(
        address to,
        uint256 plotId,
        uint256 amount,
        string memory evidenceHash
    ) external onlyOwner returns (uint256) {
        require(to != address(0), "Recipient required");
        require(plotId > 0, "Plot ID required");
        require(amount > 0, "Amount must be greater than zero");
        require(bytes(evidenceHash).length > 0, "Evidence hash required");
        require(!evidenceAnchored[evidenceHash], "Evidence hash already anchored");

        uint256 tokenId = _nextTokenId++;
        credits[tokenId] = CreditToken({
            id: tokenId,
            plotId: plotId,
            amount: amount,
            evidenceHash: evidenceHash,
            timestamp: block.timestamp,
            owner: to
        });

        evidenceAnchored[evidenceHash] = true;
        creditCount++;

        emit CreditMinted(tokenId, plotId, amount, evidenceHash, to);

        return tokenId;
    }

    /**
     * @dev Retrieve credit token details by token ID.
     */
    function getCredit(uint256 tokenId) external view returns (CreditToken memory) {
        require(credits[tokenId].id != 0, "Credit token does not exist");
        return credits[tokenId];
    }

    /**
     * @dev Retrieve all minted credit metadata for ledger reads.
     */
    function getAllCredits()
        external
        view
        returns (
            uint256[] memory tokenIds,
            uint256[] memory plotIds,
            uint256[] memory amounts,
            string[] memory evidenceHashes,
            uint256[] memory timestamps,
            address[] memory owners
        )
    {
        uint256 count = creditCount;
        tokenIds = new uint256[](count);
        plotIds = new uint256[](count);
        amounts = new uint256[](count);
        evidenceHashes = new string[](count);
        timestamps = new uint256[](count);
        owners = new address[](count);

        for (uint256 i = 0; i < count; i++) {
            uint256 tokenId = i + 1;
            CreditToken memory credit = credits[tokenId];
            tokenIds[i] = credit.id;
            plotIds[i] = credit.plotId;
            amounts[i] = credit.amount;
            evidenceHashes[i] = credit.evidenceHash;
            timestamps[i] = credit.timestamp;
            owners[i] = credit.owner;
        }
    }
}
