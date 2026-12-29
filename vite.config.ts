import { getRequestListener } from '@hono/node-server';
import react from '@vitejs/plugin-react';
import { loadEnv, type Connect, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { defineConfig } from 'vitest/config';
import { anthropicFromEnv, createApp } from './server/app.js';
import { database } from './server/database.js';

/** Runs the API inside Vite locally; on Vercel api/index.ts serves the same app */
function localApi(): Plugin {
  const attach = (server: Connect.Server) => {
    // Vite does not pass .env.local to server code by itself
    process.env.ANTHROPIC_API_KEY ||= loadEnv('', process.cwd(), 'ANTHROPIC_').ANTHROPIC_API_KEY ?? '';
    const app = createApp({ db: database, password: process.env.APP_PASSWORD, production: false, anthropic: anthropicFromEnv() });
    const listener = getRequestListener(app.fetch);
    server.use((request, response, next) => (request.url?.startsWith('/api/') ? void listener(request, response) : next()));
  };
  return {
    name: 'local-api',
    configureServer: (s) => attach(s.middlewares),
    configurePreviewServer: (s) => attach(s.middlewares),
  };
}

export default defineConfig({
  plugins: [
    react(),
    localApi(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      includeAssets: ['apple-touch-icon.png'],
      workbox: { navigateFallbackDenylist: [/^\/api\//] },
      manifest: {
        name: 'Tarif Defteri',
        short_name: 'Tarifler',
        lang: 'tr',
        display: 'standalone',
        start_url: '/',
        background_color: '#f4f6f1',
        theme_color: '#1d5c45',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { include: ['tests/**/*.test.ts'] },
});
