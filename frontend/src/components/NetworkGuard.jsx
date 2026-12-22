// Penjaga halaman yang butuh wallet (semua halaman kecuali Beranda, CLAUDE.md 8.1).
// Isi halaman baru ditampilkan jika MetaMask terpasang, terhubung, dan berada di jaringan yang didukung.
import Button from './ui/Button'
import { useWallet } from '../context/WalletContext'
import { DEFAULT_CHAIN_ID, getNetwork } from '../config/networks'

function Notice({ title, children, action }) {
  return (
    <main className="mx-auto max-w-5xl px-6 py-16">
      <section className="max-w-xl rounded-lg border border-line bg-surface p-6" role="status">
        <h1 className="text-xl">{title}</h1>
        <p className="mt-2 text-ink-2">{children}</p>
        {action && <div className="mt-5">{action}</div>}
      </section>
    </main>
  )
}

export default function NetworkGuard({ children }) {
  const { hasWallet, isConnected, isCorrectNetwork, chainId, connecting, connect, switchNetwork, error } = useWallet()
  const target = getNetwork(DEFAULT_CHAIN_ID)

  if (!hasWallet) {
    return (
      <Notice
        title="MetaMask belum terpasang"
        action={
          <Button as="a" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
            Pasang MetaMask
          </Button>
        }
      >
        Halaman ini membaca data arisan langsung dari blockchain lewat MetaMask. Pasang ekstensinya, lalu muat ulang halaman.
      </Notice>
    )
  }

  if (!isConnected) {
    return (
      <Notice
        title="Hubungkan wallet untuk melanjutkan"
        action={
          <>
            <Button onClick={connect} loading={connecting}>
              {connecting ? 'Menunggu MetaMask' : 'Hubungkan wallet'}
            </Button>
            {error && <p className="mt-3 text-sm text-negative">{error}</p>}
          </>
        }
      >
        Website tidak pernah meminta private key. Setiap transaksi kamu setujui sendiri di MetaMask.
      </Notice>
    )
  }

  if (!isCorrectNetwork) {
    const current = getNetwork(chainId)?.name ?? `chain ID ${chainId}`
    return (
      <Notice
        title="Jaringan salah"
        action={
          <>
            <Button onClick={() => switchNetwork(DEFAULT_CHAIN_ID)}>Ganti ke {target?.name ?? `chain ${DEFAULT_CHAIN_ID}`}</Button>
            {error && <p className="mt-3 text-sm text-negative">{error}</p>}
          </>
        }
      >
        MetaMask sedang memakai {current}. ArisanChain berjalan di {target?.name ?? `chain ${DEFAULT_CHAIN_ID}`}.
      </Notice>
    )
  }

  return children
}
