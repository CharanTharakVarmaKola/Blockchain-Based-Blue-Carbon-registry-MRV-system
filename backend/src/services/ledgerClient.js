import { ethers } from "ethers";
import { createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const abiPath = path.resolve(__dirname, "../abi/BlueCarbonRegistry.json");

const AMOY_RPC_URL = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/";

let provider;
let signer;
let contract;

/**
 * Convert a string plotId to a uint256-compatible BigInt using SHA-256.
 * The contract stores uint256 plotId, but the app uses string identifiers.
 * We hash the string and take the first 8 bytes as a numeric ID.
 */
function plotIdToUint256(plotId) {
  const num = Number(plotId);
  if (!Number.isNaN(num) && num > 0) return BigInt(num);
  const hash = createHash("sha256").update(String(plotId)).digest("hex");
  return BigInt("0x" + hash.slice(0, 16));
}

function loadContract() {
  if (contract) return contract;

  const blueCarbonRegistryAddress = process.env.BLUE_CARBON_REGISTRY_ADDRESS;
  const amoyPrivateKey = process.env.AMOY_PRIVATE_KEY;

  if (!blueCarbonRegistryAddress) {
    console.warn("BLUE_CARBON_REGISTRY_ADDRESS not set. Blockchain features disabled.");
    return null;
  }
  if (!amoyPrivateKey) {
    console.warn("AMOY_PRIVATE_KEY not set. Blockchain features disabled.");
    return null;
  }
  if (!existsSync(abiPath)) {
    console.warn(`ABI file not found at ${abiPath}. Run deploy script first.`);
    return null;
  }

  try {
    const abiJson = JSON.parse(readFileSync(abiPath, "utf-8"));
    const abi = abiJson.abi;

    provider = new ethers.JsonRpcProvider(AMOY_RPC_URL);
    signer = new ethers.Wallet(amoyPrivateKey, provider);
    contract = new ethers.Contract(blueCarbonRegistryAddress, abi, signer);

    return contract;
  } catch (error) {
    console.warn("Failed to load contract:", error.message);
    return null;
  }
}

export async function mintCreditOnChain(plotId, amount, evidenceHash) {
  const contractInstance = loadContract();
  if (!contractInstance) {
    throw new Error("Blockchain not configured. Contract address or ABI missing.");
  }

  const recipient = signer.address;
  const formattedHash = evidenceHash.startsWith("0x") ? evidenceHash : `0x${evidenceHash}`;
  const amountScaled = Math.round(amount * 1000);

  const tx = await contractInstance.mintCredit(
    recipient,
    plotIdToUint256(plotId),
    BigInt(amountScaled),
    formattedHash
  );

  const receipt = await tx.wait();

  let tokenId = null;
  for (const log of receipt.logs) {
    try {
      const parsed = contractInstance.interface.parseLog(log);
      if (parsed && parsed.name === "CreditMinted") {
        tokenId = Number(parsed.args.tokenId);
        break;
      }
    } catch {
      continue;
    }
  }

  return {
    txHash: tx.hash,
    tokenId,
  };
}

export async function getLedger() {
  const contractInstance = loadContract();
  if (!contractInstance) {
    return [];
  }

  try {
    const result = await contractInstance.getAllCredits();
    const credits = [];

    for (let i = 0; i < result.tokenIds.length; i++) {
      const tokenId = Number(result.tokenIds[i]);
      const evidenceHash = result.evidenceHashes[i];

      let txHash = null;
      try {
        const filter = contractInstance.filters.CreditMinted(tokenId);
        const events = await contractInstance.queryFilter(filter, 0, "latest");
        if (events.length > 0) {
          txHash = events[events.length - 1].transactionHash;
        }
      } catch {
        txHash = null;
      }

      credits.push({
        tokenId,
        plotId: Number(result.plotIds[i]),
        amount: Number(result.amounts[i]) / 1000,
        evidenceHash,
        timestamp: Number(result.timestamps[i]),
        owner: result.owners[i],
        txHash,
      });
    }

    return credits;
  } catch (error) {
    console.warn("Failed to fetch ledger from chain:", error.message);
    return [];
  }
}

export async function verifyCreditHash(evidenceHash) {
  const contractInstance = loadContract();
  if (!contractInstance) {
    return {
      evidenceHash,
      isAnchored: false,
      available: false,
    };
  }

  try {
    const formattedHash = evidenceHash.startsWith("0x")
      ? evidenceHash
      : `0x${evidenceHash}`;

    const isAnchored = await contractInstance.evidenceAnchored(formattedHash);
    return {
      evidenceHash: formattedHash,
      isAnchored,
      available: true,
    };
  } catch (error) {
    console.warn("Failed to verify credit hash:", error.message);
    return {
      evidenceHash,
      isAnchored: false,
      available: false,
    };
  }
}
