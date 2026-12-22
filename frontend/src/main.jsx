import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router'
import './index.css'
import App from './App.jsx'
import { WalletProvider } from './context/WalletContext.jsx'

// HashRouter: alamat halaman aplikasi berbentuk app.html#/groups, sehingga bisa dibuka
// dari server statis mana pun tanpa pengaturan rewrite. Beranda ada di index.html (statis).
createRoot(document.getElementById('root')).render(
  <StrictMode>
    <HashRouter>
      <WalletProvider>
        <App />
      </WalletProvider>
    </HashRouter>
  </StrictMode>,
)
