import { defineConfig } from 'vite';

// base './' keeps asset paths relative, so the build works from any folder or host path.
export default defineConfig({
  base: './',
  build: { outDir: 'dist', sourcemap: false },
});
