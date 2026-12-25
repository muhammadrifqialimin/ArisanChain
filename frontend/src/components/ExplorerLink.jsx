// Link ke block explorer. Tidak tampil jika jaringan tidak punya explorer web (Hardhat lokal, dan CointMU
// selama VITE_COINTMU_EXPLORER_URL kosong). type: 'tx' atau 'address'.
import { explorerLink } from '../config/networks'
import { useWallet } from '../context/WalletContext'

export default function ExplorerLink({ type, value }) {
  const { chainId } = useWallet()
  const url = explorerLink(chainId, type, value)
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      Explorer
    </a>
  )
}
