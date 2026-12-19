import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'happy-dom',
    include: ['tests/nimi/**/*.test.ts'],
    clearMocks: true,
    restoreMocks: true,
    testTimeout: 180_000,
    hookTimeout: 180_000,
  },
});
