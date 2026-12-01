import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const diretorio = fileURLToPath(new URL('..', import.meta.url));
// Chama o Node direto com o wrangler instalado: no Windows, o Node 22 recusa
// abrir `npx.cmd` sem shell (spawn EINVAL), como já faz scripts/testar.mjs.
const require = createRequire(import.meta.url);
const wrangler = join(dirname(require.resolve('wrangler/package.json')), 'bin', 'wrangler.js');

function executar(argumentos) {
  return new Promise((resolve, reject) => {
    const processo = spawn(process.execPath, [wrangler, ...argumentos], {
      cwd: diretorio,
      stdio: 'inherit',
      env: {
        ...process.env,
        WRANGLER_LOG_PATH: process.env.WRANGLER_LOG_PATH ?? `${diretorio}/.wrangler/logs/`,
        WRANGLER_REGISTRY_PATH:
          process.env.WRANGLER_REGISTRY_PATH ?? `${diretorio}/.wrangler/registry`,
        WRANGLER_SEND_METRICS: 'false',
      },
    });
    processo.on('error', reject);
    processo.on('exit', (codigo) => resolve(codigo ?? 1));
  });
}

const migracao = await executar(['d1', 'migrations', 'apply', 'DB', '--local']);
if (migracao !== 0) process.exit(migracao);
process.exit(await executar(['dev', '--local', '--var', 'AMBIENTE:dev', ...process.argv.slice(2)]));
