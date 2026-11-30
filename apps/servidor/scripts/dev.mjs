import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const diretorio = fileURLToPath(new URL('..', import.meta.url));
const executavel = process.platform === 'win32' ? 'npx.cmd' : 'npx';

function executar(argumentos) {
  return new Promise((resolve, reject) => {
    const processo = spawn(executavel, ['--no-install', 'wrangler', ...argumentos], {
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
