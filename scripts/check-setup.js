const { ethers, network } = require("hardhat");

// Comprueba conexión, wallet y saldo sin enviar transacciones
async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("Falta SEPOLIA_PRIVATE_KEY en .env");

  const balance = await ethers.provider.getBalance(deployer.address);
  console.log(`Red:    ${network.name} (bloque ${await ethers.provider.getBlockNumber()})`);
  console.log(`Wallet: ${deployer.address}`);
  console.log(`Saldo:  ${ethers.formatEther(balance)} ETH`);

  if (balance === 0n) throw new Error("La wallet no tiene ETH; pide en un faucet de Sepolia");
  if (network.name === "sepolia" && !process.env.ETHERSCAN_API_KEY) {
    throw new Error("Falta ETHERSCAN_API_KEY en .env; se necesita para verificar el contrato");
  }
  console.log("Todo listo para desplegar");
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
