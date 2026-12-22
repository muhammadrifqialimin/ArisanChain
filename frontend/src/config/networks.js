// Daftar jaringan yang didukung website (CLAUDE.md bagian 10).
// Nilai CointMU diambil dari frontend/.env (lihat .env.example), tidak ditulis langsung di kode.
import addresses from '../contracts/addresses.json'

const env = import.meta.env

const cointmuChainId = Number(env.VITE_COINTMU_CHAIN_ID || 0)

export const NETWORKS = {
  31337: {
    chainId: 31337,
    name: 'Hardhat Lokal',
    rpcUrl: 'http://127.0.0.1:8545',
    explorerUrl: '',
    // Koin native lokal (ETH tes) ditampilkan sebagai CMU supaya sama dengan saat demo (CLAUDE.md 7.7)
    currency: { name: 'CointMU', symbol: 'CMU', decimals: 18 },
  },
  ...(cointmuChainId && {
    [cointmuChainId]: {
      chainId: cointmuChainId,
      name: 'CointMU',
      rpcUrl: env.VITE_COINTMU_RPC_URL || '',
      explorerUrl: env.VITE_COINTMU_EXPLORER_URL || '',
      currency: { name: 'CointMU', symbol: 'CMU', decimals: 18 },
    },
  }),
}

/** Jaringan yang dipakai jika wallet belum terhubung atau berada di jaringan yang salah. */
export const DEFAULT_CHAIN_ID = Number(env.VITE_DEFAULT_CHAIN_ID || 31337)

/** Data jaringan untuk chainId tertentu, atau null jika tidak didukung. */
export function getNetwork(chainId) {
  return NETWORKS[Number(chainId)] ?? null
}

/** true jika jaringan didukung DAN ArisanChain sudah di-deploy di sana (ada di addresses.json). */
export function isSupported(chainId) {
  return Boolean(getNetwork(chainId) && getContractAddress(chainId))
}

/** Alamat contract ArisanChain di jaringan tertentu (dari addresses.json hasil export-to-frontend.js). */
export function getContractAddress(chainId) {
  return addresses[String(Number(chainId))]?.ArisanChain ?? null
}

/** Nomor blok saat contract di-deploy; dipakai sebagai titik awal membaca event riwayat. */
export function getDeployBlock(chainId) {
  return addresses[String(Number(chainId))]?.deployBlock ?? 0
}

/** Parameter untuk MetaMask wallet_addEthereumChain (tombol "Tambah/ganti jaringan"). */
export function toAddChainParams(chainId) {
  const n = getNetwork(chainId)
  if (!n) return null
  return {
    chainId: '0x' + n.chainId.toString(16),
    chainName: n.name,
    rpcUrls: [n.rpcUrl],
    nativeCurrency: n.currency,
    ...(n.explorerUrl && { blockExplorerUrls: [n.explorerUrl] }),
  }
}

/** Link ke block explorer untuk transaksi/alamat, atau null jika jaringan tidak punya explorer web. */
export function explorerLink(chainId, type, value) {
  const base = getNetwork(chainId)?.explorerUrl
  if (!base) return null
  return `${base.replace(/\/$/, '')}/${type}/${value}`
}
