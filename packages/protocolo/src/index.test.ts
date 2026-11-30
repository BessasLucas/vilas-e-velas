import { resolverRegrasAtuais, estilosMapaV1 } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, eventosVisiveis, visao } from '@vivelas/motor';
import { describe, expect, it } from 'vitest';
import {
  CONFIG_SALA_PADRAO,
  MAX_BYTES_MENSAGEM,
  VERSAO_PROTOCOLO,
  jsonValido,
  lerMensagemCliente,
  separarVisao,
  validarAlterarNome,
  validarCriarSala,
  validarMensagemCliente,
  validarMensagemServidor,
  validarNome,
  validarRespostaAlterarNome,
  validarRespostaCriarSala,
  validarRespostaErro,
  validarRespostaEu,
  validarRespostaHistorico,
  validarRespostaSala,
} from './index.js';
import type { MensagemCliente, MensagemServidor, SalaPublica } from './index.js';

const id = '01K00000000000000000000000';
const config = structuredClone(CONFIG_SALA_PADRAO);
const sala: SalaPublica = {
  id,
  codigo: 'ABCD234',
  estado: 'sala',
  anfitriao: id,
  config,
  assentos: [
    {
      assento: 0,
      usuario: id,
      nome: 'Ana',
      cor: '#C53135',
      brasao: 'ancora',
      bot: false,
      desistiu: false,
      faltas: 0,
    },
  ],
  pausada: false,
};
const estado = criarPartida(
  { regras: config.regras, mapa: config.mapa, jogadores: [{ id: 0 }, { id: 1 }] },
  { mapa: 17, jogo: 29 },
);
const projecao = separarVisao(visao(estado, 0));
const bemVindo: MensagemServidor = {
  v: 1,
  tipo: 'bemVindo',
  assento: 0,
  sala,
  ...projecao,
  acoes: acoesLegais(estado, 0),
  prazos: [{ jogador: 0, tipo: 'preparacao', venceEm: 90000 }],
  n: -1,
  eventos: [],
};

function roundTrip<T>(valor: T): unknown {
  return JSON.parse(JSON.stringify(valor)) as unknown;
}

describe('fronteira do protocolo', () => {
  it('valida todas as intenções e recusa campos inesperados', () => {
    const mensagens: MensagemCliente[] = [
      { v: 1, tipo: 'ola', desde: -1 },
      ...(['entrar', 'sair', 'iniciar', 'preencherBots'] as const).map((acao) => ({
        v: VERSAO_PROTOCOLO,
        tipo: 'sala' as const,
        acao,
      })),
      { v: 1, tipo: 'sala', acao: 'preencherBots', nivel: 'facil' },
      { v: 1, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel: 'dificil' },
      { v: 1, tipo: 'sala', acao: 'trocarAssento', assento: 1 },
      { v: 1, tipo: 'sala', acao: 'expulsar', assento: 1 },
      { v: 1, tipo: 'sala', acao: 'trocarCor', cor: '#2463B4' },
      { v: 1, tipo: 'sala', acao: 'configurar', config },
      { v: 1, tipo: 'comando', id: 'cmd-1', comando: { jogador: 0, tipo: 'padrao' } },
      { v: 1, tipo: 'desistir' },
      { v: 1, tipo: 'ping' },
    ];
    for (const mensagem of mensagens) {
      expect(validarMensagemCliente(roundTrip(mensagem))).toEqual({ ok: true, valor: mensagem });
      expect(validarMensagemCliente({ ...mensagem, inesperado: true }).ok).toBe(false);
    }
  });

  it('rejeita versão, profundidade, entradas não JSON e identificadores malformados sem lançar', () => {
    expect(validarMensagemCliente({ v: 2, tipo: 'ping' })).toEqual({
      ok: false,
      erro: { codigo: 'versaoIncompativel' },
    });
    const ciclo: Record<string, unknown> = {};
    ciclo.self = ciclo;
    let profundo: unknown = {};
    for (let i = 0; i < 45; i++) profundo = { filho: profundo };
    for (const invalido of [
      undefined,
      Symbol(),
      () => true,
      NaN,
      Infinity,
      ciclo,
      profundo,
      new Date(),
      {
        get x() {
          throw new Error('naoLer');
        },
      },
    ]) {
      expect(() => validarMensagemCliente(invalido)).not.toThrow();
      expect(jsonValido(invalido)).toBe(false);
    }
    for (const mensagem of [
      { v: 1, tipo: 'ola', desde: -2 },
      { v: 1, tipo: 'ola', desde: 0.5 },
      { v: 1, tipo: 'comando', id: '', comando: { jogador: 0, tipo: 'padrao' } },
      { v: 1, tipo: 'comando', id: 'cmd', comando: { jogador: -1, tipo: 'padrao' } },
      { v: 1, tipo: 'sala', acao: 'trocarCor', cor: '#fff' },
      { v: 1, tipo: 'sala', acao: 'configurar', config: {} },
    ])
      expect(validarMensagemCliente(mensagem).ok).toBe(false);
  });

  it('conta bytes UTF-8 e recusa JSON quebrado ou quadro binário', () => {
    const mensagem = JSON.stringify({
      v: 1,
      tipo: 'comando',
      id: 'cmd',
      comando: { jogador: 0, tipo: 'teste', dado: 'é'.repeat(MAX_BYTES_MENSAGEM / 2) },
    });
    expect(mensagem.length).toBeLessThan(MAX_BYTES_MENSAGEM);
    expect(lerMensagemCliente(mensagem)).toEqual({ ok: false, erro: { codigo: 'mensagemGrande' } });
    expect(lerMensagemCliente('{').ok).toBe(false);
    expect(lerMensagemCliente(new ArrayBuffer(4)).ok).toBe(false);
    expect(lerMensagemCliente('{"v":1,"tipo":"ping"}').ok).toBe(true);
  });

  it('preserva a normalização e o alfabeto dos nomes herdados', () => {
    expect(validarNome('  Joa\u0303o   D’Ávila  ')).toEqual({ ok: true, valor: 'João D’Ávila' });
    expect(validarAlterarNome({ nome: ' Ana ' })).toEqual({ ok: true, valor: { nome: 'Ana' } });
    for (const nome of ['', '...---', 'a'.repeat(15), 'Ana\nSilva', '<Ana>', 'Ana🙂'])
      expect(validarNome(nome).ok).toBe(false);
  });

  it('completa configuração com cópias independentes e valida todos os tempos', () => {
    const resultado = validarCriarSala({ vagas: 2, relogio: { decisaoMs: 1000 } });
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) throw new Error('configuracaoInvalida');
    expect(resultado.valor.relogio).toEqual({ ...config.relogio, decisaoMs: 1000 });
    resultado.valor.regras.modulos.push('bando');
    expect(CONFIG_SALA_PADRAO.regras.modulos).toEqual([]);
    for (const entrada of [
      { relogio: { trocaMs: 0 } },
      { relogio: { abandonoMs: 1 } },
      { relogio: { errado: 100 } },
      { sementes: { jogo: 1 } },
    ])
      expect(validarCriarSala(entrada).ok).toBe(false);
  });

  it('usa regras atuais, sorteia estilo por padrão e valida estilos e níveis conhecidos', () => {
    const padrao = validarCriarSala({});
    expect(padrao.ok && padrao.valor.regras.versao).toBe(resolverRegrasAtuais('classico').versao);
    expect(padrao.ok && padrao.valor.mapa.opcoes?.estilo).toBe('sorteado');
    for (const estilo of ['sorteado', ...Object.keys(estilosMapaV1)]) {
      expect(validarCriarSala({ mapa: { id: 'medio', opcoes: { estilo } } }).ok).toBe(true);
    }
    for (const estilo of ['inexistente', 1, null]) {
      expect(validarCriarSala({ mapa: { id: 'medio', opcoes: { estilo } } }).ok).toBe(false);
    }
    for (const nivel of ['facil', 'normal', 'dificil']) {
      expect(
        validarMensagemCliente({ v: 1, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel }).ok,
      ).toBe(true);
      expect(
        validarRespostaSala({ ...sala, assentos: [{ ...sala.assentos[0], nivelBot: nivel }] }).ok,
      ).toBe(true);
    }
    for (const nivel of ['impossivel', 2, null]) {
      expect(
        validarMensagemCliente({ v: 1, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel }).ok,
      ).toBe(false);
      expect(validarMensagemCliente({ v: 1, tipo: 'sala', acao: 'preencherBots', nivel }).ok).toBe(
        false,
      );
      expect(
        validarRespostaSala({ ...sala, assentos: [{ ...sala.assentos[0], nivelBot: nivel }] }).ok,
      ).toBe(false);
    }
  });

  it('valida todos os retornos HTTP e recusa e-mail ou dados adicionais', () => {
    const usuario = { id, nome: 'Ana' };
    const partida = {
      id,
      codigo: sala.codigo,
      estado: 'sala',
      criadaEm: 0,
      iniciadaEm: null,
      encerradaEm: null,
      vencedor: null,
    };
    expect(validarRespostaEu({ usuario, partidas: [partida] }).ok).toBe(true);
    expect(validarRespostaAlterarNome({ usuario }).ok).toBe(true);
    expect(validarRespostaCriarSala({ id, codigo: sala.codigo }).ok).toBe(true);
    expect(validarRespostaSala(sala).ok).toBe(true);
    expect(validarRespostaHistorico({ partidas: [partida] }).ok).toBe(true);
    expect(validarRespostaErro({ codigo: 'limiteSalas', params: { limite: 5 } }).ok).toBe(true);
    expect(
      validarRespostaEu({ usuario: { ...usuario, email: 'privado@exemplo.test' }, partidas: [] })
        .ok,
    ).toBe(false);
  });

  it('valida projeções reais do motor e todas as respostas WebSocket', () => {
    const resultado = aplicar(estado, { jogador: 0, tipo: 'padrao' });
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    const mensagens: MensagemServidor[] = [
      bemVindo,
      { ...bemVindo, geografia: null, visao: null, acoes: [], prazos: [] },
      { v: 1, tipo: 'sala', sala },
      {
        v: 1,
        tipo: 'avanco',
        n: resultado.estado.proximoEvento - 1,
        eventos: eventosVisiveis(resultado.eventos, 0),
        visao: separarVisao(visao(resultado.estado, 0)).visao,
        acoes: acoesLegais(resultado.estado, 0),
        prazos: [],
        id: 'cmd-1',
      },
      { v: 1, tipo: 'recusa', id: null, erro: { codigo: 'mensagemMalformada' } },
      { v: 1, tipo: 'presenca', assentos: [{ assento: 0, conectado: true, bot: false }] },
      {
        v: 1,
        tipo: 'fim',
        resultado: {
          estado: 'encerrada',
          vencedor: 0,
          jogadores: [{ assento: 0, pontos: 10, resultado: 'vitoria' }],
        },
      },
      { v: 1, tipo: 'pong' },
    ];
    for (const mensagem of mensagens)
      expect(validarMensagemServidor(roundTrip(mensagem)), mensagem.tipo).toEqual({
        ok: true,
        valor: mensagem,
      });
    expect(
      validarMensagemServidor({ ...bemVindo, geografia: { ...projecao.geografia, vertices: [] } })
        .ok,
    ).toBe(false);
    expect(
      validarMensagemServidor({
        ...bemVindo,
        prazos: [{ jogador: 0, tipo: 'preparacao', venceEm: -1 }],
      }).ok,
    ).toBe(false);
  });

  it('remove ambas as sementes e mantém a geografia apenas no bem-vindo', () => {
    expect(projecao.geografia).toEqual(visao(estado, 0).geografia);
    expect(projecao.visao).not.toHaveProperty('geografia');
    expect(projecao.visao).not.toHaveProperty('sementeMapa');
    expect(JSON.stringify(bemVindo)).not.toMatch(/"(?:sementeMapa|sementes|rng|baralho)":/);
    expect(
      validarMensagemServidor({ ...bemVindo, visao: { ...projecao.visao, sementeMapa: 17 } }).ok,
    ).toBe(false);
    expect(
      validarMensagemServidor({
        ...bemVindo,
        visao: { ...projecao.visao, geografia: projecao.geografia },
      }).ok,
    ).toBe(false);
  });
});
