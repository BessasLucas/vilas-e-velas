import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        ws: true,
        changeOrigin: true,
        configure(proxy) {
          proxy.on('proxyReq', (pedido) => pedido.setHeader('Origin', 'http://127.0.0.1:8787'));
          proxy.on('proxyReqWs', (pedido) => pedido.setHeader('Origin', 'http://127.0.0.1:8787'));
        },
      },
    },
  },
  build: { assetsInlineLimit: 0 },
});
