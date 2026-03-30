import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/azure-pricing': {
        target: 'https://prices.azure.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/azure-pricing/, ''),
      },
    },
  },
});
