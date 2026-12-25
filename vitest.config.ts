import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    reporters: ['default'],
    // Random lives take longer on a busy machine, and are not about speed.
    testTimeout: 30_000,
    coverage: {
      include: ['src/engine/**', 'src/state/**'],
      reporter: ['text'],
      thresholds: {
        'src/engine/**': { lines: 100 },
        // At least 95 (ADR-0012, Q8).
        'src/state/**': { lines: 97 },
      },
    },
  },
});
