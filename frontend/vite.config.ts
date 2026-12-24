import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * What a page may load and talk to, enforced by the browser: a last line of defence if a lesson ever contained
 * something harmful. Only in builds, because the dev server needs inline scripts.
 */
const CONTENT_SECURITY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",     // KaTeX, Mermaid and JSXGraph position things with inline styles
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  `connect-src 'self' ws: wss:${process.env.VITE_API_BASE?.startsWith('http') ? ` ${new URL(process.env.VITE_API_BASE).origin}` : ''}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

/** VITE_SITE_URL: full address of the live site, e.g. https://tutor.example.com (for link previews). */
const pageHead = (): Plugin => ({
  name: 'page-head',
  transformIndexHtml: {
    order: 'pre',
    handler: (html, ctx) => ({
      html: html.replaceAll('%VITE_SITE_URL%', (process.env.VITE_SITE_URL ?? '').replace(/\/+$/, '')),
      tags: ctx.server ? [] : [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY }, injectTo: 'head-prepend' }],
    }),
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), pageHead()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8006',
        changeOrigin: true,
        ws: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/katex') || id.includes('rehype-katex') || id.includes('remark-math')) {
            return 'vendor-katex';
          }
          if (id.includes('node_modules/react-markdown') || id.includes('remark-gfm')) {
            return 'vendor-markdown';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'vendor-lucide';
          }
          // Visualization engines: all lazy-loaded, so each stays in its own chunk and is only
          // fetched the first time a lesson actually shows that kind of visual.
          if (id.includes('node_modules/mermaid') || id.includes('node_modules/@mermaid-js')) {
            return 'vendor-mermaid';
          }
          if (id.includes('node_modules/jsxgraph/')) {
            return 'vendor-jsxgraph';
          }
          if (id.includes('node_modules/p5/')) {
            return 'vendor-p5';
          }
          if (id.includes('node_modules/three/')) {
            return 'vendor-three';
          }
        },
      },
    },
  },
})
