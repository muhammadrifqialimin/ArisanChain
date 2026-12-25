# BlockChain - ArisanChain

Website arisan berbasis blockchain. Iuran dan jaminan disimpan smart contract, pemenang diundi dengan commit-reveal, dan pot langsung dicairkan ke pemenang. Mata uang arisan adalah koin CointMU, koin native jaringan blockchain kampus. Di lokal, koin native Hardhat (ETH tes) dipakai sebagai penggantinya, jadi tidak perlu token tiruan atau langkah approve.

Tugas Mata Kuliah Blockchain, Program Studi Teknologi Informasi, Universitas Muhammadiyah Yogyakarta, Kelompok 5.

## Anggota Kelompok 5

| NIM | Nama |
|---|---|
| 20230140147 | Muhammad Rifqi Alimin |
| 20230140148 | Syandy Arda Syahnuari |
| 20230140068 | Wahyu Agung Prasetyo |
| 20230140057 | Ahmad Ajo Pratama |
| 20230140215 | Junior Ahmad Faisal |
| 20240140199 | Naufal Fazhila Zulkarnain |

## Deskripsi Aplikasi

Pada arisan biasa, uang dipegang satu orang (bandar). Bandar bisa kabur membawa uang, kocokan bisa diatur, dan catatan setoran hanya ia yang pegang. ArisanChain memindahkan peran bandar ke smart contract:

- **Dana dipegang smart contract.** Tidak ada admin, bandar, atau pembuat grup yang bisa menariknya.
- **Kocokan dibuat bersama** dengan commit-reveal. Setiap anggota menyumbang angka rahasia, dan hasilnya bisa diverifikasi siapa saja.
- **Pot langsung cair** ke pemenang dalam transaksi undian yang sama.
- **Semua catatan transparan** di blockchain, tanpa database dan tanpa server backend.
- **Jaminan** menutup iuran anggota yang berhenti setor.

Setiap grup berisi 3 sampai 10 anggota. Jumlah ronde sama dengan jumlah anggota, dan setiap anggota menang tepat satu kali. Satu ronde terdiri dari tiga fase: **Setor**, **Commit**, dan **Reveal**.

## Fitur Utama

Status: ✅ sudah tersedia · 🛠️ sedang dikembangkan

| Fitur | Status |
|---|---|
| Buat grup arisan (iuran, jaminan, jumlah anggota 3–10, durasi tiap fase) | ✅ smart contract · 🛠️ halaman website |
| Gabung grup sambil menyetor jaminan dalam satu transaksi; grup aktif otomatis saat penuh | ✅ smart contract · 🛠️ halaman website |
| Setor iuran per ronde, dengan nominal yang harus tepat | ✅ smart contract · 🛠️ halaman website |
| Undian commit-reveal: secret disimpan di browser, cadangan secret bisa diunduh | ✅ smart contract · 🛠️ halaman website |
| Pencairan pot otomatis ke pemenang | ✅ smart contract |
| Majukan fase setelah tenggat, dan anggota mangkir otomatis didenda (iuran ditutup jaminan, denda 10% iuran untuk yang tidak commit/reveal) | ✅ smart contract |
| Tarik sisa jaminan setelah grup selesai | ✅ smart contract · 🛠️ halaman website |
| Keamanan: tanpa fungsi admin penarik dana, proteksi reentrancy, koin yang dikirim langsung ke contract ditolak | ✅ smart contract |
| Pengujian otomatis (103 test) dan simulasi satu arisan penuh | ✅ |
| Hubungkan MetaMask dan peringatan jaringan salah | ✅ website |
| Halaman Beranda | ✅ website |
| Daftar grup, detail grup (fase, hitung mundur, tabel anggota, pemenang), dan riwayat transaksi | 🛠️ website |
| Deploy ke jaringan blockchain CointMU kampus (chain ID 1912) | 🛠️ |

## Teknologi

Solidity 0.8.24, Hardhat 2, OpenZeppelin Contracts v5, React + Vite, Tailwind CSS v4, ethers.js v6, MetaMask.

## Struktur

| Folder | Isi |
|---|---|
| `blockchain/` | Project Hardhat: smart contract, script deploy, test |
| `frontend/` | Website React + Vite |
| `docs/` | Proposal, laporan, diagram, screenshot |

## Kebutuhan

- Node.js versi LTS
- Git
- MetaMask di browser

## Menjalankan di lokal

> Status: smart contract dan pengujian sudah selesai. Website masih dikembangkan.

### 1. Blockchain

```bash
cd blockchain
npm install
npx hardhat compile
npx hardhat test
```

Terminal 1, jalankan blockchain lokal:

```bash
npx hardhat node
```

Terminal 2, deploy ke lokal:

```bash
npx hardhat run scripts/deploy-arisan.js --network localhost
npx hardhat run scripts/export-to-frontend.js --network localhost
```

Setiap kali `npx hardhat node` dijalankan ulang, blockchain lokal kembali kosong. Deploy ulang, lalu di MetaMask pilih *Clear activity tab data* untuk akun tes supaya nonce tidak error.

### 2. Website

```bash
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173/` untuk Beranda, dan `http://localhost:5173/app.html#/groups` untuk aplikasi.

### 3. MetaMask

Tambahkan jaringan `http://127.0.0.1:8545` dengan chain ID `31337`, lalu impor akun tes dari output `npx hardhat node`. Setiap akun tes sudah berisi 10.000 ETH tes. Akun tes hanya untuk lokal, jangan dipakai di jaringan lain.

## Jaringan CointMU kampus

Aplikasi akhir dijalankan di jaringan blockchain internal Prodi TI UMY. Konfigurasinya diisi di `blockchain/.env` (lihat `blockchain/.env.example`) dan hanya bisa diakses dari jaringan kampus.

```bash
npx hardhat run scripts/deploy-arisan.js --network cointmu
npx hardhat run scripts/export-to-frontend.js --network cointmu
```
