// Tombol hubungkan wallet di navbar. Setelah terhubung, menampilkan alamat singkat.
import Button from './ui/Button'
import { useWallet } from '../context/WalletContext'
import { shortAddress } from '../lib/format'
import { getNetwork } from '../config/networks'

export default function ConnectButton() {
  const { hasWallet, account, chainId, isCorrectNetwork, connecting, connect } = useWallet()

  if (!hasWallet) {
    return (
      <Button as="a" href="https://metamask.io/download/" target="_blank" rel="noreferrer" variant="secondary" size="sm">
        Pasang MetaMask
      </Button>
    )
  }

  if (!account) {
    return (
      <Button size="sm" onClick={connect} loading={connecting}>
        {connecting ? 'Menunggu MetaMask' : 'Hubungkan wallet'}
      </Button>
    )
  }

  const network = getNetwork(chainId)
  return (
    <div className="inline-flex h-8 items-center gap-2 rounded-md border border-line-strong bg-page px-3 text-sm">
      <span
        aria-hidden="true"
        className={`size-2 rounded-full ${isCorrectNetwork ? 'bg-positive' : 'bg-negative'}`}
      />
      <span className="sr-only">{isCorrectNetwork ? 'Terhubung ke' : 'Jaringan salah:'}</span>
      <span className="text-ink-2 max-sm:hidden">{network?.name ?? `Chain ${chainId}`}</span>
      <span className="font-mono text-xs text-ink" title={account}>
        {shortAddress(account)}
      </span>
    </div>
  )
}
