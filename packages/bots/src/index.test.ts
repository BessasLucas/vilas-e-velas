import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import { describe, expect, it } from 'vitest';
import { botMinimo } from './index.js';

const criar = () =>
  criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: [] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 12 }, { id: 34 }],
    },
    { mapa: 11, jogo: 17 },
  );

describe('bot provisório', () => {
  it('joga padrão nas pendências e encerra ações usando somente a visão do próprio assento', () => {
    let estado = criar();
    let encerrou = false;
    for (let i = 0; i < 30; i++) {
      const pendencia = pendencias(estado)[0]!;
      const comando = botMinimo.decidir(
        visao(estado, pendencia.jogador),
        acoesLegais(estado, pendencia.jogador),
        () => {
          throw new Error('sorteioDesnecessario');
        },
      );
      expect(comando.jogador).toBe(pendencia.jogador);
      expect(comando.tipo).toBe(estado.fase === 'acoes' ? 'encerrarTurno' : 'padrao');
      if (comando.tipo === 'encerrarTurno') encerrou = true;
      const resultado = aplicar(estado, comando);
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      estado = resultado.estado;
    }
    expect(encerrou).toBe(true);
  });
  it('recusa invocação sem pendência ou sem visão pessoal', () => {
    const estado = criar();
    expect(() => botMinimo.decidir(visao(estado, 34), [], () => 0)).toThrow('botSemPendencia');
    expect(() => botMinimo.decidir(visao(estado, null), acoesLegais(estado, 12), () => 0)).toThrow(
      'botSemPendencia',
    );
  });
});
