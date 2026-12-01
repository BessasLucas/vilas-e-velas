import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, criarPartida, visao } from '../../src/index.js';
import type { Estado, Evento } from '../../src/index.js';

/** Edição 3: cada um rola os dados; a maior soma começa e a vez segue a ordem da mesa. */
function partida(versao: number, jogo: number, jogadores = 4): Estado {
  return criarPartida(
    {
      regras: { id: 'classico', versao, modulos: [] },
      mapa: { id: 'medio' },
      jogadores: Array.from({ length: jogadores }, (_, id) => ({ id })),
    },
    { mapa: 77, jogo },
  );
}
const soma = (dados: number[]) => dados.reduce((a, b) => a + b, 0);

function fundar(inicial: Estado): { estado: Estado; ordem: number[]; eventos: Evento[] } {
  let estado = inicial;
  const ordem: number[] = [],
    eventos: Evento[] = [];
  while (estado.fase === 'preparacao') {
    const acao = acoesLegais(estado, estado.atual).find((a) => a.tipo !== 'padrao')!;
    const dados = Object.fromEntries(Object.entries(acao.alvos!).map(([k, v]) => [k, v[0]]));
    if (acao.tipo === 'colocarCasaInicial') ordem.push(estado.atual);
    const r = aplicar(estado, { jogador: estado.atual, tipo: acao.tipo, ...dados });
    if (!r.ok) throw new Error(r.erro.codigo);
    estado = r.estado;
    eventos.push(...r.eventos);
  }
  return { estado, ordem, eventos };
}

describe('sorteio da ordem (edição 3)', () => {
  it('quem tira a maior soma começa; empatados no topo rolam de novo', () => {
    let empates = 0;
    const primeiros = new Set<number>();
    for (let jogo = 1; jogo <= 200; jogo++) {
      const estado = partida(3, jogo);
      const sorteio = estado.modulos.preparacao.sorteio!;
      expect(sorteio.rodadas[0]!.map((r) => r.jogador)).toEqual([0, 1, 2, 3]);
      for (const [i, rodada] of sorteio.rodadas.entries()) {
        for (const r of rodada) {
          expect(r.dados).toHaveLength(2);
          for (const d of r.dados) expect(d >= 1 && d <= 6).toBe(true);
        }
        const maior = Math.max(...rodada.map((r) => soma(r.dados)));
        const topo = rodada.filter((r) => soma(r.dados) === maior).map((r) => r.jogador);
        const proxima = sorteio.rodadas[i + 1];
        if (proxima) expect(proxima.map((r) => r.jogador)).toEqual(topo);
        else expect(topo).toEqual([sorteio.primeiro]);
      }
      if (sorteio.rodadas.length > 1) empates++;
      primeiros.add(sorteio.primeiro);
      expect(estado.atual).toBe(sorteio.primeiro);
    }
    expect(empates).toBeGreaterThan(0);
    expect(primeiros).toEqual(new Set([0, 1, 2, 3]));
  });

  it('a fundação em cobra e a partida começam por quem venceu, seguindo a mesa', () => {
    const jogo =
      [...Array(200).keys()].find(
        (j) => partida(3, j + 1).modulos.preparacao.sorteio!.primeiro === 2,
      )! + 1;
    const { estado, ordem, eventos } = fundar(partida(3, jogo));
    expect(ordem).toEqual([2, 3, 0, 1, 1, 0, 3, 2]);
    expect(estado.fase).toBe('rolar');
    expect(estado.turno).toBe(1);
    expect(estado.atual).toBe(2);
    expect(eventos.slice(0, 2).map((e) => e.tipo)).toEqual(['preparacaoIniciada', 'ordemSorteada']);
    expect(eventos[0]!.dados).toMatchObject({ ordem: [2, 3, 0, 1, 1, 0, 3, 2] });
    expect(eventos[1]!.dados).toEqual(estado.modulos.preparacao.sorteio);
    expect(eventos[1]!.visivel).toBe('todos');
    expect(eventos.find((e) => e.tipo === 'partidaIniciada')!.dados).toEqual({ jogador: 2 });
  });

  it('a rodada fecha quando a vez volta a quem começou', () => {
    const jogo =
      [...Array(200).keys()].find(
        (j) => partida(3, j + 1, 3).modulos.preparacao.sorteio!.primeiro === 1,
      )! + 1;
    let { estado } = fundar(partida(3, jogo, 3));
    const vezes: number[] = [];
    for (let i = 0; i < 6; i++) {
      vezes.push(estado.atual);
      estado.fase = 'acoes';
      const r = aplicar(estado, { jogador: estado.atual, tipo: 'encerrarTurno' });
      if (!r.ok) throw new Error(r.erro.codigo);
      estado = r.estado;
    }
    expect(vezes).toEqual([1, 2, 0, 1, 2, 0]);
  });

  it('o sorteio é público e as edições 1 e 2 continuam pelo primeiro assento', () => {
    const v3 = partida(3, 5);
    expect(visao(v3, 1).modulos.preparacao).toMatchObject({
      sorteio: v3.modulos.preparacao.sorteio,
    });
    expect(visao(v3, null).modulos.preparacao).toMatchObject({
      sorteio: v3.modulos.preparacao.sorteio,
    });
    for (const versao of [1, 2]) {
      const antiga = partida(versao, 5);
      expect(antiga.modulos.preparacao.sorteio).toBeNull();
      expect(antiga.atual).toBe(0);
      const { ordem, eventos } = fundar(antiga);
      expect(ordem).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
      expect(eventos.some((e) => e.tipo === 'ordemSorteada')).toBe(false);
    }
  });
});
