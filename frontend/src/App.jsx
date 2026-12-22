import { Routes, Route, Link, useParams } from 'react-router'
import ConnectButton from './components/ConnectButton'
import NetworkGuard from './components/NetworkGuard'

// Routing 5 halaman (CLAUDE.md bagian 9).
// Isi tiap halaman masih placeholder; halaman asli dibuat di folder src/pages/ pada bagian 5.4–5.9.
// Semua halaman kecuali Beranda dibungkus NetworkGuard (butuh MetaMask di jaringan yang benar).
function Placeholder({ title }) {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-2xl">{title}</h1>
      <p className="mt-2 text-ink-2">Halaman ini dibuat di Tahap 5.</p>
    </main>
  )
}

function GroupDetailPlaceholder() {
  const { id } = useParams()
  return <Placeholder title={`Detail grup #${id}`} />
}

const guarded = (element) => <NetworkGuard>{element}</NetworkGuard>

export default function App() {
  return (
    <>
      <nav className="flex items-center gap-6 border-b border-line px-6 py-3 text-sm">
        <Link to="/" className="font-semibold">ArisanChain</Link>
        <Link to="/groups" className="text-ink-2 hover:text-ink">Grup</Link>
        <Link to="/groups/new" className="text-ink-2 hover:text-ink">Buat grup</Link>
        <Link to="/history" className="text-ink-2 hover:text-ink">Riwayat</Link>
        <div className="ml-auto">
          <ConnectButton />
        </div>
      </nav>
      <Routes>
        <Route path="/" element={<Placeholder title="Beranda" />} />
        <Route path="/groups" element={guarded(<Placeholder title="Daftar grup" />)} />
        <Route path="/groups/new" element={guarded(<Placeholder title="Buat grup" />)} />
        <Route path="/groups/:id" element={guarded(<GroupDetailPlaceholder />)} />
        <Route path="/history" element={guarded(<Placeholder title="Riwayat" />)} />
        <Route path="*" element={<Placeholder title="Halaman tidak ditemukan" />} />
      </Routes>
    </>
  )
}
