import { defineConfig } from 'vitest/config';

// Só os testes unitários de src/; os specs de e2e/ rodam com o Playwright (npm run test:e2e).
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      // Cobertura medida das regras puras (src/lib); telas são cobertas
      // pelos E2E do Playwright, não pelo Vitest.
      include: ['src/lib/**/*.ts'],
      exclude: ['src/lib/**/*.test.ts', 'src/lib/fabricaTeste.ts'],
    },
  },
});
