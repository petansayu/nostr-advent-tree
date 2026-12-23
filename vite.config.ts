import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * 本番ビルドだけ Content-Security-Policy を入れる（GitHub Pages ではヘッダーを設定できないので meta で）。
 * スクリプトは自分のサイトのものだけ。接続先は wss のリレー、画像は https のプロフィール画像を許す。
 * 埋め込み（iframe）は nosskey.app だけ。
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' https: data: blob:",
  "connect-src 'self' wss:",
  // Nosskey（パスキーでログイン）の署名用の画面だけ、埋め込みを許す（2026-12-12 ぺぇさん決定）
  "frame-src https://nosskey.app",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ');

const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  base: '/nostr-advent-tree/',
  plugins: [csp()],
  build: {
    target: 'es2022',
    // 書体は、小さくてもファイルのまま出す（中に埋め込むと、上の font-src 'self' で止められる）
    assetsInlineLimit: (file) => (/\.woff2?$/.test(file) ? false : undefined),
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        index: resolve(import.meta.dirname, 'index.html'),
        y2026: resolve(import.meta.dirname, '2026/index.html'),
        oshogatsu: resolve(import.meta.dirname, 'oshogatsu/index.html'),
        hatsumode: resolve(import.meta.dirname, 'hatsumode/index.html'),
      },
    },
  },
});
