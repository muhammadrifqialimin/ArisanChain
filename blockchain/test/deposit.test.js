// Test bagian 4.3: setoran iuran berhasil, bukan anggota ditolak, fase salah ditolak.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  DEFAULTS,
  Phase,
  loadFixture,
  deployFixture,
  createGroup,
  createFullGroup,
  depositAll,
  playRound,
  passDeadline,
} = require("./helpers");

// Fixture: grup 3 anggota yang sudah aktif (ronde 1, fase Setor)
async function activeGroupFixture() {
  const base = await deployFixture();
  const { arisan, alice, bob, carol } = base;
  const members = [alice, bob, carol];
  const groupId = await createFullGroup(arisan, members);
  return { ...base, members, groupId };
}

describe("ArisanChain - setor iuran", function () {
  describe("setor berhasil", function () {
    it("anggota setor iuran tepat: event Deposited, pot bertambah, status setor tercatat", async function () {
      const { arisan, alice, groupId } = await loadFixture(activeGroupFixture);

      await expect(arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution }))
        .to.emit(arisan, "Deposited")
        .withArgs(groupId, 1n, alice.address, DEFAULTS.contribution);

      const g = await arisan.getGroup(groupId);
      expect(g.pot).to.equal(DEFAULTS.contribution);
      expect(g.phase).to.equal(Phase.Deposit);

      const st = await arisan.getMemberStatus(groupId, 1);
      expect(st.deposited).to.deep.equal([true, false, false]);
    });

    it("fase belum pindah selama masih ada anggota yang belum setor", async function () {
      const { arisan, alice, bob, groupId } = await loadFixture(activeGroupFixture);
      await arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution });
      await expect(arisan.connect(bob).deposit(groupId, { value: DEFAULTS.contribution })).to.not.emit(
        arisan,
        "PhaseAdvanced"
      );
      expect((await arisan.getGroup(groupId)).phase).to.equal(Phase.Deposit);
    });

    it("setelah semua anggota setor, fase otomatis pindah ke Commit", async function () {
      const { arisan, alice, bob, carol, groupId } = await loadFixture(activeGroupFixture);
      await arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution });
      await arisan.connect(bob).deposit(groupId, { value: DEFAULTS.contribution });

      const tx = await arisan.connect(carol).deposit(groupId, { value: DEFAULTS.contribution });
      const ts = BigInt((await ethers.provider.getBlock(tx.blockNumber)).timestamp);
      await expect(tx)
        .to.emit(arisan, "PhaseAdvanced")
        .withArgs(groupId, 1n, Phase.Commit, ts + BigInt(DEFAULTS.commitDuration));

      const g = await arisan.getGroup(groupId);
      expect(g.phase).to.equal(Phase.Commit);
      expect(g.pot).to.equal(DEFAULTS.contribution * 3n);
    });

    it("anggota yang sudah menang tetap wajib dan boleh setor di ronde berikutnya", async function () {
      const { arisan, members, groupId } = await loadFixture(activeGroupFixture);
      const winner = await playRound(arisan, groupId, members);
      const winnerSigner = members.find((m) => m.address === winner);

      expect((await arisan.getGroup(groupId)).currentRound).to.equal(2n);
      await expect(arisan.connect(winnerSigner).deposit(groupId, { value: DEFAULTS.contribution }))
        .to.emit(arisan, "Deposited")
        .withArgs(groupId, 2n, winner, DEFAULTS.contribution);
    });
  });

  describe("bukan anggota ditolak", function () {
    it("alamat yang bukan anggota tidak bisa setor (NotMember)", async function () {
      const { arisan, dave, groupId } = await loadFixture(activeGroupFixture);
      await expect(arisan.connect(dave).deposit(groupId, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "NotMember"
      );
    });

    it("pembuat grup yang tidak ikut bergabung juga tidak bisa setor (NotMember)", async function () {
      const { arisan, creator, groupId } = await loadFixture(activeGroupFixture);
      await expect(
        arisan.connect(creator).deposit(groupId, { value: DEFAULTS.contribution })
      ).to.be.revertedWithCustomError(arisan, "NotMember");
    });

    it("setor ke grup yang tidak ada ditolak (GroupNotFound)", async function () {
      const { arisan, alice } = await loadFixture(activeGroupFixture);
      await expect(arisan.connect(alice).deposit(99, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "GroupNotFound"
      );
    });
  });

  describe("fase salah ditolak", function () {
    it("setor di grup yang masih Open ditolak (GroupNotActive)", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await expect(arisan.connect(alice).deposit(id, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "GroupNotActive"
      );
    });

    it("setor saat fase Commit ditolak (WrongPhase)", async function () {
      const { arisan, alice, members, groupId } = await loadFixture(activeGroupFixture);
      await depositAll(arisan, groupId, members);
      await expect(arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "WrongPhase"
      );
    });

    it("setor setelah tenggat fase Setor lewat ditolak (DeadlinePassed)", async function () {
      const { arisan, alice, groupId } = await loadFixture(activeGroupFixture);
      await passDeadline(arisan, groupId);
      await expect(arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "DeadlinePassed"
      );
    });

    it("setor setelah grup Selesai ditolak (GroupNotActive)", async function () {
      const { arisan, alice, members, groupId } = await loadFixture(activeGroupFixture);
      for (let r = 0; r < 3; r++) await playRound(arisan, groupId, members);
      await expect(arisan.connect(alice).deposit(groupId, { value: DEFAULTS.contribution })).to.be.revertedWithCustomError(
        arisan,
        "GroupNotActive"
      );
    });
  });
});
