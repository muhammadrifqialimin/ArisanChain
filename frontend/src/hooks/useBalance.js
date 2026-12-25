// Saldo koin native akun yang terhubung dan harga gas saat ini (keduanya dalam wei).
// Bernilai null selama belum terbaca. Dibaca ulang setiap beberapa detik.
import { useEffect, useState } from 'react'
import { useWallet } from '../context/WalletContext'

const REFRESH_MS = 4000
const EMPTY = { balance: null, gasPrice: null }

export function useBalance() {
  const { provider, account } = useWallet()
  const [state, setState] = useState(EMPTY)

  useEffect(() => {
    if (!provider || !account) return
    let active = true
    let timer
    const load = async () => {
      try {
        const [balance, fee] = await Promise.all([provider.getBalance(account), provider.getFeeData()])
        if (active) setState({ balance, gasPrice: fee.maxFeePerGas ?? fee.gasPrice })
      } catch {
        if (active) setState(EMPTY)
      }
      if (active) timer = setTimeout(load, REFRESH_MS)
    }
    load()
    return () => {
      active = false
      clearTimeout(timer)
      setState(EMPTY)
    }
  }, [provider, account])

  return state
}
