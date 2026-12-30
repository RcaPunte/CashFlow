import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    host: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      output: {
        // Keep the heavy, rarely-changing libraries in their own chunks so the
        // app shell isn't re-downloaded on every deploy. (Function form, which is
        // supported by every Rollup/Rolldown version.)
        manualChunks(id: string) {
          if (!id.includes('node_modules')) return undefined;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom)\//.test(id)) {
            return 'react-vendor';
          }
          if (/node_modules\/@(supabase|tanstack|radix-ui)\/|node_modules\/zustand\//.test(id)) {
            return 'data-vendor';
          }
          if (id.includes('node_modules/recharts/') || id.includes('node_modules/d3-')) {
            return 'charts';
          }
          if (id.includes('node_modules/jspdf')) return 'pdf';
          if (id.includes('node_modules/xlsx/')) return 'spreadsheet';
          if (id.includes('node_modules/date-fns/')) return 'dates';
          return undefined;
        },
      },
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
