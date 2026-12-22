import { Routes, Route, Link, useParams } from 'react-router'

// Routing 5 halaman (CLAUDE.md bagian 9).
// Isi tiap halaman masih placeholder; halaman asli dibuat di folder src/pages/ pada bagian 5.4–5.9.
function Placeholder({ title }) {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-2xl font-medium">{title}</h1>
      <p className="mt-2 text-ink-2">Halaman ini dibuat di Tahap 5.</p>
    </main>
  )
}

function GroupDetailPlaceholder() {
  const { id } = useParams()
  return <Placeholder title={`Detail grup #${id}`} />
}

export default function App() {
  return (
    <>
      <nav className="flex gap-6 border-b border-line px-6 py-4 text-sm">
        <Link to="/" className="font-semibold">ArisanChain</Link>
        <Link to="/groups" className="text-ink-2 hover:text-ink">Grup</Link>
        <Link to="/groups/new" className="text-ink-2 hover:text-ink">Buat grup</Link>
        <Link to="/history" className="text-ink-2 hover:text-ink">Riwayat</Link>
      </nav>
      <Routes>
        <Route path="/" element={<Placeholder title="Beranda" />} />
        <Route path="/groups" element={<Placeholder title="Daftar grup" />} />
        <Route path="/groups/new" element={<Placeholder title="Buat grup" />} />
        <Route path="/groups/:id" element={<GroupDetailPlaceholder />} />
        <Route path="/history" element={<Placeholder title="Riwayat" />} />
        <Route path="*" element={<Placeholder title="Halaman tidak ditemukan" />} />
      </Routes>
    </>
  )
}
