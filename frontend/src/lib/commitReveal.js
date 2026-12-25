// Angka rahasia (secret) untuk commit-reveal: buat, simpan di localStorage, dan unduh cadangannya (CLAUDE.md 7.3).
// slot = { chainId, groupId, round, account }: satu secret untuk satu anggota di satu ronde.
import { getAddress, hexlify, randomBytes, solidityPackedKeccak256 } from 'ethers'

const storageKey = ({ chainId, groupId, round, account }) =>
  `arisan:secret:${chainId}:${groupId}:${round}:${account.toLowerCase()}`

export function createSecret() {
  return hexlify(randomBytes(32))
}

/** Hash yang dikirim saat commit. Rumusnya harus sama persis dengan reveal() di ArisanChain.sol. */
export function commitHash(secret, { account, groupId, round }) {
  return solidityPackedKeccak256(['bytes32', 'address', 'uint256', 'uint256'], [secret, account, groupId, round])
}

/** Melempar error jika browser menolak menyimpan (misalnya penyimpanan diblokir). */
export function saveSecret(slot, secret) {
  localStorage.setItem(storageKey(slot), secret)
}

/** Secret yang tersimpan, atau null jika tidak ada di browser ini. */
export function loadSecret(slot) {
  try {
    return localStorage.getItem(storageKey(slot))
  } catch {
    return null
  }
}

/** Ambil secret dari teks yang ditempel: nilai Secret saja atau seluruh isi file cadangan. null jika tidak ada. */
export function parseSecret(text) {
  return text.match(/0x[0-9a-fA-F]{64}(?![0-9a-fA-F])/)?.[0] ?? null
}

export function downloadBackup(slot, secret) {
  const text = [
    'ArisanChain - cadangan secret',
    `Jaringan (chainId): ${slot.chainId}`,
    `Grup: ${slot.groupId}`,
    `Ronde: ${slot.round}`,
    `Alamat: ${getAddress(slot.account)}`,
    `Secret: ${secret}`,
    '',
  ].join('\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
  const link = document.createElement('a')
  link.href = url
  link.download = `arisan-secret-g${slot.groupId}-r${slot.round}.txt`
  link.click()
  URL.revokeObjectURL(url)
}
