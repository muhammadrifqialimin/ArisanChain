// Fungsi format tampilan: alamat, nominal koin, waktu.
import { formatEther } from 'ethers'

/** 0x12ab34...9f3c -> "0x12ab…9f3c" */
export function shortAddress(address) {
  if (!address) return ''
  return `${address.slice(0, 6)}…${address.slice(-4)}`
}

/** Nominal wei (bigint) -> "1.234,5 CMU" dengan format angka Indonesia. */
export function formatCoin(wei, { symbol = 'CMU', maxDecimals = 18 } = {}) {
  if (wei === null || wei === undefined) return '–'
  const value = Number(formatEther(wei))
  const text = value.toLocaleString('id-ID', { maximumFractionDigits: maxDecimals })
  return symbol ? `${text} ${symbol}` : text
}

/** Durasi dalam menit -> "6 menit", "1 jam 30 menit", "7 hari". */
export function formatMinutes(total) {
  const parts = [
    [Math.floor(total / 1440), 'hari'],
    [Math.floor((total % 1440) / 60), 'jam'],
    [total % 60, 'menit'],
  ]
  return parts
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n.toLocaleString('id-ID')} ${unit}`)
    .join(' ')
}

/** Timestamp blockchain (detik) -> "24 Des, 10.34". */
export function formatTime(seconds) {
  if (seconds === null || seconds === undefined) return '–'
  return new Date(seconds * 1000).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
}
