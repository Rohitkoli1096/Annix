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
        strategies: 'injectManifest',
        srcDir: 'public',
        filename: 'service-worker.js',
        injectRegister: false,
        manifest: false,
        injectManifest: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          globIgnores: [
            '**/assets/aistudio/**',
            '**/service-worker.js',
            '**/src/**',
            '**/public/**',
            '**/server/**',
            '**/annix-project-pack/**',
            '**/node_modules/**',
          ],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        },
        devOptions: {
          enabled: false,
        },
      }),
      {
        name: 'strip-disabled-hmr-dev-sw-script',
        apply: 'serve',
        transformIndexHtml: {
          order: 'post',
          handler(html: string) {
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
    optimizeDeps: {
      entries: ['index.html'],
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-dev-runtime',
        'react/jsx-runtime',
        'lucide-react',
        'motion/react',
        'qrcode',
        'jsqr',
        'firebase/app',
        'firebase/auth',
        'jspdf',
        'jspdf-autotable',
        'exceljs',
      ],
      exclude: [
        'pg',
        'drizzle-orm',
        'drizzle-kit',
        'firebase-admin',
        'express',
        'dotenv',
        'nodemailer',
        'mongodb',
        '@google/genai',
        'jsonwebtoken',
      ],
    },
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
