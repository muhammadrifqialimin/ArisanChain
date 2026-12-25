// Halaman Riwayat (#/history): semua event contract, bisa disaring per grup.
import { useState } from 'react'
import { Link } from 'react-router'
import AddressLabel from '../components/AddressLabel'
import ExplorerLink from '../components/ExplorerLink'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import Select from '../components/ui/Select'
import { useEventTime, useGroupEvents } from '../hooks/useGroupEvents'
import { PHASE_NAMES } from '../hooks/useGroups'
import { readErrorMessage } from '../lib/errors'
import { formatCoin, formatTime } from '../lib/format'

const PAGE_SIZE = 50

// Nilai reason pada MemberPenalized (CLAUDE.md 7.4)
const PENALTY_TEXT = {
  'tidak setor': 'Iuran ditutup jaminan',
  'tidak commit': 'Denda tidak commit',
  'tidak reveal': 'Denda tidak reveal',
  defaulter: 'Jaminan tidak cukup, menjadi defaulter',
}

/** Isi baris untuk tiap jenis event: keterangan, alamat, dan jumlah koin (dua terakhir boleh kosong). */
const DESCRIBE = {
  GroupCreated: ({ args }) => ({ text: 'Grup dibuat', address: args.creator }),
  MemberJoined: ({ args, collateral }) => ({ text: 'Gabung dengan jaminan', address: args.member, amount: collateral }),
  GroupActivated: () => ({ text: 'Grup aktif' }),
  Deposited: ({ args }) => ({ text: `Setor iuran ronde ${args.round}`, address: args.member, amount: args.amount }),
  Committed: ({ args }) => ({ text: `Commit ronde ${args.round}`, address: args.member }),
  Revealed: ({ args }) => ({ text: `Reveal ronde ${args.round}`, address: args.member }),
  PhaseAdvanced: ({ args }) => ({
    text: `Fase ${PHASE_NAMES[Number(args.phase)].toLowerCase()} ronde ${args.round} dimulai`,
  }),
  MemberPenalized: ({ args }) => ({
    text: `${PENALTY_TEXT[args.reason]}, ronde ${args.round}`,
    address: args.member,
    amount: args.amount,
  }),
  WinnerDrawn: ({ args }) => ({ text: `Pemenang ronde ${args.round}`, address: args.winner, amount: args.amount }),
  GroupFinished: () => ({ text: 'Arisan selesai' }),
  CollateralWithdrawn: ({ args }) => ({ text: 'Tarik sisa jaminan', address: args.member, amount: args.amount }),
}

// Di layar HP, tiap kejadian menjadi satu blok dua kolom, sehingga tidak perlu digeser ke samping
function EventRow({ event }) {
  const time = useEventTime(event.log)
  const { text, address, amount } = DESCRIBE[event.name](event)
  return (
    <tr className="border-b border-line last:border-0 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:gap-x-4 max-sm:gap-y-1 max-sm:px-3 max-sm:py-3">
      <td className="p-3 whitespace-nowrap text-ink-2 tabular-nums max-sm:order-3 max-sm:p-0">{formatTime(time)}</td>
      <td className="p-3 whitespace-nowrap max-sm:order-4 max-sm:p-0 max-sm:text-right">
        <span className="sm:hidden">Grup </span>
        <Link to={`/groups/${event.groupId}`} className="underline-offset-4 hover:underline">
          #{event.groupId}
        </Link>
      </td>
      <td className={`p-3 max-sm:order-1 max-sm:p-0 sm:whitespace-nowrap ${event.name === 'WinnerDrawn' ? 'font-medium' : ''}`}>{text}</td>
      <td className={`p-3 max-sm:order-5 max-sm:p-0 ${address ? '' : 'max-sm:invisible'}`}>
        {address ? <AddressLabel address={address} /> : '–'}
      </td>
      <td className={`p-3 text-right whitespace-nowrap tabular-nums max-sm:order-2 max-sm:p-0 ${amount === undefined ? 'max-sm:invisible' : ''}`}>
        {formatCoin(amount)}
      </td>
      <td className="p-3 max-sm:order-6 max-sm:p-0">
        <span className="flex items-baseline gap-3">
          <AddressLabel address={event.txHash} name="hash transaksi" />
          <ExplorerLink type="tx" value={event.txHash} />
        </span>
      </td>
    </tr>
  )
}

export default function History() {
  const { events, groupCount, error, reload } = useGroupEvents()
  const [groupId, setGroupId] = useState(null) // null = semua grup
  const [limit, setLimit] = useState(PAGE_SIZE)

  // Pilihan lama diabaikan jika grupnya tidak ada, misalnya setelah berganti jaringan
  const selected = groupId !== null && groupId <= groupCount ? groupId : null
  const filtered = events?.filter((e) => selected === null || e.groupId === selected)

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-3xl">Riwayat</h1>
          <p className="mt-2 text-ink-2">Semua kejadian dibaca langsung dari event blockchain.</p>
        </div>
        {groupCount > 0 && (
          <Select
            label="Grup"
            className="w-44"
            value={selected ?? ''}
            onChange={(e) => {
              setGroupId(e.target.value ? Number(e.target.value) : null)
              setLimit(PAGE_SIZE)
            }}
          >
            <option value="">Semua grup</option>
            {Array.from({ length: groupCount }, (_, i) => groupCount - i).map((id) => (
              <option key={id} value={id}>
                Grup #{id}
              </option>
            ))}
          </Select>
        )}
      </div>

      <div className="mt-8">
        {error && (
          <Card role="alert" className="mb-4">
            <p>{readErrorMessage(error)}</p>
            <Button variant="secondary" className="mt-4" onClick={reload}>
              Coba lagi
            </Button>
          </Card>
        )}

        {!error && !events && (
          <p role="status" className="text-ink-2">
            Memuat riwayat
          </p>
        )}

        {events?.length === 0 && (
          <Card>
            <h2 className="text-lg">Belum ada riwayat</h2>
            <p className="mt-1 text-ink-2">Riwayat terisi sejak grup pertama dibuat.</p>
            <Button as={Link} to="/groups/new" className="mt-4">
              Buat grup
            </Button>
          </Card>
        )}

        {filtered?.length > 0 && (
          <>
            <Card>
              <div className="-m-3 overflow-x-auto">
                <table className="w-full text-left text-sm max-sm:block">
                  <thead className="text-ink-2 max-sm:sr-only">
                    <tr className="border-b border-line">
                      <th className="p-3 font-normal">Waktu</th>
                      <th className="p-3 font-normal">Grup</th>
                      <th className="p-3 font-normal">Kejadian</th>
                      <th className="p-3 font-normal">Alamat</th>
                      <th className="p-3 text-right font-normal">Jumlah</th>
                      <th className="p-3 font-normal">Transaksi</th>
                    </tr>
                  </thead>
                  <tbody className="max-sm:block">
                    {filtered.slice(0, limit).map((event) => (
                      <EventRow key={event.id} event={event} />
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
            <div className="mt-4 flex flex-wrap items-center gap-4">
              <p className="text-sm text-ink-2">
                Menampilkan {Math.min(limit, filtered.length)} dari {filtered.length} kejadian
              </p>
              {filtered.length > limit && (
                <Button variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE_SIZE)}>
                  Tampilkan lebih banyak
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </main>
  )
}
