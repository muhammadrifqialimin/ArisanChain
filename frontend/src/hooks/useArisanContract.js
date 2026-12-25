// Instance contract ArisanChain di jaringan yang sedang dipakai wallet.
//   contract           -> untuk membaca data (fungsi view, event)
//   getWriteContract() -> untuk mengirim transaksi (ditandatangani lewat MetaMask)
//   send(...)          -> kirim transaksi aksi grup dengan cadangan gas
// useTransaction() mencatat status satu transaksi untuk ditampilkan lewat <TxStatus>.
import { useCallback, useMemo, useState } from 'react'
import { Contract } from 'ethers'
import artifact from '../contracts/ArisanChain.json'
import { getContractAddress } from '../config/networks'
import { useWallet } from '../context/WalletContext'
import { contractErrorName, txErrorMessage } from '../lib/errors'

// Anggota terakhir yang beraksi ikut memindahkan fase atau mengundi pemenang, sehingga butuh gas lebih banyak
// (reveal: 92 ribu -> 264 ribu dengan 10 anggota). Jika beberapa anggota beraksi hampir bersamaan, perkiraan gas
// dibuat sebelum tahu siapa yang terakhir. Cadangan ini mencegah kehabisan gas; gas yang tidak terpakai tidak dibayar.
const GAS_HEADROOM = 250_000n

/** Batas atas gas satu aksi grup termasuk cadangan, untuk cek saldo. Termahal: advancePhase, 444 ribu. */
export const MAX_ACTION_GAS = 700_000n

export function useArisanContract() {
  const { provider, chainId, getSigner } = useWallet()
  const address = getContractAddress(chainId)

  const contract = useMemo(
    () => (provider && address ? new Contract(address, artifact.abi, provider) : null),
    [provider, address]
  )

  const getWriteContract = useCallback(async () => {
    // Transaksi ke alamat tanpa contract tetap "sukses" di blockchain, padahal tidak terjadi apa-apa
    // (misalnya hardhat node baru dijalankan ulang dan belum di-deploy). Jadi dicek dulu.
    if ((await provider.getCode(address)) === '0x') {
      throw Object.assign(new Error('Contract tidak ditemukan.'), { code: 'NO_CONTRACT' })
    }
    return contract.connect(await getSigner())
  }, [contract, provider, address, getSigner])

  /** Contoh: send('joinGroup', [groupId], jaminan). Mengembalikan transaksi; tunggu hasilnya dengan tx.wait(). */
  const send = useCallback(
    async (method, args, value = 0n) => {
      const write = await getWriteContract()
      const gas = await write[method].estimateGas(...args, { value })
      return write[method](...args, { value, gasLimit: gas + GAS_HEADROOM })
    },
    [getWriteContract]
  )

  return { contract, getWriteContract, send }
}

/** Tulisan tombol selama transaksi berjalan. */
const PENDING_LABEL = { signing: 'Menunggu MetaMask', mining: 'Memproses transaksi' }

export function useTransaction() {
  // null atau { status: 'signing' | 'mining' | 'success' | 'failed', text, hash }
  const [tx, setTx] = useState(null)

  /**
   * Jalankan satu transaksi. request() mengirimnya, misalnya () => send('deposit', [id], iuran).
   * after() dijalankan sebelum hasilnya tampil, biasanya membaca ulang data supaya tombol lama tidak sempat muncul lagi.
   * Mengembalikan { outcome, receipt, errorName }. outcome: 'ok' | 'failed' | 'unknown' (terkirim, hasil belum pasti).
   */
  async function run(request, { success, failure, after }) {
    let sent = null
    let result
    setTx({ status: 'signing' })
    try {
      sent = await request()
      setTx({ status: 'mining', hash: sent.hash })
      result = { outcome: 'ok', receipt: await sent.wait() }
    } catch (err) {
      result = {
        outcome: sent && err?.code !== 'CALL_EXCEPTION' ? 'unknown' : 'failed',
        errorName: contractErrorName(err),
        text: txErrorMessage(err, sent !== null, failure),
      }
    }
    await after?.()
    const ok = result.outcome === 'ok'
    setTx({ status: ok ? 'success' : 'failed', text: ok ? success : result.text, hash: sent?.hash })
    return result
  }

  /** Tampilkan kegagalan yang terjadi sebelum transaksi sempat dikirim. */
  const fail = (text) => setTx({ status: 'failed', text })

  const clear = () => setTx(null)

  const pendingLabel = PENDING_LABEL[tx?.status]
  return { tx, run, fail, clear, busy: Boolean(pendingLabel), pendingLabel }
}
