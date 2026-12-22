// Deploy ArisanChain lalu simpan alamatnya ke deployments/<jaringan>.json.
//
// Cara pakai (dari folder blockchain/):
//   npx hardhat run scripts/deploy-arisan.js --network localhost   -> blockchain lokal (npx hardhat node)
//   npx hardhat run scripts/deploy-arisan.js --network cointmu     -> jaringan kampus (WAJIB izin user, lihat CLAUDE.md aturan 11)
//
// Setelah deploy, jalankan export-to-frontend.js dengan --network yang sama.
const fs = require("fs");
const path = require("path");
const { ethers, network } = require("hardhat");

async function main() {
  if (network.name === "hardhat") {
    throw new Error(
      'Jaringan "hardhat" hanya hidup selama script berjalan. Pakai --network localhost (jalankan npx hardhat node dulu) atau --network cointmu.'
    );
  }

  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error(`Tidak ada akun deployer untuk jaringan "${network.name}". Cek DEPLOYER_PRIVATE_KEY di .env.`);

  const { chainId } = await ethers.provider.getNetwork();
  const saldo = await ethers.provider.getBalance(deployer.address);
  console.log(`Jaringan : ${network.name} (chain ID ${chainId})`);
  console.log(`Deployer : ${deployer.address}`);
  console.log(`Saldo    : ${ethers.formatEther(saldo)}`);

  const arisan = await (await ethers.getContractFactory("ArisanChain")).deploy();
  const tx = arisan.deploymentTransaction();
  await arisan.waitForDeployment();
  const receipt = await tx.wait();
  const address = await arisan.getAddress();

  const data = {
    network: network.name,
    chainId: Number(chainId),
    ArisanChain: address,
    deployBlock: receipt.blockNumber,
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
  };

  const dir = path.join(__dirname, "..", "deployments");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${network.name}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n");

  console.log(`\nArisanChain di-deploy di ${address} (blok ${receipt.blockNumber})`);
  console.log(`Alamat disimpan ke deployments/${network.name}.json`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
