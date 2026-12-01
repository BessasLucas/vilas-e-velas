import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((entrada) =>
    entrada.isDirectory()
      ? arquivos(join(pasta, entrada.name))
      : /\.tsx?$/.test(entrada.name)
        ? [join(pasta, entrada.name)]
        : [],
  );
}
it('somente a autoridade do Worker carrega motor e bots em produção', () => {
  const raiz = fileURLToPath(new URL('..', import.meta.url));
  const violacoes: string[] = [];
  // No Windows o caminho vem com `\`; as exceções abaixo são escritas com `/`.
  const arquivosDeProducao = arquivos(raiz)
    .map((p) => p.replaceAll('\\', '/'))
    .filter((p) => !p.endsWith('.test.ts'));
  for (const caminho of arquivosDeProducao) {
    const codigo = readFileSync(caminho, 'utf8'),
      arvore = ts.createSourceFile(caminho, codigo, ts.ScriptTarget.Latest, true);
    function visitar(no: ts.Node) {
      if (ts.isImportDeclaration(no) && ts.isStringLiteral(no.moduleSpecifier)) {
        const alvo = no.moduleSpecifier.text,
          clausula = no.importClause;
        const soTipos =
          clausula?.isTypeOnly ||
          (!!clausula?.namedBindings &&
            ts.isNamedImports(clausula.namedBindings) &&
            clausula.namedBindings.elements.every((e) => e.isTypeOnly));
        if (
          (alvo === '@vivelas/motor' || alvo === '@vivelas/bots') &&
          !soTipos &&
          !caminho.endsWith('sessao-local.ts') &&
          !caminho.endsWith('saguao/previa-geracao.ts')
        )
          violacoes.push(caminho + ':' + alvo);
        if (alvo.includes('apps/servidor')) violacoes.push(caminho + ':' + alvo);
      }
      ts.forEachChild(no, visitar);
    }
    visitar(arvore);
  }
  expect(violacoes).toEqual([]);
});
