require("@nomicfoundation/hardhat-toolbox");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../backend/.env") });

let rpcUrl = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/";
// Clean up accidental env key prefixing
if (rpcUrl.includes("=")) {
  rpcUrl = rpcUrl.split("=")[1].trim();
}

const AMOY_PRIVATE_KEY = process.env.AMOY_PRIVATE_KEY || "";
const isValidKey = AMOY_PRIVATE_KEY.length === 66 || AMOY_PRIVATE_KEY.length === 64;

if (!isValidKey && process.argv.includes("amoy")) {
  console.error("FATAL: AMOY_PRIVATE_KEY in backend/.env is missing or invalid.");
  process.exit(1);
}

const keyWithPrefix = AMOY_PRIVATE_KEY.startsWith("0x") 
  ? AMOY_PRIVATE_KEY 
  : `0x${AMOY_PRIVATE_KEY}`;

module.exports = {
  solidity: "0.8.20",
  networks: {
    amoy: {
      url: rpcUrl,
      accounts: isValidKey ? [keyWithPrefix] : [],
      chainId: 31337
    }
  }
};
