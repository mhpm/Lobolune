import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// El panel se publica dentro de la API, en /panel/. En desarrollo (npm run dev),
// las llamadas a /admin y /v1 se envÃƒÂ­an a la API local.
const api = process.env.LOBOLUNE_API ?? 'http://localhost:5080'

export default defineConfig({
  base: '/panel/',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, './src') } },
  build: {
    outDir: '../Lobolune.Api/wwwroot/panel',
    emptyOutDir: true,
    chunkSizeWarningLimit: 700,
  },
  server: {
    port: 5173,
    proxy: {
      '/admin': api,
      '/v1': api,
      '/auth': api,
      '/widget.js': api,
    },
  },
})
