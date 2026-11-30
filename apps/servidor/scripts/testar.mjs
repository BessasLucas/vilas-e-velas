import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const executavel = join(dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const processo = spawn(
  process.execPath,
  [executavel, 'run', '--config', 'vitest.config.mts', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      WRANGLER_LOG_PATH: process.env.WRANGLER_LOG_PATH ?? '.wrangler/logs/',
      WRANGLER_SEND_METRICS: 'false',
    },
  },
);
processo.on('error', (erro) => {
  console.error(erro);
  process.exitCode = 1;
});
processo.on('exit', (codigo) => {
  process.exitCode = codigo ?? 1;
});
