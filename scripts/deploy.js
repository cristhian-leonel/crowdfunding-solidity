const { ethers } = require("hardhat");

// Despliega una campaña de ejemplo: meta de 1 ETH, duración de 7 días, aporte mínimo de 0.01 ETH
async function main() {
  const goal = ethers.parseEther("1");
  const duration = 7 * 24 * 60 * 60;
  const minContribution = ethers.parseEther("0.01");

  const crowdfunding = await ethers.deployContract("Crowdfunding", [goal, duration, minContribution]);
  await crowdfunding.waitForDeployment();

  console.log(`Crowdfunding desplegado en: ${await crowdfunding.getAddress()}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
