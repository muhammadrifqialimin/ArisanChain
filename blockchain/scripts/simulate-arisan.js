// Simulasi satu arisan penuh dari awal sampai selesai, dengan log dalam Bahasa Indonesia.
//
// Cara pakai (dari folder blockchain/):
//   npx hardhat run scripts/simulate-arisan.js                     -> blockchain sementara (langsung selesai)
//   npx hardhat run scripts/simulate-arisan.js --network localhost -> blockchain lokal `npx hardhat node`
//
// Script ini men-deploy ArisanChain baru miliknya sendiri, jadi tidak mengganggu contract lain.
// Hanya untuk jaringan lokal: memakai akun tes Hardhat dan koin tes.
const { ethers, network } = require("hardhat");

const IURAN = ethers.parseEther("10");
const JAMINAN = ethers.parseEther("20");
const DURASI = 60; // detik per fase
const FMT = (wei) => `${ethers.formatEther(wei)} CMU`;
const short = (addr) => `${addr.slice(0, 6)}…${addr.slice(-4)}`;

async function main() {
  if (!["hardhat", "localhost"].includes(network.name)) {
    throw new Error(`Simulasi hanya untuk jaringan lokal, bukan "${network.name}".`);
  }

  const [pembuat, ...akun] = await ethers.getSigners();
  const anggota = akun.slice(0, 3);
  const nama = new Map(anggota.map((a, i) => [a.address, ["Ani", "Budi", "Citra"][i]]));
  const label = (addr) => `${nama.get(addr) ?? "?"} (${short(addr)})`;

  console.log(`\n=== Simulasi ArisanChain di jaringan "${network.name}" ===\n`);

  // 1. Deploy contract
  const arisan = await (await ethers.getContractFactory("ArisanChain")).deploy();
  await arisan.waitForDeployment();
  const alamat = await arisan.getAddress();
  console.log(`1. Contract ArisanChain di-deploy di ${alamat}`);

  // 2. Buat grup
  await (await arisan.connect(pembuat).createGroup(IURAN, JAMINAN, anggota.length, DURASI, DURASI, DURASI)).wait();
  const groupId = await arisan.groupCount();
  console.log(`2. Grup #${groupId} dibuat: iuran ${FMT(IURAN)}, jaminan ${FMT(JAMINAN)}, ${anggota.length} anggota`);

  // 3. Anggota bergabung
  const saldoAwal = new Map();
  for (const a of anggota) saldoAwal.set(a.address, await ethers.provider.getBalance(a.address));
  for (const a of anggota) {
    await (await arisan.connect(a).joinGroup(groupId, { value: JAMINAN })).wait();
    console.log(`3. ${label(a.address)} bergabung dan menyetor jaminan ${FMT(JAMINAN)}`);
  }
  console.log(`   Grup aktif. Saldo contract: ${FMT(await ethers.provider.getBalance(alamat))}`);

  // 4. Ronde demi ronde
  let ronde = 1;
  while ((await arisan.getGroup(groupId)).status === 1n) {
    console.log(`\n4. Ronde ${ronde}`);
    for (const a of anggota) await (await arisan.connect(a).deposit(groupId, { value: IURAN })).wait();
    console.log(`   Semua anggota setor iuran. Pot: ${FMT((await arisan.getGroup(groupId)).pot)}`);

    const secrets = anggota.map(() => ethers.hexlify(ethers.randomBytes(32)));
    for (let i = 0; i < anggota.length; i++) {
      // rumus hash sama dengan frontend (CLAUDE.md bagian 7.3)
      const hash = ethers.solidityPackedKeccak256(
        ["bytes32", "address", "uint256", "uint256"],
        [secrets[i], anggota[i].address, groupId, ronde]
      );
      await (await arisan.connect(anggota[i]).commit(groupId, hash)).wait();
    }
    console.log("   Semua anggota commit hash angka rahasia.");

    const peserta = await arisan.getEligible(groupId);
    let receipt;
    for (let i = 0; i < anggota.length; i++) {
      receipt = await (await arisan.connect(anggota[i]).reveal(groupId, secrets[i])).wait();
    }
    console.log(`   Semua anggota reveal. Peserta undian: ${peserta.map(label).join(", ")}`);

    const ev = receipt.logs.map((l) => arisan.interface.parseLog(l)).find((x) => x?.name === "WinnerDrawn");
    console.log(`   Pemenang ronde ${ronde}: ${label(ev.args.winner)} menerima ${FMT(ev.args.amount)} langsung ke wallet`);
    ronde++;
  }

  // 5. Grup selesai -> tarik jaminan
  const finished = await arisan.queryFilter(arisan.filters.GroupFinished(groupId));
  console.log(`\n5. Event GroupFinished tercatat: ${finished.length === 1 ? "ya" : "TIDAK"}`);
  for (const a of anggota) {
    await (await arisan.connect(a).withdrawCollateral(groupId)).wait();
  }
  console.log(`   Semua anggota menarik sisa jaminan. Saldo contract: ${FMT(await ethers.provider.getBalance(alamat))}`);

  // 6. Ringkasan
  console.log("\n=== Ringkasan ===");
  for (let r = 1; r < ronde; r++) {
    console.log(`   Ronde ${r}: ${label(await arisan.getRoundWinner(groupId, r))}`);
  }
  for (const a of anggota) {
    const selisih = (await ethers.provider.getBalance(a.address)) - saldoAwal.get(a.address);
    console.log(`   ${label(a.address)}: perubahan saldo ${FMT(selisih)} (hanya biaya gas)`);
  }
  console.log("\nSimulasi selesai: arisan berjalan sampai GroupFinished.\n");
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
