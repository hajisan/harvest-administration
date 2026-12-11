/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Locally the API runs on port 8080, in Docker Compose it is reachable as "api".
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://localhost:8080'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // The fonts are part of the app, so the app reads the same offline (design system, Typography).
      workbox: { globPatterns: ['**/*.{js,css,html,svg,woff2}'] },
      manifest: {
        name: 'Harvest administration',
        short_name: 'Harvest',
        lang: 'da',
        display: 'standalone',
        // The manifest cannot read CSS variables: this is --primary (skov 700) from styles/tokens.css.
        theme_color: '#345f3d',
        background_color: '#ffffff',
        icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml' }],
      },
    }),
  ],
  server: {
    // Same origin as in stage and prod, so no CORS is needed (ADR-0003).
    proxy: {
      '/api': apiTarget,
      '/actuator/health': apiTarget,
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test-setup.ts'],
  },
})
