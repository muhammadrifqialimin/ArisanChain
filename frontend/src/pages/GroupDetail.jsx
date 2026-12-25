// Halaman Detail Grup (#/groups/:id): fase dan hitung mundur, aksi anggota (setor, commit, reveal, majukan fase,
// tarik jaminan), tabel anggota, pot, dan timeline pemenang.
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import AddressLabel from '../components/AddressLabel'
import Countdown from '../components/Countdown'
import MemberTable from '../components/MemberTable'
import PhaseBadge from '../components/PhaseBadge'
import RoundTimeline from '../components/RoundTimeline'
import TxStatus from '../components/TxStatus'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import Input from '../components/ui/Input'
import { useWallet } from '../context/WalletContext'
import { MAX_ACTION_GAS, useArisanContract, useTransaction } from '../hooks/useArisanContract'
import { useBalance } from '../hooks/useBalance'
import { GROUP_STATUS, PHASE, PHASE_NAMES, useGroup } from '../hooks/useGroups'
import { commitHash, createSecret, downloadBackup, loadSecret, parseSecret, saveSecret } from '../lib/commitReveal'
import { readErrorMessage } from '../lib/errors'
import { formatCoin } from '../lib/format'

// Sama dengan PENALTY_BPS di ArisanChain.sol (10%)
const PENALTY_BPS = 1000n

/** Siapa yang ditunggu di fase ini dan berapa yang sudah selesai (CLAUDE.md 7.1). Defaulter tidak dihitung. */
function phaseProgress({ phase, memberStatus }) {
  const active = memberStatus.filter((m) => !m.defaulter)
  const [waited, isDone, verb] = {
    [PHASE.DEPOSIT]: [active, (m) => m.deposited, 'setor'],
    [PHASE.COMMIT]: [active.filter((m) => m.deposited), (m) => m.committed, 'commit'],
    [PHASE.REVEAL]: [active.filter((m) => m.committed), (m) => m.revealed, 'reveal'],
  }[phase]
  if (waited.length === 0) return `Tidak ada anggota yang perlu ${verb} di ronde ini.`
  return `${waited.filter(isDone).length} dari ${waited.length} anggota sudah ${verb}.`
}

function PhaseStepper({ phase }) {
  return (
    <ol className="mt-5 grid grid-cols-3 gap-1 text-sm">
      {PHASE_NAMES.map((name, i) => (
        <li key={name} aria-current={i === phase ? 'step' : undefined}>
          <div className={`h-1 rounded-sm ${i < phase ? 'bg-ink-2' : i === phase ? 'bg-accent' : 'bg-line-strong'}`} />
          <span className={`mt-2 block ${i === phase ? 'font-medium' : 'text-ink-2'}`}>{name}</span>
        </li>
      ))}
    </ol>
  )
}

/* ---------- Aksi ---------- */

/** Yang terjadi pada anggota mangkir saat fase dimajukan (CLAUDE.md bagian 6). */
function advanceText({ phase, contribution }) {
  const fine = formatCoin((contribution * PENALTY_BPS) / 10000n)
  return {
    [PHASE.DEPOSIT]: 'Iuran anggota yang belum setor diambil dari jaminannya.',
    [PHASE.COMMIT]: `Anggota yang sudah setor tetapi belum commit didenda ${fine} dari jaminannya.`,
    [PHASE.REVEAL]: `Anggota yang belum reveal didenda ${fine} dari jaminannya, lalu pemenang langsung diundi.`,
  }[phase]
}

/**
 * Aksi yang tersedia untuk akun ini, atau null jika tidak ada (bukan anggota, defaulter, iuran ditutup jaminan).
 * Tanpa `button`, isinya hanya keterangan bahwa giliran akun ini sudah selesai.
 */
function getAction(group, me, expired) {
  if (group.status === GROUP_STATUS.FINISHED) {
    if (!me) return null
    if (me.collateral === 0n) return { title: 'Tidak ada sisa jaminan', text: 'Jaminanmu sudah ditarik atau sudah habis terpakai.' }
    return {
      title: 'Tarik sisa jaminanmu',
      text: 'Koin dikirim langsung dari contract ke wallet kamu.',
      button: { id: 'withdraw', label: `Tarik · ${formatCoin(me.collateral)}` },
    }
  }
  if (group.status !== GROUP_STATUS.ACTIVE) return null

  if (expired) {
    return {
      title: `Tenggat fase ${PHASE_NAMES[group.phase].toLowerCase()} sudah lewat`,
      text: `Siapa saja bisa memajukan fase. ${advanceText(group)}`,
      button: { id: 'advance', label: 'Majukan fase' },
    }
  }
  if (!me || me.defaulter) return null

  if (group.phase === PHASE.DEPOSIT) {
    if (me.deposited) return { title: 'Kamu sudah setor', text: 'Fase commit dimulai setelah semua anggota setor.' }
    return {
      title: `Setor iuran ronde ${group.currentRound}`,
      text: 'Setor sebelum tenggat. Jika tidak, iuran diambil dari jaminanmu.',
      button: { id: 'deposit', label: `Setor · ${formatCoin(group.contribution)}` },
    }
  }
  if (group.phase === PHASE.COMMIT) {
    if (!me.deposited) return null
    if (me.committed) {
      return {
        title: 'Kamu sudah commit',
        text: 'Unduh cadangan secret untuk berjaga-jaga. Tanpa secret, kamu tidak bisa reveal dan kena denda.',
        backup: true,
      }
    }
    return {
      title: 'Kirim hash angka rahasiamu',
      text: 'Website membuat angka rahasia acak (secret) dan menyimpannya di browser ini. Yang dikirim ke blockchain hanya hash-nya.',
      button: { id: 'commit', label: 'Commit' },
    }
  }
  if (!me.committed) return null
  if (me.revealed) return { title: 'Kamu sudah reveal', text: 'Pemenang diundi setelah semua anggota reveal.' }
  return {
    title: 'Buka angka rahasiamu',
    text: 'Contract mencocokkan secret dengan hash yang kamu commit. Setelah semua anggota reveal, pemenang langsung diundi.',
    button: { id: 'reveal', label: 'Reveal' },
    backup: true,
  }
}

function ActionPanel({ group, now, reload }) {
  const { account, chainId } = useWallet()
  const { send } = useArisanContract()
  const { balance, gasPrice } = useBalance()
  const { tx, run, fail, busy, pendingLabel } = useTransaction()
  const [pasted, setPasted] = useState('')
  const [pasteError, setPasteError] = useState(null)
  const [wrongSecret, setWrongSecret] = useState(null) // secret yang ditolak contract

  const me = group.memberStatus.find((m) => m.address.toLowerCase() === account.toLowerCase())
  const action = getAction(group, me, now > group.phaseDeadline)
  if (!action && !tx) return null

  const slot = { chainId, groupId: group.id, round: group.currentRound, account }
  const stored = loadSecret(slot)
  const storedIsWrong = stored !== null && stored === wrongSecret
  const needsPaste = action?.button?.id === 'reveal' && (!stored || storedIsWrong)

  const value = action?.button?.id === 'deposit' ? group.contribution : 0n
  // Selama saldo belum terbaca, jangan menghalangi: MetaMask dan contract tetap memeriksa
  const canAfford = balance === null || gasPrice === null || balance >= value + MAX_ACTION_GAS * gasPrice

  const act = (method, args, success) =>
    run(() => send(method, args, value), { success, failure: 'Transaksi gagal. Coba lagi.', after: reload })

  async function commit() {
    // Dibaca sekarang, bukan saat halaman digambar: bisa jadi sudah commit dari tab lain
    const previous = loadSecret(slot)
    const secret = createSecret()
    // Simpan dulu, baru kirim: jika urutannya dibalik dan browser tertutup, secret hilang dan tidak bisa reveal
    try {
      saveSecret(slot, secret)
    } catch {
      fail('Browser menolak menyimpan secret, jadi commit tidak dikirim. Izinkan penyimpanan situs, lalu coba lagi.')
      return
    }
    const { outcome } = await act('commit', [group.id, commitHash(secret, slot)], 'Hash sudah dikirim.')
    // Commit ini pasti gagal: kembalikan secret sebelumnya, karena bisa jadi itu milik commit yang sudah tercatat
    if (outcome === 'failed' && previous) saveSecret(slot, previous)
  }

  async function reveal() {
    const secret = needsPaste ? parseSecret(pasted) : stored
    if (!secret) {
      setPasteError('Secret diawali 0x dan diikuti 64 huruf atau angka. Salin dari baris Secret di file cadangan.')
      return
    }
    const { outcome, errorName } = await act('reveal', [group.id, secret], 'Secret sudah dibuka.')
    if (outcome === 'ok') setPasted('')
    if (errorName === 'InvalidReveal') setWrongSecret(secret)
  }

  const handlers = {
    deposit: () => act('deposit', [group.id], `Iuran ${formatCoin(group.contribution)} sudah disetor.`),
    commit,
    reveal,
    advance: () => act('advancePhase', [group.id], 'Fase sudah dimajukan.'),
    withdraw: () => act('withdrawCollateral', [group.id], `${formatCoin(me.collateral)} sudah dikirim ke wallet kamu.`),
  }

  return (
    <div className="mt-6 border-t border-line pt-5">
      {action && (
        <>
          <h3>{action.title}</h3>
          <p className="mt-1 max-w-xl text-ink-2">{action.text}</p>
          {needsPaste && (
            <Input
              className="mt-4"
              label="Secret dari file cadangan"
              placeholder="0x"
              hint={
                storedIsWrong
                  ? 'Secret sebelumnya tidak cocok. Tempel secret yang benar untuk ronde ini'
                  : 'Secret tidak ditemukan di browser ini. Tempel nilai Secret dari file cadangan'
              }
              error={pasteError}
              value={pasted}
              disabled={busy}
              onChange={(e) => {
                setPasted(e.target.value)
                setPasteError(null)
              }}
            />
          )}
          <div className="mt-4 flex flex-wrap gap-3 empty:hidden">
            {action.button && (
              <Button onClick={handlers[action.button.id]} loading={busy} disabled={!canAfford}>
                {pendingLabel ?? action.button.label}
              </Button>
            )}
            {action.backup && stored && !storedIsWrong && (
              <Button variant="secondary" onClick={() => downloadBackup(slot, stored)}>
                Unduh cadangan secret
              </Button>
            )}
          </div>
          {action.button && !canAfford && !busy && (
            <p className="mt-3 text-sm text-ink-2">
              Saldo tidak cukup untuk {value > 0n ? 'iuran dan biaya gas' : 'biaya gas'}
            </p>
          )}
        </>
      )}
      <TxStatus tx={tx} className={action ? 'mt-3' : ''} />
    </div>
  )
}

/* ---------- Kartu ---------- */

/** Kartu utama: kondisi grup saat ini dan aksi untuk akun yang terhubung. */
function StatusCard({ group, reload }) {
  const { account } = useWallet()
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000)
    return () => clearInterval(timer)
  }, [])
  // Satu posisi yang sama di fase apa pun, supaya pesan hasil transaksi tidak hilang saat fase berpindah
  return (
    <Card as="section">
      <StatusSummary group={group} now={now} />
      {/* key: ganti akun = panel baru, supaya hasil transaksi akun lain tidak ikut tampil */}
      <ActionPanel key={account} group={group} now={now} reload={reload} />
    </Card>
  )
}

function StatusSummary({ group, now }) {
  if (group.status === GROUP_STATUS.OPEN) {
    return (
      <>
        <h2 className="text-lg">Menunggu anggota lain</h2>
        <p className="mt-1 text-ink-2">
          {group.members.length} dari {group.maxMembers} anggota sudah bergabung. Ronde 1 dimulai otomatis saat grup penuh.
        </p>
      </>
    )
  }
  if (group.status === GROUP_STATUS.FINISHED) {
    return (
      <>
        <h2 className="text-lg">Arisan selesai</h2>
        <p className="mt-1 text-ink-2">Sisa jaminan tiap anggota bisa ditarik oleh pemiliknya kapan saja.</p>
      </>
    )
  }
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-lg">Fase {PHASE_NAMES[group.phase].toLowerCase()}</h2>
        <Countdown deadline={group.phaseDeadline} now={now} />
      </div>
      <PhaseStepper phase={group.phase} />
      <p className="mt-4 text-ink-2">{phaseProgress(group)}</p>
    </>
  )
}

function PotCard({ group }) {
  if (group.status === GROUP_STATUS.FINISHED) return null
  const isOpen = group.status === GROUP_STATUS.OPEN
  return (
    <Card as="section">
      <h2 className="text-sm text-ink-2">{isOpen ? 'Pot tiap ronde nanti' : `Pot ronde ${group.currentRound}`}</h2>
      <p className="mt-1 font-display text-3xl tabular-nums">
        {formatCoin(isOpen ? group.contribution * BigInt(group.maxMembers) : group.pot)}
      </p>
    </Card>
  )
}

export default function GroupDetail() {
  const { id } = useParams()
  const { account } = useWallet()
  const { group, error, reload } = useGroup(id)

  if (error && !group) {
    return (
      <main className="mx-auto max-w-5xl px-6 py-10">
        <Card role="alert" className="max-w-xl">
          <p>{readErrorMessage(error)}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Button as={Link} to="/groups">
              Lihat daftar grup
            </Button>
            <Button variant="secondary" onClick={reload}>
              Coba lagi
            </Button>
          </div>
        </Card>
      </main>
    )
  }

  if (!group) {
    return (
      <main className="mx-auto max-w-5xl px-6 py-10">
        <p role="status" className="text-ink-2">
          Memuat grup
        </p>
      </main>
    )
  }

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-3xl">Grup #{group.id}</h1>
        <PhaseBadge group={group} />
      </div>
      <p className="mt-2 text-ink-2">
        Iuran {formatCoin(group.contribution)} · jaminan {formatCoin(group.collateral)} · {group.maxMembers} anggota ·
        dibuat oleh <AddressLabel address={group.creator} />
      </p>

      {error && (
        <p role="alert" className="mt-4 text-sm text-negative">
          {readErrorMessage(error)}
        </p>
      )}

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-6">
          <StatusCard key={group.id} group={group} reload={reload} />
          <Card as="section">
            <h2 className="text-lg">Anggota</h2>
            {group.members.length === 0 ? (
              <p className="mt-1 text-ink-2">Belum ada yang bergabung.</p>
            ) : (
              <div className="-mx-3 mt-3">
                <MemberTable group={group} account={account} />
              </div>
            )}
          </Card>
        </div>
        <aside className="space-y-6">
          <PotCard group={group} />
          <Card as="section">
            <h2 className="mb-4 text-lg">Kocokan</h2>
            <RoundTimeline group={group} />
          </Card>
        </aside>
      </div>
    </main>
  )
}
