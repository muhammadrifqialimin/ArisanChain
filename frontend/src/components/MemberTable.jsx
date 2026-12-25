// Tabel anggota grup. Kolom setor/commit/reveal hanya tampil selama arisan berjalan.
// Di layar HP, tiap anggota menjadi satu blok: alamat dan status di atas, sisanya di bawah dengan label sendiri.
import AddressLabel from './AddressLabel'
import { GROUP_STATUS, PHASE } from '../hooks/useGroups'
import { formatCoin } from '../lib/format'

const NONE = '–'

// Label kolom di layar HP, diambil dari data-label
const LABELED = 'max-sm:p-0 max-sm:before:block max-sm:before:text-ink-2 max-sm:before:content-[attr(data-label)]'

/* Aturan tampilan mengikuti CLAUDE.md 7.1: siapa yang ditunggu di tiap fase */

function depositText(member, phase) {
  if (member.deposited) return 'Sudah'
  if (member.defaulter) return NONE
  return phase === PHASE.DEPOSIT ? 'Belum' : 'Ditutup jaminan'
}

function commitText(member, phase) {
  if (member.committed) return 'Sudah'
  if (!member.deposited || phase === PHASE.DEPOSIT) return NONE
  return phase === PHASE.COMMIT ? 'Belum' : 'Tidak commit'
}

function revealText(member, phase) {
  if (member.revealed) return 'Sudah'
  return member.committed && phase === PHASE.REVEAL ? 'Belum' : NONE
}

function statusText(member, winners) {
  const round = winners.find((w) => w.address === member.address)?.round
  const won = round ? `Menang ronde ${round}` : null
  if (member.defaulter) return won ? `${won}, defaulter` : 'Defaulter'
  return won ?? 'Ikut undian'
}

export default function MemberTable({ group, account }) {
  const isActive = group.status === GROUP_STATUS.ACTIVE
  const isOpen = group.status === GROUP_STATUS.OPEN
  const progress = (label, text) => (
    <td data-label={label} className={`p-3 ${LABELED} ${text === 'Sudah' ? '' : 'text-ink-2'}`}>
      {text}
    </td>
  )

  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm max-sm:block">
        <thead className="text-ink-2 max-sm:sr-only">
          <tr className="border-b border-line">
            <th className="p-3 font-normal">Alamat</th>
            {isActive && (
              <>
                <th className="p-3 font-normal">Setor</th>
                <th className="p-3 font-normal">Commit</th>
                <th className="p-3 font-normal">Reveal</th>
              </>
            )}
            <th className="p-3 text-right font-normal">Jaminan</th>
            {!isOpen && <th className="p-3 font-normal">Status</th>}
          </tr>
        </thead>
        <tbody className="max-sm:block">
          {group.memberStatus.map((member) => (
            <tr
              key={member.address}
              className="border-b border-line last:border-0 max-sm:grid max-sm:grid-cols-4 max-sm:gap-x-2 max-sm:gap-y-3 max-sm:px-3 max-sm:py-4"
            >
              <td className="p-3 whitespace-nowrap max-sm:-order-2 max-sm:col-span-2 max-sm:p-0">
                <AddressLabel address={member.address} />
                {member.address.toLowerCase() === account.toLowerCase() && (
                  <span className="ml-2 text-ink-2">kamu</span>
                )}
              </td>
              {isActive && (
                <>
                  {progress('Setor', depositText(member, group.phase))}
                  {progress('Commit', commitText(member, group.phase))}
                  {progress('Reveal', revealText(member, group.phase))}
                </>
              )}
              <td
                data-label="Jaminan"
                className={`p-3 text-right whitespace-nowrap tabular-nums ${LABELED} ${isActive ? '' : 'max-sm:col-span-2'}`}
              >
                {formatCoin(member.collateral)}
              </td>
              {!isOpen && (
                <td className={`p-3 text-ink-2 max-sm:col-span-2 max-sm:p-0 ${isActive ? 'max-sm:-order-1 max-sm:text-right' : ''}`}>
                  {statusText(member, group.winners)}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
