import { defineConfig } from 'vitest/config';

// Só os testes unitários de src/; os specs de e2e/ rodam com o Playwright (npm run test:e2e).
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
  },
});
