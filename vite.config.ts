import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

export default defineConfig({
  // The version shown in the grown-up corner (M10).
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(pkg.version) },
  // Relative base so the build works from any static host path (e.g. GitHub Pages).
  base: './',
  build: {
    // Phaser alone is ~1.2 MB minified; that is expected.
    chunkSizeWarningLimit: 2000,
    rollupOptions: {
      output: {
        // Phaser in its own file: it rarely changes, so an update re-downloads only the game code.
        manualChunks: (id) => (id.includes('node_modules/phaser') ? 'phaser' : undefined),
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Giraffe Time',
        short_name: 'Giraffe Time',
        description: 'Look after a mommy giraffe and her baby.',
        lang: 'en',
        start_url: './',
        scope: './',
        display: 'fullscreen',
        orientation: 'landscape',
        background_color: '#8fd3f4',
        theme_color: '#8fd3f4',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache every asset so the game works fully offline after the first load.
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,webp,json,atlas,mp3,ogg,m4a,wav,woff2}'],
        maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
});
