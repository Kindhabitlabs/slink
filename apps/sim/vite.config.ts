import { defineConfig } from 'vite';

// base './' makes the built folder work as plain static files from any path.
export default defineConfig({
  build: { rollupOptions: { input: ['index.html', 'ring.html'] } },
  base: './',
});
