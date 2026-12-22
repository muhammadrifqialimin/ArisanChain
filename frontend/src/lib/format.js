// Fungsi format tampilan: alamat, nominal koin, waktu.
import { formatEther } from 'ethers'

/** 0x12ab34...9f3c -> "0x12ab…9f3c" */
export function shortAddress(address) {
  if (!address) return ''
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

/** Nominal wei (bigint) -> "1.234,5 CMU" dengan format angka Indonesia. */
export function formatCoin(wei, { symbol = 'CMU', maxDecimals = 4 } = {}) {
  if (wei === null || wei === undefined) return '–'
  const value = Number(formatEther(wei))
  const text = value.toLocaleString('id-ID', { maximumFractionDigits: maxDecimals })
  return symbol ? `${text} ${symbol}` : text
}
