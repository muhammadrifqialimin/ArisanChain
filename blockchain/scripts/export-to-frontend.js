// Salin ABI ArisanChain dan alamat hasil deploy ke frontend/src/contracts/.
//
// Cara pakai (dari folder blockchain/, setelah deploy-arisan.js di jaringan yang sama):
//   npx hardhat run scripts/export-to-frontend.js --network localhost
//   npx hardhat run scripts/export-to-frontend.js --network cointmu
//
// Hasil:
//   frontend/src/contracts/ArisanChain.json  -> { "abi": [...] }
//   frontend/src/contracts/addresses.json    -> { "<chainId>": { "ArisanChain": "0x..", "deployBlock": n, "network": ".." } }
// addresses.json digabung: export ke cointmu tidak menghapus alamat localhost, dan sebaliknya.
const fs = require("fs");
const path = require("path");
const hre = require("hardhat");

async function main() {
  const name = hre.network.name;
  const deploymentFile = path.join(__dirname, "..", "deployments", `${name}.json`);
  if (!fs.existsSync(deploymentFile)) {
    throw new Error(`deployments/${name}.json belum ada. Jalankan dulu: npx hardhat run scripts/deploy-arisan.js --network ${name}`);
  }
  const deployment = JSON.parse(fs.readFileSync(deploymentFile, "utf8"));

  // Pastikan ABI sesuai kode contract terbaru
  await hre.run("compile", { quiet: true });
  const artifact = await hre.artifacts.readArtifact("ArisanChain");

  const outDir = path.join(__dirname, "..", "..", "frontend", "src", "contracts");
  fs.mkdirSync(outDir, { recursive: true });

  fs.writeFileSync(path.join(outDir, "ArisanChain.json"), JSON.stringify({ abi: artifact.abi }, null, 2) + "\n");

  const addressesFile = path.join(outDir, "addresses.json");
  const addresses = fs.existsSync(addressesFile) ? JSON.parse(fs.readFileSync(addressesFile, "utf8")) : {};
  addresses[String(deployment.chainId)] = {
    network: deployment.network,
    ArisanChain: deployment.ArisanChain,
    deployBlock: deployment.deployBlock,
  };
  fs.writeFileSync(addressesFile, JSON.stringify(addresses, null, 2) + "\n");

  console.log(`ABI ArisanChain (${artifact.abi.length} entri) -> frontend/src/contracts/ArisanChain.json`);
  console.log(`Alamat chain ${deployment.chainId} (${name}): ${deployment.ArisanChain} -> frontend/src/contracts/addresses.json`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
