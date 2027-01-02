import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Keep local development/preview behavior aligned with the production SPA
// headers. HSTS is intentionally production-only (frontend/vercel.json).
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
};

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Receipt generation loads PDF dependencies in a module worker.
  worker: { format: 'es' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
    extensions: ['.js', '.jsx', '.json'],
  },
  server: {
    port: 5173,
    host: true,
    headers: securityHeaders,
  },
  preview: {
    headers: securityHeaders,
  },
});