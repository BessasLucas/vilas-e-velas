import { build } from 'esbuild';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const pasta = await mkdtemp(join(tmpdir(), 'vivelas-fumaca-'));
try {
  const saida = join(pasta, 'partida.mjs');
  await build({
    entryPoints: [fileURLToPath(new URL('./partida-de-bots.ts', import.meta.url))],
    outfile: saida,
    bundle: true,
    platform: 'node',
    target: 'node22',
    format: 'esm',
  });
  process.exitCode = await new Promise((resolve, reject) => {
    const processo = spawn(process.execPath, [saida, ...process.argv.slice(2)], {
      stdio: 'inherit',
    });
    processo.on('error', reject);
    processo.on('exit', (codigo) => resolve(codigo ?? 1));
  });
} finally {
  await rm(pasta, { recursive: true, force: true });
}
