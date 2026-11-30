import { describe, expect, it } from 'vitest';
import { resolverRegras } from '@vivelas/conteudo';
import type { Tecnologia } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, visao } from '../../src/index.js';
import { sortearEstilo } from '../../src/geografia-estilos.js';

function partida(versao: number, estilo?: string) {
  return criarPartida(
    {
      regras: { id: 'classico', versao, modulos: [] },
      mapa: { id: 'pequeno', ...(estilo === undefined ? {} : { opcoes: { estilo } }) },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: 46, jogo: 2 },
  );
}

describe('edições e estilos públicos', () => {
  it.each<Tecnologia>(['engenharia', 'abrigos', 'mercado', 'batedores'])(
    'pesquisa %s conserva v1 e cobra o custo novo somente em v2',
    (tecnologia) => {
      const antigo = partida(1),
        novo = partida(2);
      antigo.fase = novo.fase = 'acoes';
      const custoAntigo = resolverRegras({ id: 'classico', versao: 1 }).definicoes.base.tecnologias[
        tecnologia
      ].custo;
      antigo.jogadores[0]!.recursos = { ...custoAntigo };
      novo.jogadores[0]!.recursos = { ...custoAntigo };
      const comando = { jogador: 0, tipo: 'pesquisar', tecnologia };
      expect(aplicar(antigo, comando).ok).toBe(true);
      expect(aplicar(novo, comando)).toMatchObject({ ok: false });
      const custo = resolverRegras({ id: 'classico', versao: 2 }).definicoes.base.tecnologias[
        tecnologia
      ].custo;
      const acao = acoesLegais(novo, 0).find(
        (a) => a.tipo === 'pesquisar' && a.alvos?.tecnologia?.includes(tecnologia),
      )!;
      expect(acao.custo).toEqual(custo);
      expect(acao.pagavel).toBe(false);
      novo.jogadores[0]!.recursos = { ...custo };
      const resultado = aplicar(novo, comando);
      expect(resultado.ok).toBe(true);
      if (resultado.ok)
        expect(
          Object.values(resultado.estado.jogadores[0]!.recursos).reduce((a, b) => a + b, 0),
        ).toBe(0);
    },
  );
  it('default v1 preserva Mar Aberto e v2 resolve o sorteio sem mudar a semente privada', () => {
    const v1 = partida(1),
      v2 = partida(2),
      explicito = partida(2, 'sorteado');
    expect(v1.geografia.estilo).toBe('marAberto');
    expect(v2).toEqual(explicito);
    expect(v2.geografia.estilo).toBe(sortearEstilo(46));
    expect(v2.mapa.opcoes?.estilo).toBe(v2.geografia.estilo);
    expect(v2.rng).toEqual(v1.rng);
    expect(visao(v2, null).geografia.estilo).toBe(v2.geografia.estilo);
    expect(() => partida(2, 'inexistente')).toThrow('estiloDesconhecido');
  });
});
