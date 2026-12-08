import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.js'],
    testTimeout: 15_000,
    hookTimeout: 300_000, // the very first run may download MongoDB
  },
});
