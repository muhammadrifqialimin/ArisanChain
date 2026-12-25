// Halaman Buat Grup (#/groups/new): form aturan grup + ringkasan, lalu kirim createGroup ke contract.
import { useState } from 'react'
import { Link } from 'react-router'
import { parseEther } from 'ethers'
import TxStatus from '../components/TxStatus'
import Button from '../components/ui/Button'
import Card from '../components/ui/Card'
import Input from '../components/ui/Input'
import { useArisanContract, useTransaction } from '../hooks/useArisanContract'
import { formatCoin, formatMinutes } from '../lib/format'

// Sama dengan PENALTY_BPS di ArisanChain.sol (10%)
const PENALTY_BPS = 1000n

// Durasi disimpan contract sebagai uint32 dalam detik
const MAX_MINUTES = Math.floor((2 ** 32 - 1) / 60)

const INITIAL_FORM = {
  contribution: '',
  collateral: '',
  maxMembers: '3',
  depositMinutes: '2',
  commitMinutes: '2',
  revealMinutes: '2',
}

/* ---------- Validasi: syaratnya sama dengan createGroup di contract ---------- */

/** "1,5" atau "1.5" -> wei (bigint). Melempar Error berisi pesan untuk pengguna jika tidak valid. */
function parseAmount(text) {
  const value = text.trim()
  if (!value) throw new Error('Wajib diisi')
  if (!/^\d{1,15}([.,]\d+)?$/.test(value)) throw new Error('Isi dengan angka, misalnya 10 atau 1,5')
  // "1.000" bisa berarti seribu atau satu. Karena menyangkut uang, jangan ditebak.
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(value)) throw new Error('Tulis tanpa titik ribuan, misalnya 1000')
  if (/[.,]\d{19,}$/.test(value)) throw new Error('Maksimal 18 angka di belakang koma')
  const wei = parseEther(value.replace(',', '.'))
  if (wei === 0n) throw new Error('Harus lebih dari 0')
  return wei
}

function parseWhole(text, min, max, message) {
  const value = text.trim()
  if (!value) throw new Error('Wajib diisi')
  const n = Number(value)
  if (!/^\d+$/.test(value) || n < min || n > max) throw new Error(message)
  return n
}

const parseMinutes = (text) => {
  if (Number(text) > MAX_MINUTES) throw new Error('Durasi terlalu panjang')
  return parseWhole(text, 1, MAX_MINUTES, 'Isi menit bulat, minimal 1')
}

const PARSERS = {
  contribution: parseAmount,
  collateral: parseAmount,
  maxMembers: (text) => parseWhole(text, 3, 10, 'Isi angka 3 sampai 10'),
  depositMinutes: parseMinutes,
  commitMinutes: parseMinutes,
  revealMinutes: parseMinutes,
}

/** Kolom yang salah tidak ada di values dan punya pesan di errors. */
function parseForm(form) {
  const values = {}
  const errors = {}
  for (const [name, parse] of Object.entries(PARSERS)) {
    try {
      values[name] = parse(form[name])
    } catch (err) {
      errors[name] = err.message
    }
  }
  if (values.collateral < values.contribution) errors.collateral = 'Tidak boleh lebih kecil dari iuran'
  return { values, errors }
}

/* ---------- Tampilan ---------- */

function SummaryRow({ label, total = false, children }) {
  const style = total ? 'border-t border-line pt-3 font-medium' : ''
  return (
    <div className={`flex items-baseline justify-between gap-4 ${style}`}>
      <dt className={total ? '' : 'text-ink-2'}>{label}</dt>
      <dd className="text-right tabular-nums">{children}</dd>
    </div>
  )
}

function Summary({ values }) {
  const { contribution, collateral, maxMembers, depositMinutes, commitMinutes, revealMinutes } = values
  const roundMinutes = depositMinutes + commitMinutes + revealMinutes // NaN jika ada yang belum valid
  return (
    <dl className="mt-4 mb-6 space-y-3 text-sm">
      <SummaryRow label="Jaminan saat gabung">{formatCoin(collateral)}</SummaryRow>
      <SummaryRow label="Iuran per ronde">{formatCoin(contribution)}</SummaryRow>
      <SummaryRow label="Jumlah ronde">{maxMembers ?? '–'}</SummaryRow>
      <SummaryRow label="Denda tidak commit atau reveal">
        {formatCoin(contribution && (contribution * PENALTY_BPS) / 10000n)}
      </SummaryRow>
      <SummaryRow label="Lama satu ronde, paling lama">{roundMinutes ? formatMinutes(roundMinutes) : '–'}</SummaryRow>
      <SummaryRow label="Pot untuk pemenang" total>
        {formatCoin(contribution && maxMembers && contribution * BigInt(maxMembers))}
      </SummaryRow>
    </dl>
  )
}

function Created({ groupId, txHash, onReset }) {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <Card as="section" role="status" className="max-w-xl">
        <h1 className="text-2xl">Grup #{groupId} sudah dibuat</h1>
        <p className="mt-2 text-ink-2">
          Kamu belum menjadi anggota. Untuk ikut arisan, gabung ke grup ini dan setor jaminan seperti anggota lain.
        </p>
        <p className="mt-4 text-sm text-ink-2">Hash transaksi</p>
        <p className="mt-1 font-mono text-xs break-all">{txHash}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button as={Link} to={`/groups/${groupId}`}>
            Buka grup
          </Button>
          <Button variant="secondary" onClick={onReset}>
            Buat grup lain
          </Button>
        </div>
      </Card>
    </main>
  )
}

export default function CreateGroup() {
  const { contract, getWriteContract } = useArisanContract()
  const { tx, run, clear, busy, pendingLabel } = useTransaction()
  const [form, setForm] = useState(INITIAL_FORM)
  const [touched, setTouched] = useState({})
  const [created, setCreated] = useState(null) // { groupId, txHash }

  const { values, errors } = parseForm(form)

  const field = (name) => ({
    name,
    value: form[name],
    error: touched[name] && errors[name],
    onChange: (e) => setForm((f) => ({ ...f, [name]: e.target.value })),
    onBlur: () => setTouched((t) => ({ ...t, [name]: true })),
  })

  async function handleSubmit(e) {
    e.preventDefault()
    if (busy) return

    const firstInvalid = Object.keys(PARSERS).find((name) => errors[name])
    if (firstInvalid) {
      setTouched(Object.fromEntries(Object.keys(PARSERS).map((name) => [name, true])))
      e.currentTarget.elements[firstInvalid].focus()
      return
    }

    const { outcome, receipt } = await run(
      async () =>
        (await getWriteContract()).createGroup(
          values.contribution,
          values.collateral,
          values.maxMembers,
          values.depositMinutes * 60,
          values.commitMinutes * 60,
          values.revealMinutes * 60
        ),
      { success: 'Grup sudah dibuat.', failure: 'Grup gagal dibuat. Coba lagi.' }
    )
    if (outcome !== 'ok') return
    // ID grup dibuat oleh contract, jadi dibaca dari event GroupCreated
    const event = receipt.logs.map((log) => contract.interface.parseLog(log)).find((ev) => ev?.name === 'GroupCreated')
    setCreated({ groupId: event.args.groupId.toString(), txHash: receipt.hash })
  }

  function reset() {
    clear()
    setForm(INITIAL_FORM)
    setTouched({})
    setCreated(null)
  }

  if (created) return <Created {...created} onReset={reset} />

  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-3xl">Buat grup</h1>
      <p className="mt-2 text-ink-2">Aturan grup tidak bisa diubah setelah dibuat. Kamu tidak otomatis menjadi anggota.</p>

      <form onSubmit={handleSubmit} noValidate className="mt-8 grid items-start gap-8 md:grid-cols-[1.3fr_1fr]">
        <fieldset disabled={busy} className="min-w-0 space-y-6">
          <Input label="Iuran per ronde" unit="CMU" inputMode="decimal" placeholder="10" {...field('contribution')} />
          <Input
            label="Jaminan per anggota"
            unit="CMU"
            inputMode="decimal"
            placeholder="20"
            hint="Minimal sama dengan iuran. Menutup iuran anggota yang tidak setor"
            {...field('collateral')}
          />
          <Input
            label="Jumlah anggota"
            unit="orang"
            inputMode="numeric"
            hint="3 sampai 10 orang. Jumlah ronde sama dengan jumlah anggota"
            {...field('maxMembers')}
          />
          <div className="grid items-start gap-x-4 gap-y-6 sm:grid-cols-3">
            <Input label="Durasi setor" unit="menit" inputMode="numeric" {...field('depositMinutes')} />
            <Input label="Durasi commit" unit="menit" inputMode="numeric" {...field('commitMinutes')} />
            <Input label="Durasi reveal" unit="menit" inputMode="numeric" {...field('revealMinutes')} />
          </div>
        </fieldset>

        <Card as="aside" className="md:sticky md:top-6">
          <h2 className="text-lg">Ringkasan</h2>
          <Summary values={values} />
          <Button type="submit" size="lg" className="w-full" loading={busy}>
            {pendingLabel ?? 'Buat grup'}
          </Button>
          <TxStatus tx={tx} className="mt-3" />
        </Card>
      </form>
    </main>
  )
}
