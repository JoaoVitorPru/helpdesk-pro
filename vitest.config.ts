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
      // Piso travado na Onda 6 (v8.29): medido 75,5% statements /
      // 73,3% functions / 68,3% branches; piso ~1 ponto abaixo para a
      // cobertura não regredir em silêncio. Os arquivos que puxam o
      // número para baixo são cola de navegador/Supabase (auth,
      // contaReal, repositorio*, sincronizacao*, imagem/canvas) —
      // provados por E2E e test:banco, não por mock que finge rede.
      // Detalhe e limites em docs/qualidade.md.
      thresholds: {
        statements: 74,
        functions: 71,
        branches: 67,
        lines: 74,
      },
    },
  },
});
