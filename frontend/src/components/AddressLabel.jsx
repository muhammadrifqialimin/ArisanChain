// Alamat atau hash transaksi yang disingkat. Klik untuk menyalin versi lengkapnya; versi lengkap juga muncul
// saat kursor diarahkan. name = sebutan untuk pembaca layar.
import { useEffect, useState } from 'react'
import { shortAddress } from '../lib/format'

/** Salin teks. navigator.clipboard hanya ada di localhost atau https, jadi di http kampus dipakai cara lama. */
async function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text)
  const focused = document.activeElement
  const area = document.createElement('textarea')
  area.value = text
  area.style.position = 'fixed'
  document.body.append(area)
  area.select()
  const ok = document.execCommand('copy')
  area.remove()
  focused?.focus()
  if (!ok) throw new Error('Gagal menyalin.')
}

export default function AddressLabel({ address, name = 'alamat' }) {
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])

  const copy = () =>
    copyText(address).then(
      () => setCopied(true),
      () => {}
    )

  return (
    <button
      type="button"
      title={address}
      aria-label={copied ? 'Tersalin' : `Salin ${name} ${address}`}
      onClick={copy}
      className="relative cursor-copy rounded-sm font-mono text-sm whitespace-nowrap underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      {/* Teks alamat tetap mengisi tempat supaya lebar tidak berubah saat tulisan "Tersalin" muncul */}
      <span className={copied ? 'invisible' : ''}>{shortAddress(address)}</span>
      {copied && <span className="absolute inset-0 text-left font-sans">Tersalin</span>}
    </button>
  )
}
