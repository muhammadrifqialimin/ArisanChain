// Test bagian 4.5: commit & reveal yang valid, dan reveal dengan secret salah ditolak.
const { expect } = require("chai");
const { ethers } = require("hardhat");
const {
  DEFAULTS,
  Phase,
  loadFixture,
  deployFixture,
  createFullGroup,
  makeSecret,
  commitHash,
  depositAll,
  playRound,
  passDeadline,
} = require("./helpers");

// Fixture: grup 3 anggota, semua sudah setor -> ronde 1 fase Commit
async function commitPhaseFixture() {
  const base = await deployFixture();
  const { arisan, alice, bob, carol } = base;
  const members = [alice, bob, carol];
  const groupId = await createFullGroup(arisan, members);
  await depositAll(arisan, groupId, members);
  return { ...base, members, groupId };
}

// Fixture: semua sudah commit -> ronde 1 fase Reveal. Secret dikembalikan untuk dipakai test.
async function revealPhaseFixture() {
  const base = await commitPhaseFixture();
  const { arisan, members, groupId } = base;
  const secrets = members.map(() => makeSecret());
  for (let i = 0; i < members.length; i++) {
    await arisan.connect(members[i]).commit(groupId, commitHash(secrets[i], members[i].address, groupId, 1));
  }
  return { ...base, secrets };
}

const k = (secret) => BigInt(ethers.keccak256(secret));
const xorHex = (...secrets) => ethers.toBeHex(secrets.reduce((acc, s) => acc ^ k(s), 0n), 32);

describe("ArisanChain - commit & reveal", function () {
  describe("commit", function () {
    it("commit valid: event Committed dan status commit tercatat", async function () {
      const { arisan, alice, groupId } = await loadFixture(commitPhaseFixture);
      const hash = commitHash(makeSecret(), alice.address, groupId, 1);
      await expect(arisan.connect(alice).commit(groupId, hash))
        .to.emit(arisan, "Committed")
        .withArgs(groupId, 1n, alice.address);
      const st = await arisan.getMemberStatus(groupId, 1);
      expect(st.committed).to.deep.equal([true, false, false]);
    });

    it("setelah semua yang setor commit, fase otomatis pindah ke Reveal", async function () {
      const { arisan, members, groupId } = await loadFixture(commitPhaseFixture);
      const [a, b, c] = members;
      await arisan.connect(a).commit(groupId, commitHash(makeSecret(), a.address, groupId, 1));
      await arisan.connect(b).commit(groupId, commitHash(makeSecret(), b.address, groupId, 1));
      const tx = await arisan.connect(c).commit(groupId, commitHash(makeSecret(), c.address, groupId, 1));
      const ts = BigInt((await ethers.provider.getBlock(tx.blockNumber)).timestamp);
      await expect(tx)
        .to.emit(arisan, "PhaseAdvanced")
        .withArgs(groupId, 1n, Phase.Reveal, ts + BigInt(DEFAULTS.revealDuration));
      expect((await arisan.getGroup(groupId)).phase).to.equal(Phase.Reveal);
    });

    it("menolak hash 0x000...0 (InvalidParams)", async function () {
      const { arisan, alice, groupId } = await loadFixture(commitPhaseFixture);
      await expect(arisan.connect(alice).commit(groupId, ethers.ZeroHash)).to.be.revertedWithCustomError(
        arisan,
        "InvalidParams"
      );
    });

    it("menolak commit dua kali (AlreadyCommitted)", async function () {
      const { arisan, alice, groupId } = await loadFixture(commitPhaseFixture);
      await arisan.connect(alice).commit(groupId, commitHash(makeSecret(), alice.address, groupId, 1));
      await expect(
        arisan.connect(alice).commit(groupId, commitHash(makeSecret(), alice.address, groupId, 1))
      ).to.be.revertedWithCustomError(arisan, "AlreadyCommitted");
    });

    it("menolak bukan anggota (NotMember)", async function () {
      const { arisan, dave, groupId } = await loadFixture(commitPhaseFixture);
      await expect(
        arisan.connect(dave).commit(groupId, commitHash(makeSecret(), dave.address, groupId, 1))
      ).to.be.revertedWithCustomError(arisan, "NotMember");
    });

    it("menolak commit saat fase Setor (WrongPhase)", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      await expect(
        arisan.connect(alice).commit(id, commitHash(makeSecret(), alice.address, id, 1))
      ).to.be.revertedWithCustomError(arisan, "WrongPhase");
    });

    it("menolak commit setelah tenggat lewat (DeadlinePassed)", async function () {
      const { arisan, alice, groupId } = await loadFixture(commitPhaseFixture);
      await passDeadline(arisan, groupId);
      await expect(
        arisan.connect(alice).commit(groupId, commitHash(makeSecret(), alice.address, groupId, 1))
      ).to.be.revertedWithCustomError(arisan, "DeadlinePassed");
    });

    it("anggota yang iurannya ditutup jaminan tidak bisa commit (NotDeposited)", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const id = await createFullGroup(arisan, [alice, bob, carol]);
      await depositAll(arisan, id, [alice, bob]); // carol tidak setor
      await passDeadline(arisan, id);
      await arisan.connect(dave).advancePhase(id); // iuran carol ditutup dari jaminan
      await expect(
        arisan.connect(carol).commit(id, commitHash(makeSecret(), carol.address, id, 1))
      ).to.be.revertedWithCustomError(arisan, "NotDeposited");
    });
  });

  describe("reveal valid", function () {
    it("hash dari rumus FRONTEND (round uint256) cocok dengan hash yang dihitung contract", async function () {
      const { arisan, alice, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await expect(arisan.connect(alice).reveal(groupId, secrets[0]))
        .to.emit(arisan, "Revealed")
        .withArgs(groupId, 1n, alice.address);
      const st = await arisan.getMemberStatus(groupId, 1);
      expect(st.revealed).to.deep.equal([true, false, false]);
    });

    it("seed = XOR dari keccak256 setiap secret yang sudah di-reveal", async function () {
      const { arisan, alice, bob, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await arisan.connect(alice).reveal(groupId, secrets[0]);
      expect((await arisan.getGroup(groupId)).seed).to.equal(xorHex(secrets[0]));
      await arisan.connect(bob).reveal(groupId, secrets[1]);
      expect((await arisan.getGroup(groupId)).seed).to.equal(xorHex(secrets[0], secrets[1]));
    });

    it("urutan reveal tidak memengaruhi seed", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const sA = makeSecret();
      const sB = makeSecret();
      const ids = [];
      for (let n = 0; n < 2; n++) {
        const id = await createFullGroup(arisan, members);
        await depositAll(arisan, id, members);
        await arisan.connect(alice).commit(id, commitHash(sA, alice.address, id, 1));
        await arisan.connect(bob).commit(id, commitHash(sB, bob.address, id, 1));
        await arisan.connect(carol).commit(id, commitHash(makeSecret(), carol.address, id, 1));
        ids.push(id);
      }
      // grup pertama: A lalu B; grup kedua: B lalu A
      await arisan.connect(alice).reveal(ids[0], sA);
      await arisan.connect(bob).reveal(ids[0], sB);
      await arisan.connect(bob).reveal(ids[1], sB);
      await arisan.connect(alice).reveal(ids[1], sA);
      expect((await arisan.getGroup(ids[0])).seed).to.equal((await arisan.getGroup(ids[1])).seed);
    });
  });

  describe("reveal dengan secret salah ditolak (InvalidReveal)", function () {
    it("secret palsu", async function () {
      const { arisan, alice, groupId } = await loadFixture(revealPhaseFixture);
      await expect(arisan.connect(alice).reveal(groupId, makeSecret())).to.be.revertedWithCustomError(
        arisan,
        "InvalidReveal"
      );
    });

    it("memakai secret milik anggota lain", async function () {
      const { arisan, bob, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await expect(arisan.connect(bob).reveal(groupId, secrets[0])).to.be.revertedWithCustomError(
        arisan,
        "InvalidReveal"
      );
    });

    it("commit dibuat dengan rumus round uint8 (bug bagian 1.6) tidak bisa di-reveal", async function () {
      const { arisan, alice, bob, carol, groupId } = await loadFixture(commitPhaseFixture);
      const s = makeSecret();
      const hashUint8 = ethers.solidityPackedKeccak256(
        ["bytes32", "address", "uint256", "uint8"],
        [s, alice.address, groupId, 1]
      );
      expect(hashUint8).to.not.equal(commitHash(s, alice.address, groupId, 1));
      await arisan.connect(alice).commit(groupId, hashUint8);
      await arisan.connect(bob).commit(groupId, commitHash(makeSecret(), bob.address, groupId, 1));
      await arisan.connect(carol).commit(groupId, commitHash(makeSecret(), carol.address, groupId, 1));
      await expect(arisan.connect(alice).reveal(groupId, s)).to.be.revertedWithCustomError(arisan, "InvalidReveal");
    });

    it("hash yang dibuat untuk ronde lain tidak bisa dipakai (anti replay)", async function () {
      const { arisan, alice, bob, carol, groupId } = await loadFixture(commitPhaseFixture);
      const s = makeSecret();
      await arisan.connect(alice).commit(groupId, commitHash(s, alice.address, groupId, 2)); // ronde salah
      await arisan.connect(bob).commit(groupId, commitHash(makeSecret(), bob.address, groupId, 1));
      await arisan.connect(carol).commit(groupId, commitHash(makeSecret(), carol.address, groupId, 1));
      await expect(arisan.connect(alice).reveal(groupId, s)).to.be.revertedWithCustomError(arisan, "InvalidReveal");
    });
  });

  describe("reveal di kondisi salah", function () {
    it("reveal dua kali ditolak (AlreadyRevealed)", async function () {
      const { arisan, alice, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await arisan.connect(alice).reveal(groupId, secrets[0]);
      await expect(arisan.connect(alice).reveal(groupId, secrets[0])).to.be.revertedWithCustomError(
        arisan,
        "AlreadyRevealed"
      );
    });

    it("reveal saat fase Commit ditolak (WrongPhase)", async function () {
      const { arisan, alice, groupId } = await loadFixture(commitPhaseFixture);
      const s = makeSecret();
      await arisan.connect(alice).commit(groupId, commitHash(s, alice.address, groupId, 1));
      await expect(arisan.connect(alice).reveal(groupId, s)).to.be.revertedWithCustomError(arisan, "WrongPhase");
    });

    it("anggota yang tidak commit tidak bisa reveal (NotCommitted)", async function () {
      const { arisan, alice, bob, carol, dave, groupId } = await loadFixture(commitPhaseFixture);
      await arisan.connect(alice).commit(groupId, commitHash(makeSecret(), alice.address, groupId, 1));
      await arisan.connect(bob).commit(groupId, commitHash(makeSecret(), bob.address, groupId, 1));
      await passDeadline(arisan, groupId);
      await arisan.connect(dave).advancePhase(groupId); // carol didenda, fase -> Reveal
      await expect(arisan.connect(carol).reveal(groupId, makeSecret())).to.be.revertedWithCustomError(
        arisan,
        "NotCommitted"
      );
    });

    it("reveal setelah tenggat lewat ditolak (DeadlinePassed)", async function () {
      const { arisan, alice, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await passDeadline(arisan, groupId);
      await expect(arisan.connect(alice).reveal(groupId, secrets[0])).to.be.revertedWithCustomError(
        arisan,
        "DeadlinePassed"
      );
    });

    it("bukan anggota tidak bisa reveal (NotMember)", async function () {
      const { arisan, dave, groupId, secrets } = await loadFixture(revealPhaseFixture);
      await expect(arisan.connect(dave).reveal(groupId, secrets[0])).to.be.revertedWithCustomError(
        arisan,
        "NotMember"
      );
    });
  });

  // ---------------- Bagian 4.6 ----------------

  describe("pemenang: tidak menang dua kali, semua menang tepat sekali", function () {
    /** Mainkan arisan sampai selesai; kembalikan daftar pemenang per ronde dan info peserta undian. */
    async function playUntilFinished(arisan, groupId, members) {
      const winners = [];
      const eligibleCounts = [];
      const expectedWinners = [];
      for (let round = 1; round <= members.length; round++) {
        const eligible = await arisan.getEligible(groupId);
        eligibleCounts.push(eligible.length);

        await depositAll(arisan, groupId, members);
        const secrets = members.map(() => makeSecret());
        for (let i = 0; i < members.length; i++) {
          await arisan.connect(members[i]).commit(groupId, commitHash(secrets[i], members[i].address, groupId, round));
        }
        for (let i = 0; i < members.length; i++) {
          await arisan.connect(members[i]).reveal(groupId, secrets[i]);
        }
        // Pemenang yang seharusnya, dihitung ulang di luar contract: eligible[seed % jumlah]
        const seed = secrets.reduce((acc, s) => acc ^ k(s), 0n);
        expectedWinners.push(eligible[Number(seed % BigInt(eligible.length))]);
        winners.push(await arisan.getRoundWinner(groupId, round));
      }
      return { winners, eligibleCounts, expectedWinners };
    }

    it("arisan 3 anggota: 3 pemenang berbeda, semua tercatat menang, grup Selesai", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      const { winners } = await playUntilFinished(arisan, id, members);

      expect(new Set(winners).size).to.equal(3);
      expect([...winners].sort()).to.deep.equal(members.map((m) => m.address).sort());
      const st = await arisan.getMemberStatus(id, 3);
      expect(st.won).to.deep.equal([true, true, true]);
      expect((await arisan.getGroup(id)).status).to.equal(2n); // Finished
    });

    it("peserta undian berkurang satu setiap ronde (pemenang dikeluarkan dari undian)", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      const { winners, eligibleCounts } = await playUntilFinished(arisan, id, members);
      expect(eligibleCounts).to.deep.equal([3, 2, 1]);
      // pemenang ronde sebelumnya tidak pernah muncul lagi sebagai pemenang
      for (let i = 1; i < winners.length; i++) {
        expect(winners.slice(0, i)).to.not.include(winners[i]);
      }
    });

    it("pemenang dipilih tepat dengan rumus eligible[seed % jumlahPeserta] (bisa diverifikasi siapa saja)", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      const { winners, expectedWinners } = await playUntilFinished(arisan, id, members);
      expect(winners).to.deep.equal(expectedWinners);
    });

    it("pemenang ronde sebelumnya tetap ikut setor/commit/reveal tapi tidak menang lagi", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      const { winners } = await playUntilFinished(arisan, id, members);
      // pemenang ronde 1 tercatat setor, commit, dan reveal di ronde 2 dan 3
      const idx = members.findIndex((m) => m.address === winners[0]);
      for (const round of [2, 3]) {
        const st = await arisan.getMemberStatus(id, round);
        expect([st.deposited[idx], st.committed[idx], st.revealed[idx]]).to.deep.equal([true, true, true]);
      }
      expect(winners.filter((w) => w === winners[0]).length).to.equal(1);
    });

    it("arisan 10 anggota: setiap anggota menang tepat sekali dalam 10 ronde", async function () {
      const { arisan, signers } = await loadFixture(deployFixture);
      const members = signers.slice(1, 11);
      const id = await createFullGroup(arisan, members, { maxMembers: 10 });
      const { winners, eligibleCounts } = await playUntilFinished(arisan, id, members);
      expect(new Set(winners).size).to.equal(10);
      expect(eligibleCounts).to.deep.equal([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
      expect((await arisan.getGroup(id)).status).to.equal(2n);
    });

    it("diulang 5 grup dengan secret acak: tidak pernah ada pemenang ganda", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const members = [alice, bob, carol, dave];
      for (let n = 0; n < 5; n++) {
        const id = await createFullGroup(arisan, members);
        const { winners } = await playUntilFinished(arisan, id, members);
        expect(new Set(winners).size).to.equal(4);
      }
    });
  });

  // ---------------- Bagian 4.7 ----------------

  describe("jumlah dana yang dicairkan ke pemenang tepat", function () {
    /**
     * Siapkan ronde sampai tinggal reveal terakhir, lalu kembalikan:
     * - promise transaksi reveal terakhir (yang memicu undian)
     * - alamat pemenang yang seharusnya (dihitung dari seed)
     */
    async function lastRevealTx(arisan, groupId, members, secrets) {
      const g = await arisan.getGroup(groupId);
      const eligible = await arisan.getEligible(groupId);
      const revealers = members.filter((_, i) => secrets[i] !== null);
      const revealSecrets = secrets.filter((s) => s !== null);
      for (let i = 0; i < revealers.length - 1; i++) {
        await arisan.connect(revealers[i]).reveal(groupId, revealSecrets[i]);
      }
      const seed = revealSecrets.reduce((acc, s) => acc ^ k(s), 0n);
      const winner = eligible[Number(seed % BigInt(eligible.length))];
      const last = revealers[revealers.length - 1];
      return {
        tx: arisan.connect(last).reveal(groupId, revealSecrets[revealSecrets.length - 1]),
        winner,
        round: g.currentRound,
      };
    }

    it("pemenang menerima tepat iuran x jumlah anggota, dan contract berkurang sebesar itu", async function () {
      const { arisan, members, groupId, secrets } = await loadFixture(revealPhaseFixture);
      const pot = DEFAULTS.contribution * 3n;
      const { tx, winner } = await lastRevealTx(arisan, groupId, members, secrets);
      const winnerSigner = members.find((m) => m.address === winner);

      // changeEtherBalances tidak menghitung biaya gas, jadi angkanya tepat walau pemenang adalah pengirim tx
      await expect(tx).to.changeEtherBalances([winnerSigner, arisan], [pot, -pot]);
    });

    it("event WinnerDrawn mencatat jumlah yang sama, dan pot direset ke 0 untuk ronde berikutnya", async function () {
      const { arisan, members, groupId, secrets } = await loadFixture(revealPhaseFixture);
      const { tx, winner } = await lastRevealTx(arisan, groupId, members, secrets);
      await expect(tx)
        .to.emit(arisan, "WinnerDrawn")
        .withArgs(groupId, 1n, winner, DEFAULTS.contribution * 3n);
      const g = await arisan.getGroup(groupId);
      expect(g.currentRound).to.equal(2n);
      expect(g.pot).to.equal(0n);
    });

    it("pemenang menerima pot + denda: anggota yang tidak reveal menambah 10% iuran ke pot", async function () {
      const { arisan, dave, members, groupId, secrets } = await loadFixture(revealPhaseFixture);
      // alice & bob reveal, carol tidak
      await arisan.connect(members[0]).reveal(groupId, secrets[0]);
      await arisan.connect(members[1]).reveal(groupId, secrets[1]);
      await passDeadline(arisan, groupId);

      const fine = (DEFAULTS.contribution * 1000n) / 10_000n;
      const expectedPot = DEFAULTS.contribution * 3n + fine;
      const eligible = await arisan.getEligible(groupId);
      const seed = k(secrets[0]) ^ k(secrets[1]);
      const winner = eligible[Number(seed % BigInt(eligible.length))];
      const winnerSigner = members.find((m) => m.address === winner);

      const tx = arisan.connect(dave).advancePhase(groupId);
      await expect(tx).to.emit(arisan, "WinnerDrawn").withArgs(groupId, 1n, winner, expectedPot);
      await expect(tx).to.changeEtherBalances([winnerSigner, arisan], [expectedPot, -expectedPot]);
      // jaminan carol (anggota ke-3) berkurang sebesar denda
      expect((await arisan.getMemberStatus(groupId, 1)).collateral[2]).to.equal(DEFAULTS.collateral - fine);
    });

    it("iuran yang ditutup jaminan ikut masuk pot: pemenang tetap menerima iuran x jumlah anggota", async function () {
      const { arisan, alice, bob, carol, dave } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      await depositAll(arisan, id, [alice, bob]); // carol tidak setor
      await passDeadline(arisan, id);
      await arisan.connect(dave).advancePhase(id); // 10 diambil dari jaminan carol
      const sA = makeSecret();
      const sB = makeSecret();
      await arisan.connect(alice).commit(id, commitHash(sA, alice.address, id, 1));
      await arisan.connect(bob).commit(id, commitHash(sB, bob.address, id, 1));
      const { tx, winner } = await lastRevealTx(arisan, id, [alice, bob], [sA, sB]);
      const winnerSigner = members.find((m) => m.address === winner);
      const pot = DEFAULTS.contribution * 3n;
      await expect(tx).to.changeEtherBalances([winnerSigner, arisan], [pot, -pot]);
    });

    it("nominal pecahan dan 5 anggota: pemenang menerima tepat 1,5 x 5 = 7,5", async function () {
      const { arisan, signers } = await loadFixture(deployFixture);
      const members = signers.slice(1, 6);
      const contribution = ethers.parseEther("1.5");
      const id = await createFullGroup(arisan, members, {
        contribution,
        collateral: ethers.parseEther("3"),
        maxMembers: 5,
      });
      await depositAll(arisan, id, members);
      const secrets = members.map(() => makeSecret());
      for (let i = 0; i < members.length; i++) {
        await arisan.connect(members[i]).commit(id, commitHash(secrets[i], members[i].address, id, 1));
      }
      const { tx, winner } = await lastRevealTx(arisan, id, members, secrets);
      const winnerSigner = members.find((m) => m.address === winner);
      const pot = ethers.parseEther("7.5");
      expect(contribution * 5n).to.equal(pot);
      await expect(tx).to.changeEtherBalances([winnerSigner, arisan], [pot, -pot]);
    });

    it("satu arisan penuh: total dana dicairkan = iuran x anggota x ronde, sisa contract = total jaminan", async function () {
      const { arisan, alice, bob, carol } = await loadFixture(deployFixture);
      const members = [alice, bob, carol];
      const id = await createFullGroup(arisan, members);
      const filter = arisan.filters.WinnerDrawn(id);
      for (let r = 0; r < 3; r++) await playRound(arisan, id, members);
      const events = await arisan.queryFilter(filter);
      const totalPaid = events.reduce((acc, e) => acc + e.args.amount, 0n);
      expect(events.length).to.equal(3);
      expect(totalPaid).to.equal(DEFAULTS.contribution * 3n * 3n);
      expect(await ethers.provider.getBalance(await arisan.getAddress())).to.equal(DEFAULTS.collateral * 3n);
    });
  });
});
