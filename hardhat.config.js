require("dotenv").config({ quiet: true });
require("@nomicfoundation/hardhat-toolbox");

const { SEPOLIA_RPC_URL, SEPOLIA_PRIVATE_KEY, ETHERSCAN_API_KEY } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    // Solo se registra si hay RPC, para que compilar y testear no requiera un .env
    ...(SEPOLIA_RPC_URL && {
      sepolia: {
        url: SEPOLIA_RPC_URL,
        chainId: 11155111,
        accounts: SEPOLIA_PRIVATE_KEY ? [SEPOLIA_PRIVATE_KEY] : [],
      },
    }),
  },
  etherscan: {
    apiKey: ETHERSCAN_API_KEY || "",
  },
};
