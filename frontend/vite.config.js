import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ command, mode }) => {
  const { VITE_API_URL } = loadEnv(mode, process.cwd(), 'VITE_');
  const building = command === 'build';
  const base = (VITE_API_URL?.trim() || (building
    ? 'https://campusflow-mfc6.onrender.com/api'
    : '/api')).replace(/\/+$/, '');

  if (building) {
    const url = URL.canParse(base) ? new URL(base) : null;
    if (!url || url.protocol !== 'https:' || base !== url.origin + '/api' ||
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
      throw new Error('VITE_API_URL must be an absolute HTTPS backend URL ending in /api');
    }
  }

  return {
    plugins: [react()],
    define: { 'import.meta.env.VITE_API_URL': JSON.stringify(base) },
    server: { port: 5173, proxy: { '/api': 'http://localhost:5000' } },
  };
});
