import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset URLs, so the built site works from any static host or sub-path
  // (for example https://<user>.github.io/siren_sea/).
  base: './',
  worker: {
    // The hand tracking worker is a module worker: MediaPipe loads its ES module runtime with import().
    format: 'es',
  },
  test: {
    include: ['src/**/*.test.ts'],
  },
});
