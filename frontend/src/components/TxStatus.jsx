// Status satu transaksi: menunggu MetaMask -> diproses -> berhasil atau gagal.
// tx berasal dari useTransaction(); null = belum ada transaksi.
import AddressLabel from './AddressLabel'
import ExplorerLink from './ExplorerLink'

const PENDING = {
  signing: 'Buka MetaMask untuk menyetujui transaksi.',
  mining: 'Transaksi terkirim, menunggu masuk blok.',
}

export default function TxStatus({ tx, className = '' }) {
  return (
    // Wadahnya selalu ada supaya pembaca layar membacakan setiap perubahan status
    <div role="status">
      {tx && (
        <div className={`text-sm ${className}`}>
          <p className={{ success: 'font-medium', failed: 'text-negative' }[tx.status] ?? 'text-ink-2'}>
            {PENDING[tx.status] ?? tx.text}
          </p>
          {tx.hash && (
            <p className="mt-1 text-ink-2">
              Transaksi <AddressLabel address={tx.hash} name="hash transaksi" />{' '}
              <ExplorerLink type="tx" value={tx.hash} />
            </p>
          )}
        </div>
      )}
    </div>
  )
}
