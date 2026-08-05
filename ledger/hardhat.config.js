require("dotenv").config({ path: "../backend/.env" });

const AMOY_RPC_URL = process.env.AMOY_RPC_URL || "https://rpc-amoy.polygon.technology/";
// Default dummy key for local testing - NEVER hardcode real private keys
const AMOY_PRIVATE_KEY =
  process.env.AMOY_PRIVATE_KEY && process.env.AMOY_PRIVATE_KEY !== "0x0000000000000000000000000000000000000000000000000000000000000000"
    ? process.env.AMOY_PRIVATE_KEY
    : "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"; // Default Hardhat local test key

module.exports = {
  solidity: "0.8.20",
  networks: {
    hardhat: {},
    polygonAmoy: {
      url: AMOY_RPC_URL,
      accounts: [AMOY_PRIVATE_KEY],
      chainId: 80002,
    },
  },
};
