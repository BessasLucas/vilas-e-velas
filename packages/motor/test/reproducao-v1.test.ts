import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aplicar, criarPartida } from '../src/index.js';
import type { Comando, ConfigPartida, Estado, Sementes } from '../src/index.js';

interface Reproducao {
  origemMotor: string;
  config: ConfigPartida;
  sementes: Sementes;
  comandos: Comando[];
  final: { turno: number; vencedor: number; sha256: string };
}
function ordenar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenar);
  if (valor && typeof valor === 'object')
    return Object.fromEntries(
      Object.entries(valor)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([chave, item]) => [chave, ordenar(item)]),
    );
  return valor;
}
/**
 * Só retira acréscimos dos esquemas 2 e 3; nenhuma regra, peça, RNG ou evento é omitido.
 * O sorteio do esquema 3 é sempre null na edição 1, e só ele sai da fundação.
 */
function projetarEsquema1(estado: Estado): unknown {
  const copia = JSON.parse(JSON.stringify(estado));
  copia.versaoEsquema = 1;
  delete copia.geografia.estilo;
  if (copia.mapa.opcoes) {
    delete copia.mapa.opcoes.estilo;
    if (!Object.keys(copia.mapa.opcoes).length) delete copia.mapa.opcoes;
  }
  delete copia.modulos.estatisticas.rolagens;
  delete copia.modulos.estatisticas.historicoPontos;
  if (copia.modulos.preparacao.sorteio !== null) throw new Error('sorteioNaEdicao1');
  delete copia.modulos.preparacao.sorteio;
  return ordenar(copia);
}
const pasta = new URL('./reproducao-v1/', import.meta.url);
const arquivos = readdirSync(pasta)
  .filter((nome) => nome.endsWith('.json'))
  .sort();
describe('reproduções imutáveis do clássico v1, gravadas antes do T5', () => {
  it('cobre três formatos e quatro combinações de expansões', () => {
    expect(arquivos).toHaveLength(12);
  });
  for (const arquivo of arquivos) {
    it(`preserva o SHA-256 de cde6551: ${arquivo}`, () => {
      const caso = JSON.parse(readFileSync(new URL(arquivo, pasta), 'utf8')) as Reproducao;
      expect(caso.origemMotor).toBe('cde6551');
      expect(caso.config.regras.versao).toBe(1);
      let estado = criarPartida(caso.config, caso.sementes);
      for (const [indice, comando] of caso.comandos.entries()) {
        const resultado = aplicar(estado, comando);
        if (!resultado.ok)
          throw new Error(`${arquivo}/${indice}: ${JSON.stringify(resultado.erro)}`);
        estado = resultado.estado;
      }
      expect(estado.fase).toBe('fim');
      expect(estado.turno).toBe(caso.final.turno);
      expect(estado.vencedor).toBe(caso.final.vencedor);
      expect(
        createHash('sha256')
          .update(JSON.stringify(projetarEsquema1(estado)))
          .digest('hex'),
      ).toBe(caso.final.sha256);
    });
  }
});
