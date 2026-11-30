import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

/** Inclui receitas e fontes: mudar o conteúdo invalida os derivados, não apenas a data. */
export async function assinarEntradas(entradas, versao) {
  const hash = createHash('sha256').update(versao);
  for (const entrada of entradas) hash.update(await readFile(entrada));
  return hash.digest('hex');
}

export async function abrirCache(destino, assinatura) {
  const manifesto = resolve(destino, 'geracao.json');
  const anterior = await readFile(manifesto, 'utf8')
    .then(JSON.parse)
    .catch(() => null);
  const registros = anterior?.assinatura === assinatura ? anterior.arquivos : {};
  let alterado = anterior?.assinatura !== assinatura;

  async function ler(arquivo) {
    const registro = registros[arquivo];
    if (!registro) return null;
    const atual = await stat(resolve(destino, arquivo)).catch(() => null);
    return atual?.size === registro.bytes && atual?.mtimeMs === registro.modificadoEm
      ? registro
      : null;
  }

  return {
    ler,
    async completo() {
      const nomes = Object.keys(registros);
      return nomes.length > 0 && (await Promise.all(nomes.map(ler))).every(Boolean);
    },
    async registrar(arquivo, dimensoes = {}) {
      const atual = await stat(resolve(destino, arquivo));
      registros[arquivo] = {
        ...dimensoes,
        bytes: atual.size,
        modificadoEm: atual.mtimeMs,
      };
      alterado = true;
    },
    async concluir() {
      if (alterado)
        await writeFile(
          manifesto,
          `${JSON.stringify({ assinatura, arquivos: registros }, null, 2)}\n`,
        );
    },
  };
}
