import { describe, expect, it } from 'vitest';
import { aplicar, visao } from '../../src/index.js';
import { partida, jogar } from './base-cenarios.js';

describe('estatísticas públicas sem revelar mãos ou Relíquias', () => {
  it('conta a soma rolada e preserva os contadores em comando recusado', () => {
    const estado = partida();
    estado.fase = 'rolar';
    const antes = JSON.stringify(estado);
    const proximo = jogar(estado, 'rolar');
    const soma = proximo.modulos.producao.dados!.reduce((a, b) => a + b, 0);
    expect(proximo.modulos.estatisticas.rolagens.reduce((a, b) => a + b, 0)).toBe(1);
    expect(proximo.modulos.estatisticas.rolagens[soma - 2]).toBe(1);
    expect(JSON.stringify(estado)).toBe(antes);
    const depois = JSON.stringify(proximo);
    expect(aplicar(proximo, { tipo: 'rolar', jogador: 1 }).ok).toBe(false);
    expect(JSON.stringify(proximo)).toBe(depois);
  });
  it('registra pontos visíveis antes de passar a vez e mantém contadores privados até no fim', () => {
    const estado = partida();
    estado.fase = 'acoes';
    estado.jogadores[1]!.cartas = [{ tipo: 'reliquia', turno: 0 }];
    estado.modulos.estatisticas.jogadores[1]!.gasto.pedra = 7;
    const pontos = visao(estado, null).jogadores.map((j) => j.pontos);
    const proximo = jogar(estado, 'encerrarTurno');
    expect(proximo.modulos.estatisticas.historicoPontos).toEqual([pontos]);
    expect(proximo.turno).toBe(estado.turno + 1);
    for (const fase of ['rolar', 'fim'] as const) {
      proximo.fase = fase;
      for (const observador of [null, 0, 1]) {
        const estatisticas = visao(proximo, observador).modulos.estatisticas as Record<
          string,
          unknown
        >;
        expect(estatisticas.historicoPontos).toEqual([pontos]);
        expect(Object.keys(estatisticas.jogadores as object)).toEqual(
          observador === null ? [] : [String(observador)],
        );
      }
    }
  });
});
