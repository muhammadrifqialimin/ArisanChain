// Test bagian 4.8: anggota mangkir (tidak setor, tidak commit, tidak reveal) dan jaminan habis -> defaulter.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  DEFAULTS,
  Status,
  Phase,
  loadFixture,
  deployFixture,
  createFullGroup,
  makeSecret,
  commitHash,
  depositAll,
  commitAll,
  revealAll,
  passDeadline,
} = require("./helpers");

const E = ethers.parseEther;
const FINE = (DEFAULTS.contribution * 1000n) / 10_000n; // denda 10% = 1

// Fixture: grup 3 anggota aktif dengan parameter default (iuran 10, jaminan 20)
async function groupFixture() {
  const base = await deployFixture();
  const { arisan, alice, bob, carol } = base;
  const members = [alice, bob, carol];
  const groupId = await createFullGroup(arisan, members);
  return { ...base, members, groupId };
}

// Fixture: jaminan sama dengan iuran (10), supaya jaminan cepat habis
async function tightGroupFixture() {
  const base = await deployFixture();
  const { arisan, alice, bob, carol } = base;
  const members = [alice, bob, carol];
  const groupId = await createFullGroup(arisan, members, { collateral: DEFAULTS.contribution });
  return { ...base, members, groupId };
}

const collateralOf = async (arisan, groupId, index) => (await arisan.getMemberStatus(groupId, 1)).collateral[index];

/**
 * Commit + reveal untuk `players`, dengan secret yang dipilih sehingga pemenangnya `wanted`.
 * Dipakai untuk mengatur skenario test (di dunia nyata secret acak dan tidak bisa diatur bersama).
 */
async function commitRevealWithWinner(arisan, groupId, players, wanted) {
  const round = (await arisan.getGroup(groupId)).currentRound;
  const eligible = await arisan.getEligible(groupId);
  let secrets;
  for (;;) {
    secrets = players.map(() => makeSecret());
    const seed = secrets.reduce((acc, s) => acc ^ BigInt(ethers.keccak256(s)), 0n);
    if (eligible[Number(seed % BigInt(eligible.length))] === wanted.address) break;
  }
  for (let i = 0; i < players.length; i++) {
    await arisan.connect(players[i]).commit(groupId, commitHash(secrets[i], players[i].address, groupId, round));
  }
  return revealAll(arisan, groupId, players, secrets);
}

describe("ArisanChain - anggota mangkir & defaulter", function () {
  describe("tidak setor", function () {
    it("iuran ditutup dari jaminan, masuk pot, dan event 'tidak setor'", async function () {
      const { arisan, alice, bob, carol, dave, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);

      await expect(arisan.connect(dave).advancePhase(groupId))
        .to.emit(arisan, "MemberPenalized")
        .withArgs(groupId, 1n, carol.address, DEFAULTS.contribution, "tidak setor");

      expect(await collateralOf(arisan, groupId, 2)).to.equal(DEFAULTS.collateral - DEFAULTS.contribution);
      const g = await arisan.getGroup(groupId);
      expect(g.pot).to.equal(DEFAULTS.contribution * 3n);
      expect(g.phase).to.equal(Phase.Commit);
    });

    it("anggota itu tetap ikut undian dan tidak menjadi defaulter, tapi status setor tetap false", async function () {
      const { arisan, alice, bob, carol, dave, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);

      const st = await arisan.getMemberStatus(groupId, 1);
      expect(st.deposited[2]).to.equal(false);
      expect(st.defaulter[2]).to.equal(false);
      expect(await arisan.getEligible(groupId)).to.include(carol.address);
    });

    it("jaminan kurang dari iuran: sisa jaminan diambil dan anggota menjadi defaulter", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      // jaminan 15, iuran 10: ronde 1 tersisa 5, ronde 2 tidak cukup
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members, { collateral: E("15") });

      await depositAll(arisan, id, [alice, bob]);
      await passDeadline(arisan, id);
      await arisan.connect(dave).advancePhase(id);
      expect(await collateralOf(arisan, id, 2)).to.equal(E("5"));
      await commitRevealWithWinner(arisan, id, [alice, bob], alice);

      await depositAll(arisan, id, [alice, bob]);
      await passDeadline(arisan, id);
      await expect(arisan.connect(dave).advancePhase(id))
        .to.emit(arisan, "MemberPenalized")
        .withArgs(id, 2n, carol.address, E("5"), "defaulter");

      const st = await arisan.getMemberStatus(id, 2);
      expect(st.defaulter[2]).to.equal(true);
      expect(st.collateral[2]).to.equal(0n);
      expect((await arisan.getGroup(id)).pot).to.equal(E("25"));
    });
  });

  describe("tidak commit", function () {
    it("anggota yang sudah setor tapi tidak commit didenda 10% iuran dari jaminan, masuk pot", async function () {
      const { arisan, alice, bob, carol, dave, members, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, members);
      await commitAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);

      await expect(arisan.connect(dave).advancePhase(groupId))
        .to.emit(arisan, "MemberPenalized")
        .withArgs(groupId, 1n, carol.address, FINE, "tidak commit");

      expect(await collateralOf(arisan, groupId, 2)).to.equal(DEFAULTS.collateral - FINE);
      const g = await arisan.getGroup(groupId);
      expect(g.pot).to.equal(DEFAULTS.contribution * 3n + FINE);
      expect(g.phase).to.equal(Phase.Reveal);
      expect((await arisan.getMemberStatus(groupId, 1)).defaulter[2]).to.equal(false);
    });

    it("anggota yang iurannya ditutup jaminan tidak didenda lagi di fase Commit", async function () {
      const { arisan, alice, bob, carol, dave, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);
      await commitAll(arisan, groupId, [alice, bob]); // semua yang setor sudah commit -> Reveal
      expect((await arisan.getGroup(groupId)).phase).to.equal(Phase.Reveal);
      expect(await collateralOf(arisan, groupId, 2)).to.equal(DEFAULTS.collateral - DEFAULTS.contribution);
    });
  });

  describe("tidak reveal", function () {
    it("anggota yang sudah commit tapi tidak reveal didenda 10%, lalu undian tetap berjalan", async function () {
      const { arisan, alice, bob, carol, dave, members, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, members);
      const secrets = await commitAll(arisan, groupId, members);
      await revealAll(arisan, groupId, [alice, bob], secrets.slice(0, 2));
      await passDeadline(arisan, groupId);

      const tx = arisan.connect(dave).advancePhase(groupId);
      await expect(tx).to.emit(arisan, "MemberPenalized").withArgs(groupId, 1n, carol.address, FINE, "tidak reveal");
      await expect(tx).to.emit(arisan, "WinnerDrawn");
      expect(await collateralOf(arisan, groupId, 2)).to.equal(DEFAULTS.collateral - FINE);
      expect((await arisan.getGroup(groupId)).currentRound).to.equal(2n);
    });

    it("anggota yang tidak reveal tetap ikut undian (hanya didenda)", async function () {
      const { arisan, alice, bob, carol, dave, members, groupId } = await loadFixture(groupFixture);
      await depositAll(arisan, groupId, members);
      const secrets = await commitAll(arisan, groupId, members);
      await revealAll(arisan, groupId, [alice, bob], secrets.slice(0, 2));
      const eligible = await arisan.getEligible(groupId);
      expect(eligible).to.include(carol.address);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);
    });

    it("denda saat jaminan habis: hanya sisa jaminan (0) yang diambil, tidak menjadi defaulter", async function () {
      const { arisan, alice, bob, carol, dave, members, groupId } = await loadFixture(tightGroupFixture);
      // ronde 1: carol tidak setor -> jaminan 10 habis untuk iuran
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);
      await commitRevealWithWinner(arisan, groupId, [alice, bob], alice);
      expect(await collateralOf(arisan, groupId, 2)).to.equal(0n);

      // ronde 2: carol setor, tapi tidak commit -> denda 1, tapi jaminannya 0
      await depositAll(arisan, groupId, members);
      await commitAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await expect(arisan.connect(dave).advancePhase(groupId))
        .to.emit(arisan, "MemberPenalized")
        .withArgs(groupId, 2n, carol.address, 0n, "tidak commit");
      expect((await arisan.getMemberStatus(groupId, 2)).defaulter[2]).to.equal(false);
    });
  });

  describe("jaminan habis -> defaulter", function () {
    // Skenario: jaminan = iuran. Carol tidak setor dua kali.
    async function makeDefaulter() {
      const ctx = await loadFixture(tightGroupFixture);
      const { arisan, alice, bob, carol, dave, groupId } = ctx;
      // ronde 1: carol tidak setor -> jaminan 10 dipakai untuk iuran (sisa 0). Pemenang: alice
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);
      await commitRevealWithWinner(arisan, groupId, [alice, bob], alice);
      // ronde 2: carol tidak setor lagi -> jaminan 0 -> defaulter
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      const tx = await arisan.connect(dave).advancePhase(groupId);
      return { ...ctx, defaulterTx: tx, carol };
    }

    it("event 'defaulter' dengan jumlah sisa jaminan (0), dan status defaulter tercatat", async function () {
      const { arisan, carol, groupId, defaulterTx } = await makeDefaulter();
      await expect(defaulterTx).to.emit(arisan, "MemberPenalized").withArgs(groupId, 2n, carol.address, 0n, "defaulter");
      const st = await arisan.getMemberStatus(groupId, 2);
      expect(st.defaulter[2]).to.equal(true);
    });

    it("defaulter dikeluarkan dari peserta undian", async function () {
      const { arisan, carol, groupId } = await makeDefaulter();
      expect(await arisan.getEligible(groupId)).to.not.include(carol.address);
    });

    it("grup langsung selesai jika sisa anggota sudah menang atau defaulter", async function () {
      const { arisan, alice, bob, carol, groupId } = await makeDefaulter();
      // selesaikan ronde 2 dengan pemenang bob, sehingga ronde 3 dimulai
      await commitRevealWithWinner(arisan, groupId, [alice, bob], bob);
      // grup selesai karena sisa anggota sudah menang atau defaulter
      expect((await arisan.getGroup(groupId)).status).to.equal(Status.Finished);
      await expect(arisan.connect(carol).deposit(groupId, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "GroupNotActive"
      );
    });

    it("defaulter yang masih di ronde aktif ditolak setor dengan IsDefaulter", async function () {
      const { arisan, alice, bob, carol, dave, signers } = await loadFixture(deployFixture);
      const erin = signers[5];
      const members = [alice, bob, carol, erin];
      const id = await createFullGroup(arisan, members, { collateral: DEFAULTS.contribution });
      // ronde 1 & 2: carol tidak setor -> defaulter di ronde 2
      await depositAll(arisan, id, [alice, bob, erin]);
      await passDeadline(arisan, id);
      await arisan.connect(dave).advancePhase(id);
      await commitRevealWithWinner(arisan, id, [alice, bob, erin], alice);
      await depositAll(arisan, id, [alice, bob, erin]);
      await passDeadline(arisan, id);
      await arisan.connect(dave).advancePhase(id);
      await commitRevealWithWinner(arisan, id, [alice, bob, erin], bob);
      // ronde 3 masih berjalan (erin belum menang): carol defaulter tidak boleh setor
      expect((await arisan.getGroup(id)).status).to.equal(Status.Active);
      await expect(arisan.connect(carol).deposit(id, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "IsDefaulter"
      );
      // anggota lain setor -> fase pindah otomatis tanpa menunggu carol
      await depositAll(arisan, id, [alice, bob, erin]);
      expect((await arisan.getGroup(id)).phase).to.equal(Phase.Commit);
    });

    it("defaulter tidak bisa menarik jaminan (NothingToWithdraw) setelah grup selesai", async function () {
      const { arisan, alice, bob, carol, groupId } = await makeDefaulter();
      await commitRevealWithWinner(arisan, groupId, [alice, bob], bob);
      await expect(arisan.connect(carol).withdrawCollateral(groupId)).to.be.revertedWithCustomError(
        arisan,
        "NothingToWithdraw"
      );
    });

    it("peserta undian kosong saat undian: pot dibagi rata ke jaminan anggota yang bukan defaulter (6.1 no. 6)", async function () {
      const { arisan, alice, bob, carol, dave, groupId } = await loadFixture(tightGroupFixture);
      // ronde 1: semua setor, pemenang alice
      await depositAll(arisan, groupId, [alice, bob, carol]);
      await commitRevealWithWinner(arisan, groupId, [alice, bob, carol], alice);
      // ronde 2: carol tidak setor (jaminan 10 -> 0), pemenang bob
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId);
      await commitRevealWithWinner(arisan, groupId, [alice, bob], bob);
      // ronde 3: carol tidak setor lagi -> defaulter -> peserta undian kosong (alice & bob sudah menang)
      await depositAll(arisan, groupId, [alice, bob]);
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId); // -> Commit
      await commitAll(arisan, groupId, [alice, bob]);
      const st0 = await arisan.getMemberStatus(groupId, 3);
      const before = [st0.collateral[0], st0.collateral[1]];

      expect((await arisan.getGroup(groupId)).phase).to.equal(Phase.Reveal);
      await passDeadline(arisan, groupId);
      const tx = arisan.connect(dave).advancePhase(groupId); // alice & bob tidak reveal -> didenda, lalu undian
      await expect(tx).to.emit(arisan, "GroupFinished").withArgs(groupId);
      await expect(tx).to.not.emit(arisan, "WinnerDrawn");

      // pot ronde 3 = iuran alice + bob (20) + denda tidak reveal 2 x 1; denda diambil dari jaminan masing-masing
      const st = await arisan.getMemberStatus(groupId, 3);
      const pot = DEFAULTS.contribution * 2n + FINE * 2n;
      expect(st.collateral[0]).to.equal(before[0] - FINE + pot / 2n);
      expect(st.collateral[1]).to.equal(before[1] - FINE + pot / 2n);
      expect(st.collateral[2]).to.equal(0n);
      // semua dana bisa ditarik: saldo contract = total jaminan yang tercatat
      const balance = await ethers.provider.getBalance(await arisan.getAddress());
      expect(balance).to.equal(st.collateral[0] + st.collateral[1] + st.collateral[2]);
    });
  });

  it("advancePhase boleh dipanggil siapa saja, termasuk bukan anggota", async function () {
    const { arisan, dave, groupId } = await loadFixture(groupFixture);
    await passDeadline(arisan, groupId);
    await expect(arisan.connect(dave).advancePhase(groupId)).to.not.be.reverted;
  });
});
