import { execFileSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const diretorio = resolve(dirname(fileURLToPath(import.meta.url)), '..');

// A instalação é opcional: CI, arquivos ZIP e máquinas sem Git continuam usando npm ci.
if (!process.env.CI || ['false', '0'].includes(process.env.CI.toLowerCase())) {
  try {
    const opcoes = {
      cwd: diretorio,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 2000,
      windowsHide: true,
    };
    const raiz = execFileSync('git', ['rev-parse', '--show-toplevel'], opcoes).trim();
    // Uma cópia sem .git dentro de outro projeto não deve instalar ganchos no projeto pai.
    if (realpathSync(raiz) === realpathSync(diretorio)) {
      execFileSync('git', ['config', 'core.hooksPath', '.githooks'], opcoes);
    }
  } catch {
    // Não impedir instalação por falta de Git, permissões ou metadados locais.
  }
}
