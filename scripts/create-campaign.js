const { ethers } = require("hardhat");

// Crea una campaña de ejemplo: meta de 1 ETH, duración de 7 días, aporte mínimo de 0.01 ETH
// Requiere la variable de entorno FACTORY_ADDRESS
async function main() {
  const factoryAddress = process.env.FACTORY_ADDRESS;
  if (!factoryAddress) throw new Error("Falta la variable de entorno FACTORY_ADDRESS");

  const [signer] = await ethers.getSigners();
  if (!signer) throw new Error("Falta SEPOLIA_PRIVATE_KEY en .env");

  const factory = await ethers.getContractAt("CrowdfundingFactory", factoryAddress);
  const tx = await factory.createCampaign(
    "Campaña de ejemplo",
    ethers.parseEther("1"),
    7 * 24 * 60 * 60,
    ethers.parseEther("0.01")
  );
  const receipt = await tx.wait();

  const event = receipt.logs.map((log) => factory.interface.parseLog(log)).find((log) => log?.name === "CampaignCreated");
  console.log(`Campaña creada en: ${event.args.campaign}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
