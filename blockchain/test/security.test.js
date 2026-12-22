// Test bagian 4.9: keamanan dana ArisanChain.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const {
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
  playRound,
} = require("./helpers");

const Mode = { Accept: 0, Reject: 1, BurnGas: 2, Reenter: 3 };
const k = (s) => BigInt(ethers.keccak256(s));

// Fixture: ArisanChain + satu anggota berupa contract jahat (MaliciousMember)
async function maliciousFixture() {
  const base = await deployFixture();
  const evil = await (await ethers.getContractFactory("MaliciousMember")).deploy(await base.arisan.getAddress());
  await evil.waitForDeployment();
  return { ...base, evil };
}

/**
 * Grup 3 anggota: alice, bob, dan contract jahat. Ronde 1 dimainkan sehingga contract jahat
 * menjadi pemenang (secret dipilih supaya hasil undian = contract jahat).
 * Contract jahat reveal paling akhir, jadi pot dikirim ke dirinya di dalam transaksi itu.
 */
async function evilWinsRound1(ctx, mode) {
  const { arisan, alice, bob, evil } = ctx;
  const evilAddr = await evil.getAddress();
  const id = await createGroup(arisan);
  await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
  await arisan.connect(bob).joinGroup(id, { value: DEFAULTS.collateral });
  await evil.join(id, { value: DEFAULTS.collateral });
  await evil.setMode(mode, id);

  await arisan.connect(alice).deposit(id, { value: DEFAULTS.contribution });
  await arisan.connect(bob).deposit(id, { value: DEFAULTS.contribution });
  await evil.deposit(id, { value: DEFAULTS.contribution });

  const eligible = await arisan.getEligible(id);
  let s;
  for (;;) {
    s = [makeSecret(), makeSecret(), makeSecret()];
    const seed = k(s[0]) ^ k(s[1]) ^ k(s[2]);
    if (eligible[Number(seed % BigInt(eligible.length))] === evilAddr) break;
  }
  await arisan.connect(alice).commit(id, commitHash(s[0], alice.address, id, 1));
  await arisan.connect(bob).commit(id, commitHash(s[1], bob.address, id, 1));
  await evil.commit(id, commitHash(s[2], evilAddr, id, 1));
  await arisan.connect(alice).reveal(id, s[0]);
  await arisan.connect(bob).reveal(id, s[1]);
  const tx = evil.reveal(id, s[2]); // reveal terakhir -> undian -> kirim pot ke contract jahat
  return { id, tx, evilAddr };
}

describe("ArisanChain - keamanan", function () {
  describe("tidak ada cara menarik dana selain alur resmi", function () {
    it("ABI hanya berisi fungsi resmi: tidak ada owner, admin, atau fungsi tarik dana lain", async function () {
      const { arisan } = await loadFixture(deployFixture);
      const names = arisan.interface.fragments
        .filter((f) => f.type === "function")
        .map((f) => f.name)
        .sort();
      expect(names).to.deep.equal(
        [
          "PENALTY_BPS",
          "advancePhase",
          "commit",
          "createGroup",
          "deposit",
          "getEligible",
          "getGroup",
          "getMemberStatus",
          "getMembers",
          "getRoundWinner",
          "groupCount",
          "joinGroup",
          "reveal",
          "withdrawCollateral",
        ].sort()
      );
      // tidak ada receive/fallback
      expect(arisan.interface.fragments.some((f) => f.type === "receive" || f.type === "fallback")).to.equal(false);
    });

    it("pembuat grup tidak bisa menarik dana grup (NotMember)", async function () {
      const { arisan, creator, alice, bob, carol } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      for (let r = 0; r < 3; r++) await playRound(arisan, id, [alice, bob, carol]);
      await expect(arisan.connect(creator).withdrawCollateral(id)).to.be.revertedWithCustomError(arisan, "NotMember");
    });

    it("jaminan tidak bisa ditarik sebelum grup selesai (GroupNotFinished)", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      await expect(arisan.connect(alice).withdrawCollateral(id)).to.be.revertedWithCustomError(
        arisan,
        "GroupNotFinished"
      );
    });

    it("arisan penuh + semua menarik jaminan: saldo contract kembali tepat 0", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      for (let r = 0; r < 3; r++) await playRound(arisan, id, members);
      for (const m of members) {
        await expect(arisan.connect(m).withdrawCollateral(id)).to.changeEtherBalance(m, DEFAULTS.collateral);
        await expect(arisan.connect(m).withdrawCollateral(id)).to.be.revertedWithCustomError(arisan, "NothingToWithdraw");
      }
      expect(await ethers.provider.getBalance(await arisan.getAddress())).to.equal(0n);
    });
  });

  describe("advancePhase sebelum tenggat ditolak (DeadlineNotPassed)", function () {
    it("di fase Setor, Commit, dan Reveal", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      await expect(arisan.connect(dave).advancePhase(id)).to.be.revertedWithCustomError(arisan, "DeadlineNotPassed");
      await depositAll(arisan, id, members);
      await expect(arisan.connect(dave).advancePhase(id)).to.be.revertedWithCustomError(arisan, "DeadlineNotPassed");
      await commitAll(arisan, id, members);
      expect((await arisan.getGroup(id)).phase).to.equal(Phase.Reveal);
      await expect(arisan.connect(dave).advancePhase(id)).to.be.revertedWithCustomError(arisan, "DeadlineNotPassed");
    });

    it("tepat di detik tenggat masih ditolak; satu detik setelahnya diterima", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      const deadline = (await arisan.getGroup(id)).phaseDeadline;
      await time.setNextBlockTimestamp(deadline);
      await expect(arisan.connect(dave).advancePhase(id)).to.be.revertedWithCustomError(arisan, "DeadlineNotPassed");
      await time.setNextBlockTimestamp(deadline + 1n);
      await expect(arisan.connect(dave).advancePhase(id)).to.not.be.reverted;
    });

    it("advancePhase di grup yang belum aktif atau sudah selesai ditolak (GroupNotActive)", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const open = await createGroup(arisan);
      await expect(arisan.connect(dave).advancePhase(open)).to.be.revertedWithCustomError(arisan, "GroupNotActive");
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      for (let r = 0; r < 3; r++) await playRound(arisan, id, [alice, bob, carol]);
      await time.increase(1000);
      await expect(arisan.connect(dave).advancePhase(id)).to.be.revertedWithCustomError(arisan, "GroupNotActive");
    });
  });

  describe("kirim koin langsung ke contract ditolak", function () {
    it("transfer biasa tanpa data ditolak dan saldo contract tidak berubah", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      const addr = await arisan.getAddress();
      await expect(alice.sendTransaction({ to: addr, value: ethers.parseEther("1") })).to.be.reverted;
      expect(await ethers.provider.getBalance(addr)).to.equal(0n);
    });

    it("transfer dengan data sembarang (memanggil fungsi yang tidak ada) ditolak", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      await expect(
        alice.sendTransaction({ to: await arisan.getAddress(), value: 1n, data: "0xdeadbeef" })
      ).to.be.reverted;
    });
  });

  describe("pemenang berupa contract jahat tidak membuat arisan macet", function () {
    it("pemenang yang MENOLAK koin: undian tetap selesai, pot dicatat ke jaminannya, ronde 2 dimulai", async function () {
      const ctx = await loadFixture(maliciousFixture);
      const { arisan } = ctx;
      const { id, tx, evilAddr } = await evilWinsRound1(ctx, Mode.Reject);
      const pot = DEFAULTS.contribution * 3n;

      await expect(tx).to.emit(arisan, "WinnerDrawn").withArgs(id, 1n, evilAddr, pot);
      await expect(tx).to.changeEtherBalances([evilAddr, arisan], [0n, 0n]); // koin tidak keluar

      const g = await arisan.getGroup(id);
      expect(g.currentRound).to.equal(2n);
      expect(g.status).to.equal(Status.Active);
      const st = await arisan.getMemberStatus(id, 2);
      const idx = st.members.indexOf(evilAddr);
      expect(st.collateral[idx]).to.equal(DEFAULTS.collateral + pot);
    });

    it("pemenang yang MENGHABISKAN GAS: undian tetap selesai, pot dicatat ke jaminannya", async function () {
      const ctx = await loadFixture(maliciousFixture);
      const { arisan } = ctx;
      const { id, tx, evilAddr } = await evilWinsRound1(ctx, Mode.BurnGas);
      await expect(tx).to.emit(arisan, "WinnerDrawn");
      const st = await arisan.getMemberStatus(id, 2);
      expect(st.collateral[st.members.indexOf(evilAddr)]).to.equal(DEFAULTS.collateral + DEFAULTS.contribution * 3n);
      expect((await arisan.getGroup(id)).currentRound).to.equal(2n);
    });

    it("withdrawCollateral ke penerima yang menolak koin dibatalkan (TransferFailed) dan saldonya tidak hilang", async function () {
      const ctx = await loadFixture(maliciousFixture);
      const { arisan, alice, bob, evil } = ctx;
      const { id, tx, evilAddr } = await evilWinsRound1(ctx, Mode.Reject);
      await tx;
      // selesaikan ronde 2 dan 3 (contract jahat tetap setor/commit/reveal)
      for (let round = 2; round <= 3; round++) {
        await arisan.connect(alice).deposit(id, { value: DEFAULTS.contribution });
        await arisan.connect(bob).deposit(id, { value: DEFAULTS.contribution });
        await evil.deposit(id, { value: DEFAULTS.contribution });
        const s = [makeSecret(), makeSecret(), makeSecret()];
        await arisan.connect(alice).commit(id, commitHash(s[0], alice.address, id, round));
        await arisan.connect(bob).commit(id, commitHash(s[1], bob.address, id, round));
        await evil.commit(id, commitHash(s[2], evilAddr, id, round));
        await arisan.connect(alice).reveal(id, s[0]);
        await arisan.connect(bob).reveal(id, s[1]);
        await evil.reveal(id, s[2]);
      }
      expect((await arisan.getGroup(id)).status).to.equal(Status.Finished);
      const expected = DEFAULTS.collateral + DEFAULTS.contribution * 3n;

      await expect(evil.withdraw(id)).to.be.revertedWithCustomError(arisan, "TransferFailed");
      const st = await arisan.getMemberStatus(id, 3);
      expect(st.collateral[st.members.indexOf(evilAddr)]).to.equal(expected);

      // setelah contract itu mau menerima koin, dananya bisa ditarik utuh
      await evil.setMode(Mode.Accept, id);
      await expect(evil.withdraw(id)).to.changeEtherBalance(evilAddr, expected);
    });
  });

  describe("reentrancy", function () {
    it("percobaan tarik jaminan berulang saat menerima koin diblokir; dana hanya keluar sekali", async function () {
      const ctx = await loadFixture(maliciousFixture);
      const { arisan, alice, bob, evil } = ctx;
      const evilAddr = await evil.getAddress();
      // grup selesai dengan contract jahat sebagai anggota biasa
      const id = await createGroup(arisan);
      await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await arisan.connect(bob).joinGroup(id, { value: DEFAULTS.collateral });
      await evil.join(id, { value: DEFAULTS.collateral });
      for (let round = 1; round <= 3; round++) {
        await arisan.connect(alice).deposit(id, { value: DEFAULTS.contribution });
        await arisan.connect(bob).deposit(id, { value: DEFAULTS.contribution });
        await evil.deposit(id, { value: DEFAULTS.contribution });
        const s = [makeSecret(), makeSecret(), makeSecret()];
        await arisan.connect(alice).commit(id, commitHash(s[0], alice.address, id, round));
        await arisan.connect(bob).commit(id, commitHash(s[1], bob.address, id, round));
        await evil.commit(id, commitHash(s[2], evilAddr, id, round));
        await arisan.connect(alice).reveal(id, s[0]);
        await arisan.connect(bob).reveal(id, s[1]);
        await evil.reveal(id, s[2]);
      }

      await evil.setMode(Mode.Reenter, id);
      const st = await arisan.getMemberStatus(id, 3);
      const owed = st.collateral[st.members.indexOf(evilAddr)];
      await expect(evil.withdraw(id)).to.changeEtherBalances([evilAddr, arisan], [owed, -owed]);

      expect(await evil.reentryAttempted()).to.equal(true);
      expect(await evil.reentrySucceeded()).to.equal(false);
      // tarik ketiga juga ditolak karena saldo sudah 0
      await evil.setMode(Mode.Accept, id);
      await expect(evil.withdraw(id)).to.be.revertedWithCustomError(arisan, "NothingToWithdraw");
    });
  });
});
