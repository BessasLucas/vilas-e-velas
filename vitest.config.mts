import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Há testes que jogam partidas inteiras; em máquina lenta ou ocupada (a automação do
    // GitHub, por exemplo) os 5 s padrão não bastam. Teste longo declara o próprio limite.
    testTimeout: 60_000,
    hookTimeout: 60_000,
    include: [
      'packages/*/src/**/*.test.ts',
      'packages/*/test/**/*.test.ts',
      'apps/web/src/**/*.test.ts',
    ],
  },
});
