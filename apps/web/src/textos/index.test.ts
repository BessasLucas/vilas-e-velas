import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ts from 'typescript';
import { frasesErros, frasesEventos, narrarEvento, nomeRecurso } from './index.js';

const raiz = fileURLToPath(new URL('../../../../', import.meta.url));
function arquivos(diretorio: string): string[] {
  return readdirSync(diretorio, { withFileTypes: true }).flatMap((entrada) => {
    const caminho = join(diretorio, entrada.name);
    return entrada.isDirectory()
      ? arquivos(caminho)
      : entrada.name.endsWith('.ts') && !entrada.name.endsWith('.test.ts')
        ? [caminho]
        : [];
  });
}

describe('catálogo de frases do cliente', () => {
  it('cobre cada tipo do catálogo fechado de eventos e da documentação', () => {
    const fonte = ts.createSourceFile(
      'eventos.ts',
      readFileSync(join(raiz, 'packages/motor/src/eventos.ts'), 'utf8'),
      ts.ScriptTarget.Latest,
    );
    const catalogo = fonte.statements.find(
      (item): item is ts.InterfaceDeclaration =>
        ts.isInterfaceDeclaration(item) && item.name.text === 'DadosPorEvento',
    );
    const tipos = catalogo?.members.map((item) => item.name?.getText(fonte));
    expect(tipos).toBeDefined();
    expect(Object.keys(frasesEventos).sort()).toEqual(tipos!.sort());
    const documento = readFileSync(join(raiz, 'docs/regras/eventos.md'), 'utf8');
    for (const linha of documento.matchAll(/^\| `([a-zA-Z]+)` \|/gm))
      expect(frasesEventos).toHaveProperty(linha[1]!);
  });

  it('falha quando um erro de motor ou protocolo não tem sua própria frase', () => {
    const codigos = new Set<string>();
    for (const arquivo of [
      ...arquivos(join(raiz, 'packages/motor/src')),
      ...arquivos(join(raiz, 'packages/protocolo/src')),
    ]) {
      const fonte = ts.createSourceFile(
        arquivo,
        readFileSync(arquivo, 'utf8'),
        ts.ScriptTarget.Latest,
      );
      function literal(no: ts.Node | undefined) {
        if (!no) return;
        if (ts.isStringLiteralLike(no)) codigos.add(no.text);
        if (ts.isTemplateExpression(no)) codigos.add(no.head.text.replace(/:$/, ''));
      }
      function visitar(no: ts.Node) {
        if (ts.isPropertyAssignment(no) && no.name.getText(fonte) === 'codigo')
          literal(no.initializer);
        if (ts.isCallExpression(no) && no.expression.getText(fonte) === 'falha')
          literal(no.arguments[0]);
        if (ts.isNewExpression(no) && no.expression.getText(fonte) === 'Error')
          literal(no.arguments?.[0]);
        if (ts.isParameter(no) && no.name.getText(fonte) === 'codigo') literal(no.initializer);
        ts.forEachChild(no, visitar);
      }
      visitar(fonte);
    }
    expect(codigos.size).toBeGreaterThan(15);
    const contrato = readFileSync(join(raiz, 'docs/protocolo.md'), 'utf8').split(
      '## Limites e erros',
    )[1]!;
    for (const linha of contrato.split('\n').filter((item) => item.startsWith('| `'))) {
      for (const codigo of linha.split('|')[1]!.matchAll(/`([a-zA-Z]+)`/g)) codigos.add(codigo[1]!);
    }
    for (const codigo of codigos) expect(frasesErros[codigo], codigo).toBeTruthy();
  });

  it('narra a projeção pública sem inventar a carta ou o recurso secreto', () => {
    expect(
      narrarEvento(
        { n: 1, tipo: 'cartaComprada', turno: 1, autor: 1, dados: { jogador: 1, ouro: 0 } },
        { 1: 'Marina' },
      ),
    ).toBe('Marina comprou uma carta.');
    expect(
      narrarEvento(
        { n: 2, tipo: 'recursoRoubado', turno: 1, autor: 1, dados: { de: 0, para: 1 } },
        { 0: 'Bento', 1: 'Marina' },
      ),
    ).toBe('Marina tomou um recurso de Bento.');
    expect(
      narrarEvento(
        {
          n: 3,
          tipo: 'recursoRoubado',
          turno: 1,
          autor: 1,
          dados: { de: 0, para: 1, recurso: 'pedra' },
        },
        { 0: 'Bento', 1: 'Marina' },
      ),
    ).toBe('Marina tomou Pedra de Bento.');
    expect(nomeRecurso('pedra')).toBe('Pedra');
  });

  it('narra o sorteio da ordem, com os empates', () => {
    const nomes = { 0: 'Ana', 1: 'Bento', 2: 'Clara' };
    const sorteio = (rodadas: unknown, primeiro: number) =>
      narrarEvento(
        {
          n: 1,
          tipo: 'ordemSorteada',
          turno: 0,
          autor: null,
          dados: { rodadas, primeiro },
        } as never,
        nomes,
      );
    expect(
      sorteio(
        [
          [
            { jogador: 0, dados: [4, 5] },
            { jogador: 1, dados: [1, 5] },
            { jogador: 2, dados: [6, 3] },
          ],
          [
            { jogador: 0, dados: [2, 2] },
            { jogador: 2, dados: [5, 6] },
          ],
        ],
        2,
      ),
    ).toBe(
      'Sorteio da ordem: Ana 9, Bento 6, Clara 9. Empate; de novo: Ana 4, Clara 11. Clara começa, e a vez segue a ordem da mesa.',
    );
  });
});
