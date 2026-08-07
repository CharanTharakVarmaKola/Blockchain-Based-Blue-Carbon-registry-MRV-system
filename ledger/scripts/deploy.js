const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("Starting BlueCarbonRegistry deployment to Polygon Amoy...");

  const BlueCarbonRegistry = await hre.ethers.getContractFactory("BlueCarbonRegistry");
  const registry = await BlueCarbonRegistry.deploy();
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  console.log(`BlueCarbonRegistry successfully deployed at: ${address}`);

  const envPath = path.resolve(__dirname, "../../backend/.env");
  if (fs.existsSync(envPath)) {
    let envContent = fs.readFileSync(envPath, "utf8");
    if (envContent.includes("BLUE_CARBON_REGISTRY_ADDRESS=")) {
      envContent = envContent.replace(
        /BLUE_CARBON_REGISTRY_ADDRESS=.*/,
        `BLUE_CARBON_REGISTRY_ADDRESS=${address}`
      );
    } else {
      envContent += `\nBLUE_CARBON_REGISTRY_ADDRESS=${address}`;
    }
    fs.writeFileSync(envPath, envContent);
    console.log("Updated BLUE_CARBON_REGISTRY_ADDRESS in backend/.env");
  } else {
    console.warn("backend/.env file not found. Manually set contract address:", address);
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
