import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  resolve: {
    preserveSymlinks: true,
  },
  server: {
    port: 5173,
    strictPort: false,
    fs: {
      strict: false,
    },
  },
  build: {
    target: 'es2022',
  },
});
