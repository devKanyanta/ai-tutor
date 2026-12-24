import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
