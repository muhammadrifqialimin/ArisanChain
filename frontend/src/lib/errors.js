// Terjemahkan error transaksi ke pesan Bahasa Indonesia.
import { Interface } from 'ethers'
import artifact from '../contracts/ArisanChain.json'

const contractInterface = new Interface(artifact.abi)

const NO_CONTRACT = 'Contract ArisanChain tidak ditemukan di jaringan ini. Deploy ulang contract, lalu coba lagi.'

// Custom error dari ArisanChain.sol yang bisa ditemui pengguna website
const CONTRACT_ERRORS = {
  GroupNotFound: 'Grup ini tidak ditemukan.',
  GroupNotOpen: 'Grup ini sudah penuh, jadi tidak menerima anggota baru.',
  GroupFull: 'Grup ini sudah penuh, jadi tidak menerima anggota baru.',
  AlreadyMember: 'Kamu sudah menjadi anggota grup ini.',
  NotMember: 'Kamu bukan anggota grup ini.',
  IsDefaulter: 'Kamu berstatus defaulter, jadi tidak bisa ikut ronde ini lagi.',
  WrongPhase: 'Fase sudah berpindah. Lihat fase terbaru di halaman ini.',
  DeadlinePassed: 'Tenggat fase ini sudah lewat.',
  DeadlineNotPassed: 'Menurut blockchain, tenggat belum lewat. Tunggu beberapa detik, lalu coba lagi.',
  GroupNotActive: 'Arisan di grup ini tidak sedang berjalan.',
  AlreadyDeposited: 'Kamu sudah setor di ronde ini.',
  NotDeposited: 'Kamu belum setor di ronde ini, jadi tidak bisa commit.',
  AlreadyCommitted: 'Kamu sudah commit di ronde ini.',
  NotCommitted: 'Kamu belum commit di ronde ini, jadi tidak bisa reveal.',
  AlreadyRevealed: 'Kamu sudah reveal di ronde ini.',
  InvalidReveal: 'Secret tidak cocok dengan hash yang kamu commit di ronde ini.',
  GroupNotFinished: 'Jaminan baru bisa ditarik setelah arisan selesai.',
  NothingToWithdraw: 'Tidak ada sisa jaminan yang bisa ditarik.',
  TransferFailed: 'Wallet kamu menolak kiriman koin, jadi jaminan tetap disimpan contract.',
  WrongAmount: 'Jumlah koin yang dikirim tidak sesuai aturan grup.',
  InvalidParams: 'Data yang dikirim tidak memenuhi aturan contract.',
}

/** Nama custom error contract, misalnya 'GroupNotOpen'. ethers hanya memberi kodenya (err.data) saat mengirim transaksi. */
export function contractErrorName(err) {
  // Kode error = 4 byte pertama (0x + 8 digit). Data bisa kosong jika transaksi gagal tanpa alasan.
  return err?.data?.length >= 10 ? contractInterface.parseError(err.data)?.name : undefined
}

/**
 * Pesan untuk transaksi yang gagal.
 * wasSent: true jika transaksi sudah dikirim ke jaringan (gagalnya terjadi saat menunggu hasil).
 */
export function txErrorMessage(err, wasSent, fallback) {
  // Setelah terkirim, transaksi mungkin tetap masuk blok. Jangan bilang gagal supaya tidak terkirim dua kali.
  if (wasSent && err?.code !== 'CALL_EXCEPTION') {
    return 'Transaksi sudah terkirim, tetapi hasilnya belum bisa dipastikan. Cek aktivitas di MetaMask sebelum mencoba lagi.'
  }
  if (err?.code === 'ACTION_REJECTED') return 'Transaksi dibatalkan di MetaMask.'
  if (err?.code === 'INSUFFICIENT_FUNDS') return 'Saldo CMU tidak cukup.'
  if (err?.code === 'NO_CONTRACT') return NO_CONTRACT
  // Sering terjadi di lokal: hardhat node dijalankan ulang, tetapi MetaMask masih mengingat nomor urut yang lama
  if (/nonce/i.test(`${err?.message} ${err?.error?.message}`)) {
    return 'Nomor urut transaksi (nonce) di MetaMask tidak cocok dengan blockchain. Hapus data aktivitas akun ini di pengaturan MetaMask, lalu coba lagi.'
  }
  return CONTRACT_ERRORS[contractErrorName(err)] ?? fallback
}

/** Pesan untuk data yang gagal dibaca dari contract. */
export function readErrorMessage(err) {
  // INVALID_ARGUMENT: nomor grup di alamat halaman bukan angka
  if (contractErrorName(err) === 'GroupNotFound' || err?.code === 'INVALID_ARGUMENT') {
    return CONTRACT_ERRORS.GroupNotFound
  }
  // BAD_DATA: jaringan menjawab, tetapi tidak ada contract di alamat itu
  if (err?.code === 'BAD_DATA') return NO_CONTRACT
  return 'Data tidak bisa dibaca dari blockchain. Pastikan jaringannya aktif, lalu coba lagi.'
}
