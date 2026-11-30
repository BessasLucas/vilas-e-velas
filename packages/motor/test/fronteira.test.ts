import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

const diretorioRaiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');

const proibicoes: ReadonlyArray<readonly [string, RegExp]> = [
  ['Date', /\bDate\b/u],
  ['Math.random', /\bMath\s*\.\s*random\b/u],
  ['crypto', /\bcrypto\b/u],
  ['window', /\bwindow\b/u],
  ['document', /\bdocument\b/u],
  ['fetch', /\bfetch\b/u],
  ['process', /\bprocess\b/u],
  ['setTimeout', /\bsetTimeout\b/u],
  ['setInterval', /\bsetInterval\b/u],
  ['importação de node:*', /(?:from\s*|import\s*)['"]node:/u],
  ['importação de apps/', /(?:from\s*|import\s*)['"][^'"]*apps\//u],
];

async function listarFontes(diretorio: string): Promise<string[]> {
  const entradas = await readdir(diretorio, { withFileTypes: true });
  const arquivos = await Promise.all(
    entradas.map(async (entrada) => {
      const caminho = join(diretorio, entrada.name);
      if (entrada.isDirectory()) return listarFontes(caminho);
      return entrada.isFile() && caminho.endsWith('.ts') && !caminho.endsWith('.test.ts')
        ? [caminho]
        : [];
    }),
  );
  return arquivos.flat();
}

describe('fronteira do motor', () => {
  it('mantém os fontes puros e sem dependências de apps', async () => {
    const violacoes: string[] = [];

    for (const arquivo of await listarFontes(diretorioRaiz)) {
      const fonte = await readFile(arquivo, 'utf8');
      for (const [uso, padrao] of proibicoes) {
        if (padrao.test(fonte)) violacoes.push(`${relative(diretorioRaiz, arquivo)}: ${uso}`);
      }
    }

    expect(violacoes, `Usos proibidos encontrados:\n${violacoes.join('\n')}`).toEqual([]);
  });
});
