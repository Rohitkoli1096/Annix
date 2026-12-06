import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

function resolveSafeGtmId(rawValue: string | undefined): string {
  const trimmed = (rawValue || '').trim();
  if (trimmed && /^(off|false|disabled|none)$/i.test(trimmed)) {
    return '';
  }
  const candidate = (trimmed || 'GTM-5WZP2B47').toUpperCase();
  return /^GTM-[A-Z0-9]{4,16}$/.test(candidate) ? candidate : '';
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  const gtmId = resolveSafeGtmId(env.VITE_GTM_ID);

  return {
    plugins: [
      {
        name: 'inject-google-tag-manager',
        transformIndexHtml(html: string) {
          if (!gtmId) return html;
          const headSnippet = `<!-- Google Tag Manager -->
    <script>(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${gtmId}');</script>
    <!-- End Google Tag Manager -->`;
          const bodySnippet = `<!-- Google Tag Manager (noscript) -->
    <noscript><iframe src="https://www.googletagmanager.com/ns.html?id=${gtmId}" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
    <!-- End Google Tag Manager (noscript) -->`;

          return html
            .replace('<head>', `<head>\n    ${headSnippet}`)
            .replace(/(<body[^>]*>)/i, `$1\n    ${bodySnippet}`);
        },
      },
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'annix-logo.png',
          'favicon.png',
          'apple-touch-icon.png',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
        ],
        manifest: {
          id: '/',
          name: 'Annix — Mess Operations & Member App',
          short_name: 'Annix',
          description: 'Annix Progressive Web App for two-time meal QR check-in/out, rebates, daily menu, and UPI billing.',
          theme_color: '#1B5E3A',
          background_color: '#F7F6F1',
          display: 'standalone',
          orientation: 'any',
          categories: ['food', 'productivity', 'utilities'],
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: "Today's Mess Menu",
              short_name: 'Menu',
              description: "Check today's Lunch & Dinner menu and meal timings",
              url: '/#home',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
            {
              name: 'Install Annix PWA',
              short_name: 'Install',
              description: 'Open the Annix Progressive Web App installer',
              url: '/?install=pwa',
              icons: [{ src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' }],
            },
          ],
        },
        workbox: {
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: ['**/assets/aistudio/**'],
          navigateFallbackDenylist: [/^\/api\//, /^\/videos\//, /^\/dev-dist\//],
          runtimeCaching: [
            {
              urlPattern: /\/api\/public\/showcase$/i,
              handler: 'NetworkFirst',
              options: {
                cacheName: 'annix-public-showcase-cache',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 5,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          suppressWarnings: true,
          navigateFallback: 'index.html',
          navigateFallbackAllowlist: [/^\/(?!api\/|videos\/|@|src\/|node_modules\/|dev-dist\/).*$/],
          type: 'classic',
        },
      }),
      {
        name: 'pwa-dev-sw-hygiene',
        apply: 'serve',
        configureServer() {
          const devDistDir = path.resolve(import.meta.dirname, 'dev-dist');
          if (fs.existsSync(devDistDir)) {
            try {
              fs.rmSync(devDistDir, { recursive: true, force: true });
            } catch {
              // Ignore cleanup errors
            }
          }
        },
        transformIndexHtml: {
          order: 'post',
          handler(html: string) {
            // HMR is disabled on this dev server; virtual:pwa-register in main.tsx handles SW registration.
            // Stripping the HMR-dependent dev-sw script prevents console errors from import.meta.hot.send.
            return html.replace(
              /<script id="vite-plugin-pwa:register-dev-sw"[^>]*>[\s\S]*?<\/script>\s*/i,
              ''
            );
          },
        },
      },
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, { recursive: true, force: true });
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, '.'),
      },
    },
    server: {
      hmr: false,
      ws: false as const,
      allowedHosts: true as const,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
