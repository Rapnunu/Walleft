import { existsSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Public addresses of the account service (set by the Neon integration in Vercel).
// These are not secrets; the database password never reaches the browser.
// Sign-in is offered only once the build has set up the database (scripts/migrate.mjs),
// or when a test build asks for it with VITE_ACCOUNTS=1.
const accountsReady = process.env.VITE_ACCOUNTS === '1' || existsSync('node_modules/.walleft-db-ready')
const NEON_AUTH_URL = accountsReady ? (process.env.VITE_NEON_AUTH_URL ?? process.env.NEON_AUTH_BASE_URL ?? '') : ''
const NEON_DATA_API_URL = accountsReady ? (process.env.VITE_NEON_DATA_API_URL ?? process.env.NEON_DATA_API_URL ?? '') : ''

export default defineConfig({
  define: {
    'import.meta.env.VITE_NEON_AUTH_URL': JSON.stringify(NEON_AUTH_URL),
    'import.meta.env.VITE_NEON_DATA_API_URL': JSON.stringify(NEON_DATA_API_URL),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered in src/lib/sw.ts so updates apply right away.
      injectRegister: false,
      includeAssets: ['favicon.ico'],
      manifest: {
        name: 'Walleft',
        short_name: 'Walleft',
        description: 'Know what you can safely spend today and what next week looks like.',
        theme_color: '#ffffff',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/walleft-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/walleft-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/walleft-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2,webmanifest}'],
        navigateFallback: '/index.html',
        skipWaiting: true,
        clientsClaim: true,
        // Exchange rates are fetched live and cached in IndexedDB, never by the service worker.
        runtimeCaching: [],
      },
    }),
  ],
  build: { sourcemap: false },
})
