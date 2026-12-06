import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  // The Android bundle loads dist/ from a WebView asset host, so every URL
  // (JS, CSS, fonts, offline audio) must stay relative.
  const bundledApp = process.env.VITE_BUNDLED_APP === '1';
  return {
    base: bundledApp ? './' : '/',
    plugins: [
      react(),
      tailwindcss(),
      // The Android bundle has no internet: drop the Google Fonts <link> so the
      // APK makes no external request and uses the bundled Arabic fonts only.
      {
        name: 'strip-remote-fonts',
        apply: 'build',
        transformIndexHtml(html: string) {
          if (!bundledApp) return html;
          return html.replace(/<link\b[^>]*fonts\.(?:googleapis|gstatic)\.com[^>]*>/g, '');
        },
      },
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // The workspace exposes the dev server through its own preview host name.
      host: true,
      allowedHosts: true as const,
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    preview: {
      host: true,
      allowedHosts: true as const,
    },
  };
});
