// State wallet untuk seluruh website: alamat akun, chainId, provider, dan signer (ethers v6 + MetaMask).
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { BrowserProvider } from 'ethers'
import { DEFAULT_CHAIN_ID, isSupported, toAddChainParams } from '../config/networks'

const WalletContext = createContext(null)

/** Pesan error MetaMask dalam Bahasa Indonesia. */
function walletErrorMessage(err) {
  const code = err?.code ?? err?.info?.error?.code
  if (code === 4001 || code === 'ACTION_REJECTED') return 'Permintaan dibatalkan di MetaMask.'
  if (code === -32002) return 'Permintaan sebelumnya masih menunggu. Buka MetaMask untuk melanjutkan.'
  return 'Gagal terhubung ke MetaMask. Coba lagi.'
}

export function WalletProvider({ children }) {
  const ethereum = typeof window !== 'undefined' ? window.ethereum : undefined
  const hasWallet = Boolean(ethereum)

  const [account, setAccount] = useState(null)
  const [chainId, setChainId] = useState(null)
  const [connecting, setConnecting] = useState(false)
  const [error, setError] = useState(null)

  // Baca kondisi awal tanpa memunculkan popup MetaMask (eth_accounts, bukan eth_requestAccounts)
  useEffect(() => {
    if (!ethereum) return
    let active = true
    Promise.all([ethereum.request({ method: 'eth_accounts' }), ethereum.request({ method: 'eth_chainId' })])
      .then(([accounts, chain]) => {
        if (!active) return
        setAccount(accounts[0] ?? null)
        setChainId(Number(chain))
      })
      .catch(() => {})

    const onAccounts = (accounts) => setAccount(accounts[0] ?? null)
    const onChain = (chain) => setChainId(Number(chain))
    ethereum.on?.('accountsChanged', onAccounts)
    ethereum.on?.('chainChanged', onChain)
    return () => {
      active = false
      ethereum.removeListener?.('accountsChanged', onAccounts)
      ethereum.removeListener?.('chainChanged', onChain)
    }
  }, [ethereum])

  // Provider dibuat ulang saat akun atau jaringan berganti supaya tidak memakai data jaringan lama
  const provider = useMemo(
    // cacheTimeout -1: ethers biasanya memakai ulang jawaban selama 250 ms, sehingga data yang dibaca
    // tepat setelah transaksi bisa masih versi lama
    () => (ethereum && chainId ? new BrowserProvider(ethereum, undefined, { cacheTimeout: -1 }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ethereum, chainId, account]
  )

  const getSigner = useCallback(async () => {
    if (!provider || !account) throw new Error('Wallet belum terhubung.')
    return provider.getSigner(account)
  }, [provider, account])

  const connect = useCallback(async () => {
    if (!ethereum) return
    setConnecting(true)
    setError(null)
    try {
      const accounts = await ethereum.request({ method: 'eth_requestAccounts' })
      setAccount(accounts[0] ?? null)
      setChainId(Number(await ethereum.request({ method: 'eth_chainId' })))
    } catch (err) {
      setError(walletErrorMessage(err))
    } finally {
      setConnecting(false)
    }
  }, [ethereum])

  /** Minta MetaMask pindah ke jaringan; jika belum dikenal MetaMask, tambahkan dulu. */
  const switchNetwork = useCallback(
    async (targetChainId = DEFAULT_CHAIN_ID) => {
      if (!ethereum) return
      setError(null)
      const hexId = '0x' + Number(targetChainId).toString(16)
      try {
        await ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hexId }] })
      } catch (err) {
        if (err?.code === 4902) {
          try {
            await ethereum.request({ method: 'wallet_addEthereumChain', params: [toAddChainParams(targetChainId)] })
          } catch (addErr) {
            setError(walletErrorMessage(addErr))
          }
        } else {
          setError(walletErrorMessage(err))
        }
      }
    },
    [ethereum]
  )

  const value = {
    hasWallet,
    account,
    chainId,
    provider,
    getSigner,
    isConnected: Boolean(account),
    isCorrectNetwork: chainId !== null && isSupported(chainId),
    connecting,
    error,
    connect,
    switchNetwork,
  }

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

/** Ambil state wallet di komponen mana pun: const { account, connect } = useWallet() */
// eslint-disable-next-line react-refresh/only-export-components
export function useWallet() {
  const ctx = useContext(WalletContext)
  if (!ctx) throw new Error('useWallet harus dipakai di dalam <WalletProvider>.')
  return ctx
}
