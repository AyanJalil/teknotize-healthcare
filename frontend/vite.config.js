import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    allowedHosts: true,
  },
  build: {
    rollupOptions: {
      output: {
        // Charts are only used on the dashboard and reports; keep them in one
        // cacheable chunk that the routes share.
        manualChunks: { charts: ['apexcharts', 'react-apexcharts'] },
      },
    },
    chunkSizeWarningLimit: 700,
  },
});
