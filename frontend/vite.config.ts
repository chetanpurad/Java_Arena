import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// The API is proxied so the browser sees a single origin: session and CSRF
// cookies stay first-party and no CORS configuration is needed in development.
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.VITE_API_TARGET || 'http://127.0.0.1:8000', changeOrigin: false } },
  },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 1500 },
});
