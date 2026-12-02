import { describe, expect, it } from 'vitest';
import { resolverMapa, resolverRegras } from '@vivelas/conteudo';
import type { EstiloMapa } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, visao } from '../../src/index.js';
import { contarPontosBons, gerarGeografia } from '../../src/geografia.js';

/** Edição 4: mapas com pontos bons para fundar e Cordilheira em faixas largas. */
const estilos: EstiloMapa[] = [
  'marAberto',
  'terraFirme',
  'ilhasIrmas',
  'cordilheira',
  'passagem',
  'sertao',
];
const formatos = ['pequeno', 'medio', 'grande'] as const;
const qualidade = resolverRegras({ id: 'classico', versao: 4 }).definicoes.base.qualidadeMapa!;

function partida(versao: number, formato: string, estilo: EstiloMapa, mapa: number) {
  return criarPartida(
    {
      regras: { id: 'classico', versao, modulos: [] },
      mapa: { id: formato, opcoes: { estilo } },
      jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }, { id: 3 }],
    },
    { mapa, jogo: 7 },
  );
}

describe('qualidade dos mapas (edição 4)', () => {
  it('todo mapa tem o mínimo de pontos bons do formato, em todos os estilos', () => {
    for (const formato of formatos)
      for (const estilo of estilos)
        for (let s = 1; s <= 30; s++) {
          const g = visao(partida(4, formato, estilo, s * 104729 + 3), null).geografia;
          expect(
            contarPontosBons(g, qualidade.chanceMinima),
            `${formato}/${estilo}/semente ${s}`,
          ).toBeGreaterThanOrEqual(qualidade.pontosBonsMinimos[formato]!);
        }
  });

  it('a Cordilheira deixa de ser fios de um hexágono: muitos pontos tocam três terrenos', () => {
    const triplos = (versao: number) => {
      const contagens = [];
      for (let s = 1; s <= 40; s++) {
        const g = visao(partida(versao, 'medio', 'cordilheira', s * 7919), null).geografia;
        contagens.push(Object.values(g.vertices).filter((v) => v.terrenos.length === 3).length);
      }
      return contagens.sort((a, b) => a - b)[20]!;
    };
    expect(triplos(3)).toBeLessThan(10);
    expect(triplos(4)).toBeGreaterThanOrEqual(15);
  });

  it('as edições 1 a 3 continuam gerando exatamente os mesmos mapas', () => {
    for (const versao of [1, 2, 3])
      for (const estilo of estilos) {
        const estado = partida(versao, 'medio', estilo, 4242);
        const esperado = gerarGeografia(resolverMapa({ id: 'medio' }), 4242, estilo);
        expect(visao(estado, null).geografia.terrenos).toEqual(esperado.terrenos);
      }
  });

  it('mesma semente, mesmo mapa; e a fundação de quatro jogadores termina em todo estilo', () => {
    for (const estilo of estilos) {
      expect(partida(4, 'pequeno', estilo, 99).geografia).toEqual(
        partida(4, 'pequeno', estilo, 99).geografia,
      );
      let estado = partida(4, 'pequeno', estilo, 31337);
      while (estado.fase === 'preparacao') {
        const acao = acoesLegais(estado, estado.atual).find((a) => a.tipo !== 'padrao')!;
        const dados = Object.fromEntries(Object.entries(acao.alvos!).map(([k, v]) => [k, v[0]]));
        const r = aplicar(estado, { jogador: estado.atual, tipo: acao.tipo, ...dados });
        if (!r.ok) throw new Error(`${estilo}: ${r.erro.codigo}`);
        estado = r.estado;
      }
      expect(estado.fase).toBe('rolar');
    }
  });
});
