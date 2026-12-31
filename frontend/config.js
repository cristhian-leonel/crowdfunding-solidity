const NETWORKS = {
  local: {
    name: "Hardhat local",
    chainId: 31337,
    rpcUrl: "http://127.0.0.1:8545",
    // Dirección del primer despliegue en un nodo de Hardhat recién iniciado
    factory: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    explorer: null,
  },
  sepolia: {
    name: "Sepolia",
    chainId: 11155111,
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    factory: null, // Completar tras desplegar con scripts/deploy.js
    explorer: "https://sepolia.etherscan.io",
  },
};

// En localhost se usa el nodo local; ?network=sepolia permite probar la red pública
const isLocalhost = ["localhost", "127.0.0.1"].includes(location.hostname);
const requested = new URLSearchParams(location.search).get("network");

export const network = Object.hasOwn(NETWORKS, requested) ? NETWORKS[requested] : NETWORKS[isLocalhost ? "local" : "sepolia"];
