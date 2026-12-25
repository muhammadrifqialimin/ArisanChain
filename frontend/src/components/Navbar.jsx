// Navigasi aplikasi. Di layar HP dan tablet kecil, menu turun ke baris kedua supaya tombol wallet tetap muat.
import { NavLink } from 'react-router'
import ConnectButton from './ConnectButton'

const LINKS = [
  { to: '/groups', label: 'Grup' },
  { to: '/groups/new', label: 'Buat grup' },
  { to: '/history', label: 'Riwayat' },
]

export default function Navbar() {
  return (
    <nav className="flex flex-wrap items-center gap-x-6 max-md:gap-x-3 border-b border-line px-6 pt-3 text-sm md:pb-3">
      {/* Beranda halaman terpisah: link biasa (muat ulang), bukan Link router */}
      <a
        href="/"
        className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-action"
      >
        <picture>
          {/* HP sempit: tanda A saja, supaya tombol wallet terpanjang ("Menunggu MetaMask") tidak turun baris */}
          <source media="(max-width: 383px)" srcSet="/logo/tanda-warna.svg" width="28" height="32" />
          <img src="/logo/logo-warna.svg" width="173" height="40" alt="ArisanChain" className="h-10 w-auto max-md:h-8" />
        </picture>
      </a>
      <div className="flex gap-6 max-md:order-last max-md:mt-1 max-md:w-full">
        {LINKS.map(({ to, label }) => (
          <NavLink
            key={to}
            to={to}
            end
            className="text-ink-2 hover:text-ink aria-[current=page]:font-medium aria-[current=page]:text-ink max-md:py-3"
          >
            {label}
          </NavLink>
        ))}
      </div>
      <div className="ml-auto">
        <ConnectButton />
      </div>
    </nav>
  )
}
