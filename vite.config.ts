import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icons/walleft-apple-180.png', 'icons/walleft.svg', 'favicon.ico'],
      manifest: {
        name: 'Walleft',
        short_name: 'Walleft',
        description: 'Know what you can safely spend today and what next week looks like.',
        theme_color: '#09090b',
        background_color: '#fafafa',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: '/icons/walleft-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/walleft-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/walleft-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest}'],
        navigateFallback: '/index.html',
        // Exchange rates are fetched live and cached in IndexedDB, never by the service worker.
        runtimeCaching: [],
      },
    }),
  ],
  build: { sourcemap: false },
})
