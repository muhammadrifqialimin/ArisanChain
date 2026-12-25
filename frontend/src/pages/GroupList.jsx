// Halaman Daftar Grup (#/groups): semua grup dari contract + gabung grup dengan jaminan dalam satu transaksi.
import { useState } from 'react'
import { Link } from 'react-router'
import PhaseBadge from '../components/PhaseBadge'
import TxStatus from '../components/TxStatus'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import { useWallet } from '../context/WalletContext'
import { MAX_ACTION_GAS, useArisanContract, useTransaction } from '../hooks/useArisanContract'
import { useBalance } from '../hooks/useBalance'
import { GROUP_STATUS, useGroups } from '../hooks/useGroups'
import { readErrorMessage } from '../lib/errors'
import { formatCoin, formatMinutes } from '../lib/format'

const FILTERS = [
  { label: 'Semua', status: null, empty: '' },
  { label: 'Terbuka', status: GROUP_STATUS.OPEN, empty: 'Tidak ada grup yang masih terbuka.' },
  { label: 'Aktif', status: GROUP_STATUS.ACTIVE, empty: 'Tidak ada grup yang sedang berjalan.' },
  { label: 'Selesai', status: GROUP_STATUS.FINISHED, empty: 'Belum ada grup yang selesai.' },
]

function Stat({ label, children }) {
  return (
    <div>
      <dt className="text-sm text-ink-2">{label}</dt>
      <dd className="mt-1 tabular-nums">{children}</dd>
    </div>
  )
}

/** tx dan pendingLabel hanya diisi untuk grup yang sedang atau terakhir digabungi. */
function GroupCard({ group, isMember, canAfford, tx, pendingLabel, joinDisabled, onJoin }) {
  const canJoin = group.status === GROUP_STATUS.OPEN && !isMember

  return (
    <Card as="li">
      <div className="grid items-center gap-x-6 gap-y-5 md:grid-cols-[1.3fr_2fr_13rem]">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg">
              <Link to={`/groups/${group.id}`} className="underline-offset-4 hover:underline">
                Grup #{group.id}
              </Link>
            </h2>
            <PhaseBadge group={group} />
          </div>
          <p className="mt-1 text-sm text-ink-2">
            {isMember ? 'Kamu anggota' : `Satu ronde paling lama ${formatMinutes(Math.ceil(group.roundSeconds / 60))}`}
          </p>
        </div>

        <dl className="grid grid-cols-3 gap-4">
          <Stat label="Iuran">{formatCoin(group.contribution)}</Stat>
          <Stat label="Jaminan">{formatCoin(group.collateral)}</Stat>
          <Stat label="Anggota">
            {group.members.length} dari {group.maxMembers}
          </Stat>
        </dl>

        {canJoin ? (
          <Button className="w-full" onClick={onJoin} loading={Boolean(pendingLabel)} disabled={joinDisabled || !canAfford}>
            {pendingLabel ?? `Gabung · ${formatCoin(group.collateral)}`}
          </Button>
        ) : (
          <Button as={Link} to={`/groups/${group.id}`} variant="secondary" className="w-full">
            Buka
          </Button>
        )}
      </div>

      {canJoin && !canAfford && !pendingLabel && (
        <p className="mt-3 text-sm text-ink-2 md:text-right">Saldo tidak cukup untuk jaminan dan biaya gas</p>
      )}
      <TxStatus tx={tx} className="mt-3 md:text-right" />
    </Card>
  )
}

export default function GroupList() {
  const { account } = useWallet()
  const { send } = useArisanContract()
  const { groups, error, reload } = useGroups()
  const { balance, gasPrice } = useBalance()
  const [filter, setFilter] = useState(FILTERS[0])
  const { tx, run, busy, pendingLabel } = useTransaction()
  const [joined, setJoined] = useState(null) // { groupId, account } pemilik tx

  // Selama saldo belum terbaca, jangan menghalangi: MetaMask dan contract tetap memeriksa
  const canAfford = (group) =>
    balance === null || gasPrice === null || balance >= group.collateral + MAX_ACTION_GAS * gasPrice

  function join(group) {
    if (busy) return
    setJoined({ groupId: group.id, account })
    run(() => send('joinGroup', [group.id], group.collateral), {
      success: `Kamu sudah bergabung. Jaminan ${formatCoin(group.collateral)} disimpan contract.`,
      failure: 'Gagal bergabung ke grup. Coba lagi.',
      after: reload,
    })
  }

  const isOwnTx = (group) => joined?.groupId === group.id && joined.account === account
  const visible = groups?.filter((g) => filter.status === null || g.status === filter.status)

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-3xl">Daftar grup</h1>
          <p className="mt-2 text-ink-2">Gabung grup yang masih terbuka atau pantau grup yang sedang berjalan.</p>
        </div>
        <div role="group" aria-label="Saring grup" className="flex gap-1">
          {FILTERS.map((f) => (
            <Button
              key={f.label}
              size="sm"
              variant={f === filter ? 'secondary' : 'ghost'}
              aria-pressed={f === filter}
              onClick={() => setFilter(f)}
            >
              {f.label}
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-8">
        {error && (
          <Card role="alert">
            <p>{readErrorMessage(error)}</p>
            <Button variant="secondary" className="mt-4" onClick={reload}>
              Coba lagi
            </Button>
          </Card>
        )}

        {!error && !groups && (
          <p role="status" className="text-ink-2">
            Memuat daftar grup
          </p>
        )}

        {groups?.length === 0 && (
          <Card>
            <h2 className="text-lg">Belum ada grup</h2>
            <p className="mt-1 text-ink-2">Buat grup pertama, lalu ajak anggota lain bergabung.</p>
            <Button as={Link} to="/groups/new" className="mt-4">
              Buat grup
            </Button>
          </Card>
        )}

        {groups?.length > 0 && visible.length === 0 && <p className="text-ink-2">{filter.empty}</p>}

        {visible?.length > 0 && (
          <ul className="space-y-4">
            {visible.map((group) => (
              <GroupCard
                key={group.id}
                group={group}
                isMember={group.members.some((m) => m.toLowerCase() === account.toLowerCase())}
                canAfford={canAfford(group)}
                tx={isOwnTx(group) ? tx : null}
                pendingLabel={isOwnTx(group) ? pendingLabel : undefined}
                joinDisabled={busy}
                onJoin={() => join(group)}
              />
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
