# ArisanChain

Website arisan berbasis blockchain. Iuran dan jaminan disimpan smart contract, pemenang diundi dengan commit-reveal, dan pot langsung dicairkan ke pemenang. Mata uang arisan adalah koin CointMU, koin native jaringan blockchain kampus. Di lokal, koin native Hardhat (ETH tes) dipakai sebagai penggantinya, jadi tidak perlu token tiruan atau langkah approve.

Tugas Mata Kuliah Blockchain, Program Studi Teknologi Informasi, Universitas Muhammadiyah Yogyakarta, Kelompok 5.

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

> Status: project masih di Tahap 1. Perintah di bawah baru bisa dipakai setelah tahap terkait selesai.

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

### 3. MetaMask

Tambahkan jaringan `http://127.0.0.1:8545` dengan chain ID `31337`, lalu impor akun tes dari output `npx hardhat node`. Setiap akun tes sudah berisi 10.000 ETH tes. Akun tes hanya untuk lokal, jangan dipakai di jaringan lain.

## Jaringan CointMU kampus

Aplikasi akhir dijalankan di jaringan blockchain internal Prodi TI UMY. Konfigurasinya diisi di `blockchain/.env` (lihat `blockchain/.env.example`) dan hanya bisa diakses dari jaringan kampus.

```bash
npx hardhat run scripts/deploy-arisan.js --network cointmu
npx hardhat run scripts/export-to-frontend.js --network cointmu
```
