import { describe, expect, it } from 'vitest';
import {
  acoesLegais,
  aplicar,
  criarPartida,
  pendencias,
  simularVisao,
  visao,
} from '@vivelas/motor';
import { criarBot, ORCAMENTO_SERVIDOR, ORCAMENTO_LOCAL } from '../src/index.js';
import { decidirFacil } from '../src/estrategia/facil.js';
import { decidir } from '../src/estrategia/estrategia.js';
import { CONFIGURACAO_PADRAO, resolverOrcamento } from '../src/estrategia/configuracao.js';

const criar = () =>
  criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: ['bando', 'contratos'] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: 419, jogo: 129 },
  );

export function sorteio(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let valor = estado;
    valor = Math.imul(valor ^ (valor >>> 15), valor | 1);
    valor ^= valor + Math.imul(valor ^ (valor >>> 7), valor | 61);
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
}

describe('niveis dos bots', () => {
  it('usa o orçamento validado como padrão tanto no servidor quanto no local', () => {
    expect(ORCAMENTO_LOCAL).toEqual(ORCAMENTO_SERVIDOR);
    expect(resolverOrcamento()).toEqual(ORCAMENTO_SERVIDOR);
    expect(Object.isFrozen(ORCAMENTO_LOCAL)).toBe(true);
    expect(Object.isFrozen(ORCAMENTO_SERVIDOR)).toBe(true);
  });
  it('facil sorteia uma em tres decisões e preserva normal nos outros ramos', () => {
    const estado = criar(),
      vista = visao(estado, 0),
      acoes = acoesLegais(estado, 0);
    const bot = criarBot({ nivel: 'facil' });
    const aposRamo = sorteio(37),
      esperadoNormal = sorteio(37);
    let primeira = true;
    expect(
      bot.decidir(vista, acoes, () => {
        if (primeira) {
          primeira = false;
          return 0.8;
        }
        return aposRamo();
      }),
    ).toEqual(criarBot().decidir(vista, acoes, esperadoNormal));
    const aposAcaso = sorteio(37),
      esperadoAcaso = sorteio(37);
    primeira = true;
    expect(
      bot.decidir(vista, acoes, () => {
        if (primeira) {
          primeira = false;
          return 0.2;
        }
        return aposAcaso();
      }),
    ).toEqual(decidirFacil(vista, acoes, esperadoAcaso));
  });

  it('limite de uma opção conserva a referência normal sem simulações', () => {
    const estado = criar(),
      vista = visao(estado, 0),
      acoes = acoesLegais(estado, 0);
    const normal = criarBot().decidir(vista, acoes, sorteio(1));
    expect(
      criarBot({ nivel: 'dificil', simulacao: { opcoes: 1 } }).decidir(vista, acoes, sorteio(1)),
    ).toEqual(normal);
  });

  it('normal e nivel omitido preservam exatamente as decisões e o consumo de sorteio', () => {
    let estado = criar();
    for (let i = 0; i < 80; i++) {
      const pendente = pendencias(estado)[0]!;
      const vista = visao(estado, pendente.jogador);
      const acoes = acoesLegais(estado, pendente.jogador);
      const rng = [sorteio(i), sorteio(i), sorteio(i)];
      const esperado = decidir(vista, acoes, rng[0]!, CONFIGURACAO_PADRAO);
      expect(criarBot().decidir(vista, acoes, rng[1]!)).toEqual(esperado);
      expect(criarBot({ nivel: 'normal' }).decidir(vista, acoes, rng[2]!)).toEqual(esperado);
      expect(rng[0]!()).toBe(rng[1]!());
      const resultado = aplicar(estado, esperado);
      expect(resultado.ok).toBe(true);
      if (resultado.ok) estado = resultado.estado;
    }
  });

  it.each(['facil', 'dificil'] as const)(
    '%s emite comandos legais sem alterar seus argumentos',
    (nivel) => {
      let estado = criar();
      const rng = sorteio(809);
      const bot = criarBot({ nivel, simulacao: ORCAMENTO_SERVIDOR });
      for (let i = 0; i < 100; i++) {
        const lista = pendencias(estado);
        const proposta = estado.modulos.comercio.proposta;
        const pendente = lista.find((p) => proposta && p.jogador !== proposta.de) ?? lista[0]!;
        const vista = visao(estado, pendente.jogador);
        const acoes = acoesLegais(estado, pendente.jogador);
        const antes = JSON.stringify([vista, acoes]);
        const comando = bot.decidir(vista, acoes, rng);
        expect(JSON.stringify([vista, acoes])).toBe(antes);
        const resultado = aplicar(estado, comando);
        expect(resultado.ok, JSON.stringify(comando)).toBe(true);
        if (resultado.ok) estado = resultado.estado;
      }
    },
    60_000,
  );

  it('dificil nao interfere com segredos distintos de mesma visão e sorteio', () => {
    const primeiro = criar();
    primeiro.jogadores[1]!.recursos = { madeira: 3 };
    primeiro.jogadores[1]!.cartas = [{ tipo: 'ventoForte', turno: 0 }];
    primeiro.modulos.cartas.baralho.pop();
    const segundo = structuredClone(primeiro);
    segundo.rng.estado = 80;
    segundo.jogadores[1]!.recursos = { pedra: 3 };
    segundo.jogadores[1]!.cartas = [{ tipo: 'safraExtra', turno: 0 }];
    segundo.modulos.cartas.baralho.reverse();
    const v1 = visao(primeiro, 0),
      v2 = visao(segundo, 0);
    expect(v1).toEqual(v2);
    const bot = criarBot({ nivel: 'dificil', simulacao: ORCAMENTO_SERVIDOR });
    expect(bot.decidir(v1, acoesLegais(primeiro, 0), sorteio(7))).toEqual(
      bot.decidir(v2, acoesLegais(segundo, 0), sorteio(7)),
    );
  });

  it('simulação preserva a visão inicial, as contagens e a privacidade do observador', () => {
    const estado = criar();
    estado.jogadores[1]!.recursos = { pedra: 5, ouro: 1 };
    estado.jogadores[1]!.cartas = [{ tipo: 'reliquia', turno: 0 }];
    estado.modulos.cartas.baralho = ['reliquia', 'reliquia', 'reliquia'];
    const vista = visao(estado, 0);
    for (let semente = 0; semente < 8; semente++) {
      const resultado = simularVisao(vista, null, { semente, rodadas: 0, maximoPassos: 0 }, () => {
        throw new Error('semPassos');
      });
      expect(resultado.visao).toEqual(vista);
      expect(resultado.visao.jogadores[1]).not.toHaveProperty('recursos');
      expect(resultado.visao.jogadores[1]).not.toHaveProperty('cartas');
      const observadas: string[] = [];
      simularVisao(vista, null, { semente, rodadas: 1, maximoPassos: 12 }, (v, a, rng) => {
        const proprio = v.jogadores.find((j) => Object.hasOwn(j, 'cartas'))!;
        if (proprio.id === 1) observadas.push(JSON.stringify(proprio.cartas));
        return criarBot().decidir(v, a, rng);
      });
      expect(observadas.length).toBeGreaterThan(0);
      expect(observadas.every((cartas) => cartas.includes('reliquia'))).toBe(true);
    }
  });

  it('reconstrói vítimas na fase roubar mesmo quando o observador não é o jogador atual', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 4 }, { id: 7 }, { id: 11 }],
      },
      { mapa: 419, jogo: 129 },
    );
    const terreno = visao(estado, 4).geografia.terrenos.find((t) => t.numero !== null)!;
    estado.construcoes[terreno.vertices[0]!] = { dono: 4, nivel: 1 };
    estado.construcoes[terreno.vertices[3]!] = { dono: 11, nivel: 1 };
    estado.jogadores[0]!.recursos = { madeira: 2 };
    estado.jogadores[2]!.recursos = { pedra: 2 };
    estado.atual = 7;
    estado.fase = 'roubar';
    estado.turno = 8;
    estado.modulos.cavalaria.terreno = terreno.id;
    estado.modulos.cavalaria.alvosRoubo = [4, 11];
    const vista = visao(estado, 4);
    expect((vista.modulos.cavalaria as { alvosRoubo: number[] }).alvosRoubo).toEqual([]);
    const resultado = simularVisao(
      vista,
      null,
      { semente: 123, rodadas: 1, maximoPassos: 1 },
      (v, a) => {
        expect(v.atual).toBe(7);
        expect(a.find((acao) => acao.tipo === 'roubar')?.alvos?.vitima).toEqual([4, 11]);
        return { jogador: 7, tipo: 'roubar', vitima: 4 };
      },
    );
    expect(resultado.passos).toBe(1);
    expect(resultado.visao.fase).toBe('acoes');
  });

  it('dificil recusa troca de quem lidera a metade final da partida', () => {
    const estado = criar();
    estado.fase = 'troca';
    estado.atual = 1;
    estado.turno = 10;
    estado.jogadores[0]!.recursos = { madeira: 2 };
    estado.jogadores[1]!.recursos = { pedra: 2 };
    estado.modulos.comercio.proposta = {
      de: 1,
      oferta: { pedra: 1 },
      pedido: { madeira: 1 },
      respostas: { 0: null },
    };
    const vista = visao(estado, 0);
    vista.jogadores[1]!.pontos = 6;
    const comando = criarBot({ nivel: 'dificil', simulacao: ORCAMENTO_SERVIDOR }).decidir(
      vista,
      acoesLegais(estado, 0),
      sorteio(5),
    );
    expect(comando).toEqual({ jogador: 0, tipo: 'responderTroca', aceita: false });
  });
});
