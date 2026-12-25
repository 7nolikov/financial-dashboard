import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Content-Security-Policy injected into the built index.html only. It's applied
// at build time (not in dev) because Vite's dev server relies on inline scripts
// and eval for HMR, which a strict CSP would block.
//   - script-src 'self': only the hashed bundle runs (the inline JSON-LD block
//     is data, not executed, so it's unaffected).
//   - style-src 'unsafe-inline': React/Visx emit inline style attributes.
//   - img-src data: blob:: inline SVG favicon + html-to-image export.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  // Note: frame-ancestors is intentionally omitted — it's ignored in a <meta>
  // CSP and would need an HTTP header, which GitHub Pages doesn't allow.
].join('; ');

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler() {
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
            injectTo: 'head-prepend',
          },
        ];
      },
    },
  };
}

const BASE = '/financial-dashboard/';

/** Files from public/ the app does not need offline. */
const NOT_OFFLINE = /^(og-image|robots|sitemap|licenses|can-i-)/;

/** Writes sw.js with the exact list of files to cache (ADR-0002, D4). */
function serviceWorkerPlugin(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const built = Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map'));
      const publicFiles = readdirSync('public').filter((f) => !NOT_OFFLINE.test(f));
      const hash = createHash('sha256');
      for (const f of publicFiles) hash.update(readFileSync(`public/${f}`));
      const index = bundle['index.html'];
      if (index?.type === 'asset') hash.update(index.source);
      const assets = [BASE, ...[...built, ...publicFiles].sort().map((f) => BASE + f)];
      hash.update(JSON.stringify(assets));

      const source = readFileSync('src/sw.js', 'utf8')
        .replace('/* global __VERSION__, __ASSETS__ */\n', '')
        .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)))
        .replace('__ASSETS__', JSON.stringify(assets));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  plugins: [react(), cspPlugin(), serviceWorkerPlugin()],
  base: BASE,
});
