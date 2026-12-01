import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-pool-workers';
import { defineConfig } from 'vitest/config';

process.env.WRANGLER_LOG_PATH ??= './.wrangler/logs/';
process.env.WRANGLER_SEND_METRICS ??= 'false';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        compatibilityDate: '2026-08-15',
        bindings: {
          AMBIENTE: 'dev',
          // O teste de nível difícil usa autorização explícita; os casos desligados a removem.
          BOT_DIFICIL: 'ligado',
          TEST_MIGRATIONS: await readD1Migrations('./migrations'),
        },
      },
    }),
  ],
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['./test/setup.ts'],
    fileParallelism: false,
    testTimeout: 60000,
    hookTimeout: 30000,
  },
});
