import { afterEach, describe, expect, it, vi } from 'vitest';
import * as motor from '@vivelas/motor';
import { criarBot } from '../src/index.js';

const criarCenario = () =>
  motor.criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: [] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: 31, jogo: 47 },
  );

afterEach(() => vi.restoreAllMocks());

describe('comparação de horizontes do difícil', () => {
  it.each([false, true])('só usa ganho quando a rodada comparada está completa: %s', (completo) => {
    const estado = criarCenario(),
      vista = motor.visao(estado, 0),
      acoes = motor.acoesLegais(estado, 0);
    const normal = criarBot().decidir(vista, acoes, () => 0.5);
    let chamadas = 0;
    const simulador = vi.spyOn(motor, 'simularVisao').mockImplementation(() => {
      const projetada = structuredClone(vista);
      projetada.turno = completo ? 2 : 0;
      projetada.jogadores[0]!.pontosTotais = chamadas++ === 0 ? 0 : 100;
      return { visao: projetada, acoes: [], passos: 1, comandoAceito: true };
    });
    const escolhido = criarBot({
      nivel: 'dificil',
      simulacao: {
        amostras: 1,
        rodadas: 1,
        opcoes: 2,
        maximoPassos: 1,
        margem: 0.25,
      },
    }).decidir(vista, acoes, () => 0.5);
    expect(simulador).toHaveBeenCalledTimes(2);
    if (completo) expect(escolhido).not.toEqual(normal);
    else expect(escolhido).toEqual(normal);
  });
});
