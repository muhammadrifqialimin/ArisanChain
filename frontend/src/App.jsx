import { Routes, Route, Link, Navigate } from 'react-router'
import Navbar from './components/Navbar'
import NetworkGuard from './components/NetworkGuard'
import CreateGroup from './pages/CreateGroup'
import GroupDetail from './pages/GroupDetail'
import GroupList from './pages/GroupList'
import History from './pages/History'

// Routing aplikasi (CLAUDE.md bagian 9). Beranda adalah halaman statis terpisah (index.html),
// jadi aplikasi ini dimulai dari #/groups. Semua halaman dibungkus NetworkGuard.
function NotFound() {
  return (
    <main className="mx-auto max-w-5xl px-6 py-10">
      <h1 className="text-3xl">Halaman tidak ditemukan</h1>
      <p className="mt-2 text-ink-2">
        <Link to="/groups" className="underline underline-offset-4">Lihat daftar grup</Link>
      </p>
    </main>
  )
}

const guarded = (element) => <NetworkGuard>{element}</NetworkGuard>

export default function App() {
  return (
    <>
      <Navbar />
      <Routes>
        <Route path="/" element={<Navigate to="/groups" replace />} />
        <Route path="/groups" element={guarded(<GroupList />)} />
        <Route path="/groups/new" element={guarded(<CreateGroup />)} />
        <Route path="/groups/:id" element={guarded(<GroupDetail />)} />
        <Route path="/history" element={guarded(<History />)} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}
