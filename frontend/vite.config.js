import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { resolve } from 'node:path'

// Dua halaman (disetujui user di 5.4):
//   index.html -> Beranda statis, dibangun dengan kit skill design-taste-frontend (public/assets)
//   app.html   -> aplikasi React (HashRouter): app.html#/groups, #/groups/new, #/groups/:id, #/history
// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'app.html'),
      },
    },
  },
})
