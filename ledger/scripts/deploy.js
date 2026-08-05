const hre = require("hardhat");

async function main() {
  console.log("🚀 Deploying BlueCarbonRegistry smart contract to Polygon Amoy / EVM network...");

  const BlueCarbonRegistry = await hre.ethers.getContractFactory("BlueCarbonRegistry");
  const registry = await BlueCarbonRegistry.deploy();

  await registry.waitForDeployment();
  const address = await registry.getAddress();

  console.log(`✅ BlueCarbonRegistry deployed to address: ${address}`);
  console.log("Set BLUE_CARBON_REGISTRY_ADDRESS in your backend/.env file.");
}

main().catch((error) => {
  console.error("❌ Contract deployment failed:", error);
  process.exitCode = 1;
});
