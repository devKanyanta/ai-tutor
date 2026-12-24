import { defineConfig } from 'vitest/config';

// Logic-level tests (spec validation, renderer selection, expression safety, slide
// splitting). Component rendering is exercised through the app build + type checks.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
