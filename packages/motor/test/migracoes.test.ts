import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

import { acaoPadrao, aplicar, criarPartida, migrar, pendencias, visao } from '../src/index.js';
import { migrarEmCadeia } from '../src/migracoes.js';
import type { Migracao } from '../src/migracoes.js';
import type { Comando, ConfigPartida, Sementes } from '../src/index.js';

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
  it('esquema 3 atual é identidade de valor e devolve dados isolados', () => {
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

  it('migra instantâneo real do motor anterior sem regenerar mapa, RNG, peças ou regras', () => {
    const fixture = JSON.parse(
      readFileSync(new URL('./fixtures/esquema1-cde6551.json', import.meta.url), 'utf8'),
    ) as {
      estado: Record<string, unknown>;
      config: ConfigPartida;
      sementes: Sementes;
      comandos: Comando[];
    };
    const antes = JSON.stringify(fixture.estado);
    const congelar = (valor: unknown): void => {
      if (valor && typeof valor === 'object') {
        Object.values(valor).forEach(congelar);
        Object.freeze(valor);
      }
    };
    congelar(fixture.estado);
    const migrado = migrar(fixture.estado);
    expect(migrado.versaoEsquema).toBe(3);
    expect(migrado.regras.versao).toBe(1);
    expect(migrado.modulos.preparacao.sorteio).toBeNull();
    expect(migrado.geografia).toEqual({
      ...(fixture.estado.geografia as object),
      estilo: 'marAberto',
    });
    expect(migrado.mapa).toEqual({ id: 'medio', opcoes: { estilo: 'marAberto' } });
    for (const campo of [
      'rng',
      'jogadores',
      'construcoes',
      'ligacoes',
      'turno',
      'atual',
      'proximoEvento',
    ] as const)
      expect(migrado[campo]).toEqual(fixture.estado[campo]);
    expect(migrado.modulos.estatisticas.rolagens).toEqual(Array(11).fill(0));
    expect(migrado.modulos.estatisticas.historicoPontos).toEqual([]);
    let repetido = criarPartida(fixture.config, fixture.sementes);
    for (const comando of fixture.comandos) {
      const resultado = aplicar(repetido, comando);
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      repetido = resultado.estado;
    }
    repetido.modulos.estatisticas.rolagens.fill(0);
    repetido.modulos.estatisticas.historicoPontos = [];
    expect(migrado).toEqual(repetido);
    const comando = acaoPadrao(migrado, pendencias(migrado)[0]!.jogador)!;
    expect(aplicar(migrado, comando)).toEqual(aplicar(repetido, comando));
    expect(migrar(migrado)).toEqual(migrado);
    expect(JSON.stringify(fixture.estado)).toBe(antes);
  });

  it('esquema 2 vira 3 sem sorteio: o primeiro assento continua começando', () => {
    const atual = criarPartida(
      {
        regras: { id: 'classico', versao: 2, modulos: ['bando'] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }],
      },
      { mapa: 5, jogo: 9 },
    );
    expect(atual.versaoEsquema).toBe(3);
    expect(atual.modulos.preparacao.sorteio).toBeNull();
    const { sorteio: _sorteio, ...preparacao } = atual.modulos.preparacao;
    void _sorteio;
    const esquema2 = Object.freeze({
      ...atual,
      versaoEsquema: 2,
      modulos: { ...atual.modulos, preparacao },
    });
    const migrado = migrar(esquema2);
    expect(migrado).toEqual(atual);
    expect(esquema2.versaoEsquema).toBe(2);
    expect(() => migrar({ ...atual, modulos: { ...atual.modulos, preparacao } })).toThrow(
      'estadoInvalido',
    );
  });

  it('esquema 3 recusa sorteio onde a edição não sorteia e falta de sorteio onde sorteia', () => {
    const config = (versao: number) => ({
      regras: { id: 'classico', versao, modulos: [] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }],
    });
    const com = criarPartida(config(3), { mapa: 5, jogo: 9 });
    const sem = criarPartida(config(2), { mapa: 5, jogo: 9 });
    expect(migrar(com)).toEqual(com);
    const preparar = (estado: typeof com, sorteio: unknown) => ({
      ...estado,
      modulos: { ...estado.modulos, preparacao: { ...estado.modulos.preparacao, sorteio } },
    });
    expect(() => migrar(preparar(com, null))).toThrow('estadoInvalido');
    expect(() => migrar(preparar(sem, com.modulos.preparacao.sorteio))).toThrow('estadoInvalido');
    expect(() => migrar(preparar(com, { rodadas: [], primeiro: 7 }))).toThrow('estadoInvalido');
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
    [['modulos', 'estatisticas', 'rolagens'], []],
    [['modulos', 'estatisticas', 'rolagens', '0'], -1],
    [['modulos', 'estatisticas', 'historicoPontos'], [[1]]],
    [['modulos', 'estatisticas', 'historicoPontos'], [[1, -1]]],
    [['mapa', 'opcoes', 'estilo'], 'sorteado'],
    [['geografia', 'estilo'], 'inexistente'],
    [['geografia', 'estilo'], 'ilhasIrmas'],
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
