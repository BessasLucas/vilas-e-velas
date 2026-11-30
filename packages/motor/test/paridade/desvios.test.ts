/** Exceções de paridade explícitas: D1 e D2 corrigem validação da fundação;
 * D3 segue a política do servidor, desfazendo a resposta automática do jogo local.
 * Nenhum arquivo do oráculo é alterado. As demais exceções são documentadas no
 * arnês de partidas e verificadas nas propriedades da API pública. */
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, criarPartida } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import type { Estado } from '../../src/tipos.js';

interface JogoHerdado {
  fase: string;
  jogadores: { recursos: Record<string, number> }[];
  proposta: { respostas: (boolean | null)[] } | null;
  vertices: Record<string, { id: string }>;
}
interface Oraculo {
  novoJogo(config: {
    jogadores: { nome: string }[];
    mapa: string;
    estilo: string;
    semente: number;
  }): JogoHerdado;
  colocarPostoInicial(jogo: JogoHerdado, vertice: string): boolean;
  verticesIniciais(jogo: JogoHerdado): { id: string }[];
  proporTroca(
    jogo: JogoHerdado,
    oferta: Record<string, number>,
    pedido: Record<string, number>,
  ): boolean;
  responderTroca(jogo: JogoHerdado, jogador: number, aceita: boolean): boolean;
}
const carregar = createRequire(import.meta.url);
const herdado = carregar('../../../../js/regras.js') as Oraculo;
function criarPar(semente = 46): { novo: Estado; antigo: JogoHerdado } {
  return {
    novo: criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: semente, jogo: 9 },
    ),
    antigo: herdado.novoJogo({
      jogadores: [{ nome: 'A' }, { nome: 'B' }],
      mapa: 'pequeno',
      estilo: 'classico',
      semente,
    }),
  };
}
describe('desvios intencionais verificados contra o oráculo', () => {
  it.each(['-1_11', '-2_14', '2_4', '0_4'])(
    'D1: legado aceita %s sem produção, novo comando e consulta recusam',
    (vertice) => {
      const { novo, antigo } = criarPar();
      expect(herdado.colocarPostoInicial(antigo, vertice)).toBe(true);
      expect(aplicar(novo, { jogador: 0, tipo: 'colocarCasaInicial', vertice }).ok).toBe(false);
      expect(acoesLegais(novo, 0).flatMap((a) => a.alvos?.vertice ?? [])).not.toContain(vertice);
    },
  );
  it('D2: legado aceita comando em ilhota embora a própria consulta a exclua; novo fecha a lacuna', () => {
    const { novo, antigo } = criarPar(1),
      geo = criarContexto(novo).geografia;
    const vertice = Object.values(geo.vertices).find(
      (v) => v.terrenos.length && geo.terrenos[v.terrenos[0]!]!.ilhota,
    )!.id;
    expect(herdado.verticesIniciais(antigo).map((v) => v.id)).not.toContain(vertice);
    expect(herdado.colocarPostoInicial(antigo, vertice)).toBe(true);
    expect(aplicar(novo, { jogador: 0, tipo: 'colocarCasaInicial', vertice }).ok).toBe(false);
    expect(acoesLegais(novo, 0).flatMap((a) => a.alvos?.vertice ?? [])).not.toContain(vertice);
  });
  it('D3: resposta automática do local vira pendência, alinhada ao servidor; aceitar sem recursos continua recusado', () => {
    const { novo, antigo } = criarPar();
    novo.fase = 'acoes';
    antigo.fase = 'acoes';
    novo.jogadores[0]!.recursos.madeira = 1;
    antigo.jogadores[0]!.recursos.flora = 1;
    const resultado = aplicar(novo, {
      jogador: 0,
      tipo: 'proporTroca',
      oferta: { madeira: 1 },
      pedido: { pedra: 1 },
    });
    expect(herdado.proporTroca(antigo, { flora: 1 }, { concreto: 1 })).toBe(true);
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(antigo.proposta!.respostas).toEqual([null, false]);
    expect(resultado.estado.modulos.comercio.proposta!.respostas).toEqual({ 0: null, 1: null });
    antigo.proposta!.respostas.fill(null);
    expect(Object.values(resultado.estado.modulos.comercio.proposta!.respostas)).toEqual(
      antigo.proposta!.respostas,
    );
    expect(herdado.responderTroca(antigo, 1, true)).toBe(false);
    expect(aplicar(resultado.estado, { jogador: 1, tipo: 'responderTroca', aceita: true }).ok).toBe(
      false,
    );
    expect(
      aplicar(resultado.estado, { jogador: 1, tipo: 'responderTroca', aceita: false }).ok,
    ).toBe(true);
  });
});
