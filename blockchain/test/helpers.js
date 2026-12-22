// Fungsi bantu yang dipakai semua file test ArisanChain.
const { ethers } = require("hardhat");
const { loadFixture, time } = require("@nomicfoundation/hardhat-network-helpers");

// Nilai default grup untuk test: iuran 10, jaminan 20, 3 anggota, tiap fase 60 detik
const DEFAULTS = {
  contribution: ethers.parseEther("10"),
  collateral: ethers.parseEther("20"),
  maxMembers: 3,
  depositDuration: 60,
  commitDuration: 60,
  revealDuration: 60,
};

// Nilai enum di contract
const Status = { Open: 0n, Active: 1n, Finished: 2n };
const Phase = { Deposit: 0n, Commit: 1n, Reveal: 2n };

/**
 * Fixture: deploy ArisanChain baru. Dipakai dengan loadFixture(deployFixture)
 * supaya setiap test mulai dari kondisi blockchain yang sama (lebih cepat dari deploy ulang).
 */
async function deployFixture() {
  const signers = await ethers.getSigners();
  const arisan = await (await ethers.getContractFactory("ArisanChain")).deploy();
  await arisan.waitForDeployment();
  const [creator, alice, bob, carol, dave, ...others] = signers;
  return { arisan, creator, alice, bob, carol, dave, others, signers };
}

/** Buat grup dengan parameter default (bisa ditimpa lewat `params`). Mengembalikan groupId. */
async function createGroup(arisan, params = {}, from) {
  const p = { ...DEFAULTS, ...params };
  const contract = from ? arisan.connect(from) : arisan;
  await (
    await contract.createGroup(
      p.contribution,
      p.collateral,
      p.maxMembers,
      p.depositDuration,
      p.commitDuration,
      p.revealDuration
    )
  ).wait();
  return await arisan.groupCount();
}

/** Buat grup lalu semua `members` gabung dengan jaminan yang benar. Grup jadi Active jika penuh. */
async function createFullGroup(arisan, members, params = {}) {
  const p = { ...DEFAULTS, maxMembers: members.length, ...params };
  const groupId = await createGroup(arisan, p);
  for (const m of members) {
    await (await arisan.connect(m).joinGroup(groupId, { value: p.collateral })).wait();
  }
  return groupId;
}

/** Angka rahasia acak 32 byte, sama seperti di frontend. */
function makeSecret() {
  return ethers.hexlify(ethers.randomBytes(32));
}

/**
 * Hash commit dengan rumus FRONTEND (CLAUDE.md bagian 7.3): round sebagai uint256.
 * Dipakai untuk membuktikan hash frontend cocok dengan hash yang dihitung contract.
 */
function commitHash(secret, member, groupId, round) {
  return ethers.solidityPackedKeccak256(
    ["bytes32", "address", "uint256", "uint256"],
    [secret, member, groupId, round]
  );
}

/** Semua `members` setor iuran ronde berjalan. */
async function depositAll(arisan, groupId, members) {
  const g = await arisan.getGroup(groupId);
  for (const m of members) {
    await (await arisan.connect(m).deposit(groupId, { value: g.contribution })).wait();
  }
}

/** Semua `members` commit. Mengembalikan array secret dengan urutan yang sama. */
async function commitAll(arisan, groupId, members) {
  const round = (await arisan.getGroup(groupId)).currentRound;
  const secrets = [];
  for (const m of members) {
    const s = makeSecret();
    secrets.push(s);
    await (await arisan.connect(m).commit(groupId, commitHash(s, m.address, groupId, round))).wait();
  }
  return secrets;
}

/** Semua `members` reveal dengan `secrets` (urutan sama). Mengembalikan receipt reveal terakhir. */
async function revealAll(arisan, groupId, members, secrets) {
  let receipt;
  for (let i = 0; i < members.length; i++) {
    receipt = await (await arisan.connect(members[i]).reveal(groupId, secrets[i])).wait();
  }
  return receipt;
}

/** Satu ronde lengkap: semua setor, commit, reveal. Mengembalikan alamat pemenang ronde itu. */
async function playRound(arisan, groupId, members) {
  const round = (await arisan.getGroup(groupId)).currentRound;
  await depositAll(arisan, groupId, members);
  const secrets = await commitAll(arisan, groupId, members);
  await revealAll(arisan, groupId, members, secrets);
  return await arisan.getRoundWinner(groupId, round);
}

/** Majukan waktu blockchain `seconds` detik (lalu tambang 1 blok). */
async function increaseTime(seconds) {
  await time.increase(seconds);
}

/** Majukan waktu sampai tenggat fase berjalan grup sudah lewat. */
async function passDeadline(arisan, groupId) {
  const g = await arisan.getGroup(groupId);
  await time.increaseTo(g.phaseDeadline + 1n);
}

module.exports = {
  DEFAULTS,
  Status,
  Phase,
  loadFixture,
  deployFixture,
  createGroup,
  createFullGroup,
  makeSecret,
  commitHash,
  depositAll,
  commitAll,
  revealAll,
  playRound,
  increaseTime,
  passDeadline,
};
