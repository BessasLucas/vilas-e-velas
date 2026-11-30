import { describe, expect, it } from 'vitest';

import { acaoPadrao, aplicar, criarPartida, migrar, pendencias, visao } from '../src/index.js';
import { migrarEmCadeia } from '../src/migracoes.js';
import type { Migracao } from '../src/migracoes.js';

const etapas: Migracao[] = [
  {
    de: 1,
    para: 2,
    transformar: (estado) => ({ ...estado, versaoEsquema: 2, contador: Number(estado.total) }),
  },
  {
    de: 2,
    para: 3,
    transformar: (estado) => ({ versaoEsquema: 3, dados: { quantidade: estado.contador } }),
  },
];

describe('migrações de esquema', () => {
  it('versão 1 atual é identidade de valor e devolve dados isolados', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 1, jogo: 2 },
    );
    const resultado = migrar(estado);
    expect(resultado).toEqual(estado);
    expect(resultado).not.toBe(estado);
    resultado.rng.estado = 35;
    expect(resultado.rng).not.toEqual(estado.rng);
  });

  it('exemplo fictício aplica 1 → 2 → 3 em ordem e preserva a entrada', () => {
    const antiga = Object.freeze({ versaoEsquema: 1, total: 7 });
    expect(migrarEmCadeia(antiga, 3, etapas)).toEqual({
      versaoEsquema: 3,
      dados: { quantidade: 7 },
    });
    expect(antiga).toEqual({ versaoEsquema: 1, total: 7 });
    expect(migrarEmCadeia({ versaoEsquema: 2, contador: 9 }, 3, etapas)).toEqual({
      versaoEsquema: 3,
      dados: { quantidade: 9 },
    });
  });

  it('recusa lacunas, ambiguidades, retrocessos e migração que não avança a versão', () => {
    expect(() => migrarEmCadeia({ versaoEsquema: 1, total: 7 }, 3, [etapas[0]!])).toThrow(
      'migracaoAusenteOuAmbigua',
    );
    expect(() => migrarEmCadeia({ versaoEsquema: 1 }, 2, [etapas[0]!, etapas[0]!])).toThrow(
      'migracaoAusenteOuAmbigua',
    );
    expect(() => migrarEmCadeia({ versaoEsquema: 3 }, 2, etapas)).toThrow('versaoEsquemaInvalida');
    expect(() =>
      migrarEmCadeia({ versaoEsquema: 1 }, 2, [
        { de: 1, para: 2, transformar: (estado) => estado },
      ]),
    ).toThrow('migracaoNaoAvancou');
    for (const entrada of [
      null,
      [],
      3,
      'salvo',
      {},
      { versaoEsquema: 0 },
      { versaoEsquema: 1.5 },
      { versaoEsquema: 99 },
      { versaoEsquema: 1, regras: true, mapa: true, jogadores: [], modulos: true, rng: true },
    ]) {
      expect(() => migrar(entrada)).toThrow();
    }
  });
});

function estadoValido() {
  return criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: ['bando', 'contratos'] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 9 }, { id: 73 }],
    },
    { mapa: 1, jogo: 2 },
  );
}
function definir(entrada: unknown, caminho: string[], valor: unknown): void {
  let objeto = entrada as Record<string, unknown>;
  for (const chave of caminho.slice(0, -1)) objeto = objeto[chave] as Record<string, unknown>;
  objeto[caminho[caminho.length - 1]!] = valor;
}

describe('validação do instantâneo antes da migração', () => {
  const invalidos: [string[], unknown][] = [
    [['fase'], 'inexistente'],
    [['jogadores'], [{}]],
    [['rng', 'estado'], -3],
    [['rng', 'estado'], 0x100000000],
    [['jogadores', '0', 'recursos', 'pedra'], -1],
    [['jogadores', '0', 'recursos', 'madeira'], 1.5],
    [['jogadores', '0', 'recursos', 'inexistente'], 1],
    [['jogadores', '0', 'tecnologias'], ['inexistente']],
    [['jogadores', '0', 'cartas'], [{ tipo: 'inexistente', turno: 0 }]],
    [['jogadores', '1', 'id'], 9],
    [['atual'], 999],
    [['vencedor'], 999],
    [['turno'], -1],
    [['proximoEvento'], 1.5],
    [['sementeMapa'], -1],
    [['construcoes'], { desconhecido: { dono: 9, nivel: 1 } }],
    [['ligacoes'], { desconhecida: { dono: 9, peca: 'rota' } }],
    [['geografia', 'formato'], 'grande'],
    [['geografia', 'terrenos', '0', '3'], 'inexistente'],
    [['geografia', 'terrenos', '0', '0'], 999],
    [['geografia', 'entrepostos', '0', '1'], 'desconhecido'],
    [['modulos', 'preparacao'], {}],
    [
      ['modulos', 'producao', 'dados'],
      [1, 'dois'],
    ],
    [['modulos', 'cavalaria', 'descartes'], { 999: 1 }],
    [['modulos', 'cavalaria', 'alvosRoubo'], [999]],
    [['modulos', 'construcao', 'barcoMovido'], 'sim'],
    [['modulos', 'cartas', 'baralho'], ['inexistente']],
    [['modulos', 'estatisticas', 'jogadores'], {}],
    [
      ['modulos', 'bando', 'sentinelas'],
      { desconhecido: { dono: 9, nivel: 1, ativa: false, turno: 0, promovida: 0 } },
    ],
    [['modulos', 'contratos', 'abertos', '0', 'premio', 'ouro'], -1],
    [['modulos', 'contratos', 'jogadores'], {}],
    [
      ['modulos', 'comercio', 'proposta'],
      { de: 9, oferta: { madeira: 1 }, pedido: { pedra: 1 }, respostas: { 9: null } },
    ],
  ];
  it.each(invalidos)('recusa a corrupção em %j', (caminho, valor) => {
    const estado = estadoValido();
    definir(estado, caminho, valor);
    expect(() => migrar(estado)).toThrow('estadoInvalido');
  });
  it('recusa construção em vértice de mar aberto que não tem referência de ilha', () => {
    const estado = estadoValido();
    const mar = Object.values(visao(estado, null).geografia.vertices).find(
      (v) => !v.terrenos.length,
    )!;
    estado.construcoes[mar.id] = { dono: 9, nivel: 1 };
    expect(() => migrar(estado)).toThrow('estadoInvalido');
  });
  it('mantém identidade e consultas utilizáveis nos estados alcançados com todas as expansões', () => {
    let estado = estadoValido();
    for (let i = 0; i < 80; i++) {
      const migrado = migrar(estado);
      expect(migrado).toEqual(estado);
      expect(migrado).not.toBe(estado);
      expect(() => visao(migrado, null)).not.toThrow();
      const pendente = pendencias(migrado)[0]!;
      const resultado = aplicar(migrado, acaoPadrao(migrado, pendente.jogador)!);
      expect(resultado.ok).toBe(true);
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      estado = resultado.estado;
    }
  });
  it('não transforma undefined e NaN em valores aparentemente válidos ao serializar', () => {
    for (const valor of [undefined, NaN, Infinity, 1n, () => 1]) {
      const estado = estadoValido();
      definir(estado, ['extra'], valor);
      expect(() => migrar(estado)).toThrow('estadoInvalido');
    }
  });
  it('rejeita ciclos e acessores sem executá-los nem expor a exceção deles', () => {
    const ciclico = estadoValido();
    definir(ciclico, ['extra'], ciclico);
    expect(() => migrar(ciclico)).toThrow('estadoInvalido');
    const acessor = estadoValido();
    let leituras = 0;
    Object.defineProperty(acessor, 'extra', {
      enumerable: true,
      get() {
        leituras++;
        throw new Error('excecaoDoAcessor');
      },
    });
    expect(() => migrar(acessor)).toThrow('estadoInvalido');
    expect(leituras).toBe(0);
  });
  it('a corrente fictícia também rejeita dados não JSON antes e depois de cada etapa', () => {
    expect(() => migrarEmCadeia({ versaoEsquema: 1, total: undefined }, 3, etapas)).toThrow(
      'estadoInvalido',
    );
    expect(() =>
      migrarEmCadeia({ versaoEsquema: 1 }, 2, [
        { de: 1, para: 2, transformar: () => ({ versaoEsquema: 2, valor: NaN }) },
      ]),
    ).toThrow('estadoInvalido');
  });
});
