require("@nomicfoundation/hardhat-toolbox");
// quiet: true supaya dotenv tidak mencetak pesan setiap kali perintah Hardhat dijalankan
require("dotenv").config({ quiet: true });

const { COINTMU_RPC_URL, COINTMU_CHAIN_ID, DEPLOYER_PRIVATE_KEY } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.24",
    // evmVersion "paris" supaya cocok dengan blockchain privat kampus (lihat bagian 2 no. 7)
    settings: { evmVersion: "paris", optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    // Blockchain lokal dari `npx hardhat node`
    localhost: { url: "http://127.0.0.1:8545", chainId: 31337 },
    // Jaringan CointMU kampus, hanya aktif jika blockchain/.env sudah diisi
    ...(COINTMU_RPC_URL && {
      cointmu: {
        url: COINTMU_RPC_URL,
        chainId: Number(COINTMU_CHAIN_ID),
        accounts: DEPLOYER_PRIVATE_KEY ? [DEPLOYER_PRIVATE_KEY] : [],
      },
    }),
  },
};
