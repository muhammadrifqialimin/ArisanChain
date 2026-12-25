// Daftar ronde dari awal sampai akhir beserta pemenang dan jumlah yang dicairkan.
import AddressLabel from './AddressLabel'
import { GROUP_STATUS } from '../hooks/useGroups'
import { formatCoin } from '../lib/format'

/** Keterangan untuk ronde yang belum punya pemenang. */
function pendingText(group, round) {
  const isFinished = group.status === GROUP_STATUS.FINISHED
  if (round > group.currentRound) return isFinished ? 'Tidak diadakan' : 'Belum dikocok'
  if (isFinished) return 'Tidak ada pemenang, peserta undian habis'
  const eligible = group.memberStatus.filter((m) => !m.won && !m.defaulter).length
  return `Sedang berjalan, ${eligible} peserta undian`
}

export default function RoundTimeline({ group }) {
  const rounds = Array.from({ length: group.maxMembers }, (_, i) => i + 1)
  return (
    <ol className="divide-y divide-line">
      {rounds.map((round) => {
        const winner = group.winners.find((w) => w.round === round)
        return (
          <li key={round} className="py-3 first:pt-0 last:pb-0">
            <p className="text-sm text-ink-2">Ronde {round}</p>
            {winner ? (
              <p className="mt-1 flex items-baseline justify-between gap-4">
                <AddressLabel address={winner.address} />
                <span className="font-medium tabular-nums">{formatCoin(winner.amount)}</span>
              </p>
            ) : (
              <p className="mt-1 text-sm">{pendingText(group, round)}</p>
            )}
          </li>
        )
      })}
    </ol>
  )
}
