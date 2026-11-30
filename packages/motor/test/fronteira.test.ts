import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const diretorioRaiz = join(dirname(fileURLToPath(import.meta.url)), '..', 'src');
const globaisProibidas = new Set([
  'Date',
  'crypto',
  'window',
  'document',
  'fetch',
  'process',
  'setTimeout',
  'setInterval',
  'XMLHttpRequest',
  'WebSocket',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'performance',
]);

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

/** Inspeciona sintaxe, não comentários: aliases de importação e acessos por colchetes também contam. */
function violacoesDaFonte(texto: string, nome = join(diretorioRaiz, 'fonte.ts')): string[] {
  const fonte = ts.createSourceFile(nome, texto, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const violacoes = new Set<string>();
  const modulo = (especificador: ts.Expression | undefined) => {
    if (!especificador || !ts.isStringLiteralLike(especificador)) {
      violacoes.add('importação não estática');
      return;
    }
    const destino = especificador.text;
    if (
      (destino.startsWith('./') || destino.startsWith('../')) &&
      !resolve(dirname(nome), destino).startsWith(`${diretorioRaiz}${sep}`)
    )
      violacoes.add(`importação fora do motor: ${destino}`);
    if (/(?:^|\/)apps(?:\/|$)/u.test(destino)) violacoes.add(`importação de apps: ${destino}`);
    if (
      !destino.startsWith('./') &&
      !destino.startsWith('../') &&
      destino !== '@vivelas/conteudo' &&
      destino !== '@vivelas/protocolo'
    )
      violacoes.add(`importação externa: ${destino}`);
  };
  const nomeAcesso = (no: ts.Node): string | null => {
    if (ts.isIdentifier(no)) return no.text;
    if (ts.isPropertyAccessExpression(no)) return no.name.text;
    if (
      ts.isElementAccessExpression(no) &&
      no.argumentExpression &&
      ts.isStringLiteralLike(no.argumentExpression)
    )
      return no.argumentExpression.text;
    return null;
  };
  const visitar = (no: ts.Node) => {
    if (ts.isImportDeclaration(no)) modulo(no.moduleSpecifier);
    if (ts.isExportDeclaration(no) && no.moduleSpecifier) modulo(no.moduleSpecifier);
    if (ts.isImportEqualsDeclaration(no) && ts.isExternalModuleReference(no.moduleReference))
      modulo(no.moduleReference.expression);
    if (
      ts.isCallExpression(no) &&
      (no.expression.kind === ts.SyntaxKind.ImportKeyword ||
        nomeAcesso(no.expression) === 'require')
    )
      modulo(no.arguments[0]);
    if (ts.isIdentifier(no) && globaisProibidas.has(no.text))
      violacoes.add(`API proibida: ${no.text}`);
    if (
      ts.isElementAccessExpression(no) &&
      no.argumentExpression &&
      ts.isStringLiteralLike(no.argumentExpression) &&
      globaisProibidas.has(no.argumentExpression.text)
    )
      violacoes.add(`API proibida: ${no.argumentExpression.text}`);
    if (
      (ts.isPropertyAccessExpression(no) || ts.isElementAccessExpression(no)) &&
      nomeAcesso(no) === 'random' &&
      nomeAcesso(no.expression) === 'Math'
    )
      violacoes.add('API proibida: Math.random');
    ts.forEachChild(no, visitar);
  };
  visitar(fonte);
  return [...violacoes];
}

describe('fronteira do motor', () => {
  it('mantém os fontes puros e sem dependências de apps ou serviços externos', async () => {
    const violacoes: string[] = [];
    for (const arquivo of await listarFontes(diretorioRaiz)) {
      const fonte = await readFile(arquivo, 'utf8');
      for (const uso of violacoesDaFonte(fonte, arquivo))
        violacoes.push(`${relative(diretorioRaiz, arquivo)}: ${uso}`);
    }
    expect(violacoes, `Usos proibidos encontrados:\n${violacoes.join('\n')}`).toEqual([]);
  });

  it('detecta importações estáticas, dinâmicas, reexportações e aliases de módulos proibidos', () => {
    for (const fonte of [
      "import { readFile as ler } from 'node:fs';",
      "export { ler } from '../../../apps/servidor/ler.js';",
      "const ler = await import('node:fs/promises');",
      "const app = import('../../apps/web/estado.js');",
      "const arquivo = require('fs');",
      "import regras from '../../../js/regras.js';",
      "import arquivo = require('node:fs');",
      'const modulo = import(caminho);',
    ])
      expect(violacoesDaFonte(fonte).length, fonte).toBeGreaterThan(0);
    expect(
      violacoesDaFonte(
        "import { resolverRegras } from '@vivelas/conteudo'; import { criarRng } from './aleatorio.js';",
      ),
    ).toEqual([]);
  });

  it('detecta acesso indireto a APIs e não confunde comentários com uso', () => {
    for (const fonte of [
      'const relogio = Date;',
      "globalThis['Date'].now();",
      'const ambiente = process;',
      "const sortear = Math['random'];",
      'const sortear = Math.random;',
      "globalThis['Math']['random']();",
      'const rede = new WebSocket(url);',
      "globalThis['fetch'](url);",
      'performance.now();',
    ])
      expect(violacoesDaFonte(fonte).length, fonte).toBeGreaterThan(0);
    expect(
      violacoesDaFonte('// Não usa Date, crypto ou Math.random.\nconst descricao = "Date";'),
    ).toEqual([]);
  });
});
