/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { reverbBuildProblem } from './src/realtime/buildGuard';

process.env.VITE_BUILD_ID ||= 'dev';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  if (command === 'build' && mode === 'production') {
    const problem = reverbBuildProblem({ ...env, ...process.env });
    if (problem) throw new Error(problem);
  }
  if (!env.VITE_API_URL) {
    // A phone build that quietly calls localhost would fail for every user, so it must name its API.
    if (command === 'build' && mode === 'production') {
      throw new Error('Set VITE_API_URL (the API origin) for a production build.');
    }
    process.env.VITE_API_URL = 'http://localhost:8000';
  }
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: false,
        devOptions: { enabled: false },
        manifest: {
          name: 'Bayanihan',
          short_name: 'Bayanihan',
          id: '/',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          background_color: '#0F766E',
          theme_color: '#FAFAF9',
          lang: 'en',
          dir: 'ltr',
          icons: [
            { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: '/icons/icon-maskable-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        // The browser fetches manifest icons itself at install; the app never shows them offline.
        includeManifestIcons: false,
        workbox: {
          globPatterns: [
            '**/*.{js,css,html}',
            'favicon.svg',
            'assets/plus-jakarta-sans-latin-wght-normal-*.woff2',
            'assets/plus-jakarta-sans-latin-ext-wght-normal-*.woff2',
          ],
          // The map chunk (MapLibre, about 230 KB gzip) loads only on map screens and is never kept offline.
          // Only MapLibre's own files: a looser pattern such as map-* also caught the map-pin-off icon.
          // Live chat (Echo and pusher-js) can't work offline, so its chunk is left out too.
          globIgnores: ['**/node_modules/**', 'assets/maplibre-*', 'assets/realtime-*'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/sanctum\//,
            /^\/broadcasting\//,
            /^[^?]*\/[^/?]+\.[^/?]+(?:\?.*)?$/,
          ],
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          skipWaiting: false,
        },
      }),
    ],
    build: {
      rolldownOptions: {
        output: {
          // The precache ignores assets/maplibre-* and assets/realtime-*, so those chunks are named for the
          // packages they hold, not for a source file.
          chunkFileNames: (chunk) =>
            chunk.moduleIds.some((id) => id.includes('/node_modules/maplibre-gl/'))
              ? 'assets/maplibre-[hash].js'
              : chunk.moduleIds.some((id) => /\/node_modules\/(laravel-echo|pusher-js)\//.test(id))
                ? 'assets/realtime-[hash].js'
                : 'assets/[name]-[hash].js',
          assetFileNames: (asset) =>
            asset.names.some((name) => name.endsWith('.css')) &&
            String(asset.source).includes('.maplibregl-')
              ? 'assets/maplibre-[hash][extname]'
              : 'assets/[name]-[hash][extname]',
        },
      },
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
      // Each worker transforms the lazy screens on first use; under a full parallel run that can pass 5 s.
      testTimeout: 20_000,
      css: true,
      // The stand-in API answers on this origin; a developer's .env.local must not move the tests elsewhere.
      env: {
        VITE_API_URL: 'http://localhost:8000',
        VITE_REVERB_KEY: 'test-key',
        VITE_REVERB_HOST: 'localhost',
        VITE_REVERB_PORT: '8081',
        VITE_REVERB_SCHEME: 'http',
      },
    },
  };
});
