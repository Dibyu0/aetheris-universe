import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    host: '0.0.0.0',
    port: 5176,
    strictPort: true,
    allowedHosts: true
  },
  build: {
    target: 'es2022',
    sourcemap: false
  }
});
