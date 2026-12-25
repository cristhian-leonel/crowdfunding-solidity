const { ethers } = require("hardhat");

// Despliega la factory; las campañas se crean luego con createCampaign()
async function main() {
  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("Falta SEPOLIA_PRIVATE_KEY en .env");

  const factory = await ethers.deployContract("CrowdfundingFactory");
  await factory.waitForDeployment();

  console.log(`CrowdfundingFactory desplegada en: ${await factory.getAddress()}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
