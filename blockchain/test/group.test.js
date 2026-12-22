// Test bagian 4.2: membuat grup, validasi parameter, bergabung, grup penuh, dan aktivasi.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");
const { DEFAULTS, Status, Phase, loadFixture, deployFixture, createGroup, createFullGroup } = require("./helpers");

describe("ArisanChain - grup", function () {
  describe("createGroup", function () {
    it("membuat grup Open dengan data yang benar dan event GroupCreated", async function () {
      const { arisan, creator } = await loadFixture(deployFixture);
      const d = DEFAULTS;

      await expect(
        arisan.createGroup(d.contribution, d.collateral, d.maxMembers, d.depositDuration, d.commitDuration, d.revealDuration)
      )
        .to.emit(arisan, "GroupCreated")
        .withArgs(1n, creator.address, d.contribution, d.collateral, d.maxMembers);

      const g = await arisan.getGroup(1);
      expect(await arisan.groupCount()).to.equal(1n);
      expect(g.creator).to.equal(creator.address);
      expect(g.contribution).to.equal(d.contribution);
      expect(g.collateral).to.equal(d.collateral);
      expect(g.maxMembers).to.equal(BigInt(d.maxMembers));
      expect(g.depositDuration).to.equal(BigInt(d.depositDuration));
      expect(g.commitDuration).to.equal(BigInt(d.commitDuration));
      expect(g.revealDuration).to.equal(BigInt(d.revealDuration));
      expect(g.status).to.equal(Status.Open);
      expect(g.currentRound).to.equal(0n);
      expect(g.members).to.be.empty;
    });

    it("ID grup bertambah berurutan mulai dari 1", async function () {
      const { arisan } = await loadFixture(deployFixture);
      expect(await createGroup(arisan)).to.equal(1n);
      expect(await createGroup(arisan)).to.equal(2n);
      expect(await arisan.groupCount()).to.equal(2n);
    });

    it("pembuat grup tidak otomatis menjadi anggota", async function () {
      const { arisan } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      expect(await arisan.getMembers(id)).to.be.empty;
    });

    describe("validasi parameter (InvalidParams)", function () {
      const kasusSalah = [
        ["maxMembers kurang dari 3", { maxMembers: 2 }],
        ["maxMembers lebih dari 10", { maxMembers: 11 }],
        ["iuran 0", { contribution: 0n }],
        ["jaminan lebih kecil dari iuran", { collateral: ethers.parseEther("5") }],
        ["durasi setor 0", { depositDuration: 0 }],
        ["durasi commit 0", { commitDuration: 0 }],
        ["durasi reveal 0", { revealDuration: 0 }],
      ];
      for (const [nama, params] of kasusSalah) {
        it(`menolak ${nama}`, async function () {
          const { arisan } = await loadFixture(deployFixture);
          await expect(createGroup(arisan, params)).to.be.revertedWithCustomError(arisan, "InvalidParams");
        });
      }

      it("menerima batas bawah dan atas: 3 dan 10 anggota, jaminan sama dengan iuran", async function () {
        const { arisan } = await loadFixture(deployFixture);
        await expect(createGroup(arisan, { maxMembers: 3 })).to.not.be.reverted;
        await expect(createGroup(arisan, { maxMembers: 10 })).to.not.be.reverted;
        await expect(createGroup(arisan, { collateral: DEFAULTS.contribution })).to.not.be.reverted;
      });
    });
  });

  describe("joinGroup", function () {
    it("anggota gabung dengan jaminan tepat: event, saldo, dan daftar anggota benar", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);

      const tx = arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await expect(tx).to.emit(arisan, "MemberJoined").withArgs(id, alice.address);
      await expect(tx).to.changeEtherBalances([alice, arisan], [-DEFAULTS.collateral, DEFAULTS.collateral]);

      expect(await arisan.getMembers(id)).to.deep.equal([alice.address]);
      const st = await arisan.getMemberStatus(id, 1);
      expect(st.collateral[0]).to.equal(DEFAULTS.collateral);
      expect((await arisan.getGroup(id)).status).to.equal(Status.Open);
    });

    it("pembuat grup boleh gabung seperti anggota lain", async function () {
      const { arisan, creator } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      await expect(arisan.connect(creator).joinGroup(id, { value: DEFAULTS.collateral }))
        .to.emit(arisan, "MemberJoined")
        .withArgs(id, creator.address);
    });

    it("menolak jaminan yang tidak tepat (WrongAmount)", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      for (const value of [0n, DEFAULTS.collateral - 1n, DEFAULTS.collateral + 1n]) {
        await expect(arisan.connect(alice).joinGroup(id, { value })).to.be.revertedWithCustomError(arisan, "WrongAmount");
      }
    });

    it("menolak grup yang tidak ada (GroupNotFound)", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      await createGroup(arisan);
      for (const id of [0, 99]) {
        await expect(arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral })).to.be.revertedWithCustomError(
          arisan,
          "GroupNotFound"
        );
      }
    });

    it("menolak anggota yang gabung dua kali (AlreadyMember)", async function () {
      const { arisan, alice } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await expect(arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral })).to.be.revertedWithCustomError(
        arisan,
        "AlreadyMember"
      );
    });
  });

  describe("grup penuh dan aktivasi", function () {
    it("anggota terakhir mengaktifkan grup dan memulai ronde 1 fase Setor", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await arisan.connect(bob).joinGroup(id, { value: DEFAULTS.collateral });

      const tx = await arisan.connect(carol).joinGroup(id, { value: DEFAULTS.collateral });
      const ts = BigInt((await ethers.provider.getBlock(tx.blockNumber)).timestamp);
      const deadline = ts + BigInt(DEFAULTS.depositDuration);

      await expect(tx).to.emit(arisan, "GroupActivated").withArgs(id);
      await expect(tx).to.emit(arisan, "PhaseAdvanced").withArgs(id, 1n, Phase.Deposit, deadline);

      const g = await arisan.getGroup(id);
      expect(g.status).to.equal(Status.Active);
      expect(g.currentRound).to.equal(1n);
      expect(g.phase).to.equal(Phase.Deposit);
      expect(g.phaseDeadline).to.equal(deadline);
      expect(g.pot).to.equal(0n);
      expect(g.members).to.deep.equal([alice.address, bob.address, carol.address]);
    });

    it("grup belum aktif sebelum anggota terakhir bergabung", async function () {
      const { arisan, alice, bob } = await loadFixture(deployFixture);
      const id = await createGroup(arisan);
      await arisan.connect(alice).joinGroup(id, { value: DEFAULTS.collateral });
      await expect(arisan.connect(bob).joinGroup(id, { value: DEFAULTS.collateral })).to.not.emit(arisan, "GroupActivated");
      expect((await arisan.getGroup(id)).status).to.equal(Status.Open);
    });

    it("menolak gabung setelah grup penuh (GroupNotOpen)", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      await expect(arisan.connect(dave).joinGroup(id, { value: DEFAULTS.collateral })).to.be.revertedWithCustomError(
        arisan,
        "GroupNotOpen"
      );
    });

    it("saldo contract sama dengan total jaminan semua anggota", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      await createFullGroup(arisan, [alice, bob, carol]);
      expect(await ethers.provider.getBalance(await arisan.getAddress())).to.equal(DEFAULTS.collateral * 3n);
    });

    it("grup 10 anggota aktif tepat saat anggota ke-10 bergabung", async function () {
      const { arisan, signers } = await loadFixture(deployFixture);
      const members = signers.slice(1, 11);
      const id = await createFullGroup(arisan, members, { maxMembers: 10 });
      const g = await arisan.getGroup(id);
      expect(g.status).to.equal(Status.Active);
      expect(g.members.length).to.equal(10);
    });
  });

  it("menolak koin yang dikirim langsung ke contract (tidak ada receive/fallback)", async function () {
    const { arisan, alice } = await loadFixture(deployFixture);
    await expect(alice.sendTransaction({ to: await arisan.getAddress(), value: 1n })).to.be.reverted;
  });

  it("waktu blok dipakai untuk tenggat (sanity check time helper)", async function () {
    const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
    const id = await createFullGroup(arisan, [alice, bob, carol]);
    const g = await arisan.getGroup(id);
    expect(g.phaseDeadline).to.be.greaterThan(BigInt(await time.latest()));
  });
});
