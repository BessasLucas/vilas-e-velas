import { describe, expect, it } from 'vitest';
import type { MensagemServidor } from '@vivelas/protocolo';
import type { Receber, Transporte } from '../transporte/tipos';
import { SessaoLocal } from '../transporte/sessao-local';
import { criarArmazem } from './index';

function preparar() {
  let receber: Receber = () => {};
  const transporte: Transporte = {
    conectar() {},
    fechar() {},
    enviar: () => 'comando-1',
    enviarSala() {},
    desistir() {},
    aoReceber(callback) {
      receber = callback;
      return () => {};
    },
    aoConexao(callback) {
      callback('conectado');
      return () => {};
    },
  };
  const armazem = criarArmazem(transporte);
  armazem.conectar();
  let inicio: Extract<MensagemServidor, { tipo: 'bemVindo' }> | undefined;
  const sessao = new SessaoLocal(
    { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 23 } },
    ['Bento'],
    (mensagem) => {
      if (mensagem.tipo === 'bemVindo') {
        inicio = mensagem;
        receber(mensagem);
      }
    },
  );
  sessao.iniciar();
  sessao.fechar();
  if (!inicio?.visao) throw new Error('fotografiaAusente');
  const avanco = {
    v: 1,
    tipo: 'avanco',
    n: 0,
    eventos: [],
    acoes: [],
    prazos: [],
    visao: inicio.visao,
  } satisfies MensagemServidor;
  return { armazem, receber: (mensagem: MensagemServidor) => receber(mensagem), avanco, inicio };
}

describe('armazém da mesa', () => {
  it('a confirmação da Casa invalida a escolha antiga mesmo sem mudar fase e turno', () => {
    const { armazem, receber, avanco, inicio } = preparar();
    const casa = inicio.acoes[0]!;
    armazem.escolher({ tipo: casa.tipo, acao: casa });
    armazem.enviar({ tipo: casa.tipo, jogador: 0, vertice: casa.alvos!.vertice![0]! });
    // A resposta chega depois do render; antes da correção o efeito recriava esta escolha.
    armazem.escolher({ tipo: casa.tipo, acao: casa });
    const ligacao = { tipo: 'colocarLigacaoInicial', alvos: { aresta: ['a|b'], peca: ['rota'] } };
    receber({ ...avanco, id: 'comando-1', acoes: [ligacao] });
    expect(armazem.getSnapshot().acoes).toEqual([ligacao]);
    expect(armazem.getSnapshot().escolha).toBeNull();
    expect(armazem.getSnapshot().enviando).toBe(false);
  });

  it('uma fotografia recebida invalida o modo de construção que deixou de ser oferecido', () => {
    const { armazem, receber, avanco } = preparar();
    const casa = { tipo: 'construirCasa', alvos: { vertice: ['a'] } };
    receber({ ...avanco, acoes: [casa] });
    armazem.escolher({ tipo: casa.tipo, acao: casa, parametros: { vertice: 'a' } });
    receber({ ...avanco, n: 1, acoes: [{ tipo: 'encerrarTurno' }] });
    expect(armazem.getSnapshot().escolha).toBeNull();
  });

  it('consome a fila de animação em ordem sem remover o histórico', () => {
    const { armazem, receber, avanco } = preparar();
    const eventos = Array.from({ length: 3 }, (_, n) => ({
      n,
      tipo: 'turnoEncerrado' as const,
      autor: 0,
      turno: n,
      dados: { jogador: 0, proximo: 1 },
    }));
    receber({ ...avanco, n: 2, eventos });
    armazem.consumirAnimacoes(1);
    expect(armazem.getSnapshot().animacoes.map((evento) => evento.n)).toEqual([1, 2]);
    expect(armazem.getSnapshot().eventos).toEqual(eventos);
    armazem.consumirAnimacoes();
    expect(armazem.getSnapshot().animacoes).toEqual([]);
    expect(armazem.getSnapshot().eventos).toHaveLength(3);
  });

  it('resume efeitos antigos ao retomar e limita atraso visual sem perder eventos', () => {
    const { armazem, receber, avanco, inicio } = preparar();
    const eventos = Array.from({ length: 100 }, (_, n) => ({
      n,
      tipo: 'turnoEncerrado' as const,
      autor: 0,
      turno: n,
      dados: { jogador: 0, proximo: 1 },
    }));
    receber({ ...inicio, n: 49, eventos: eventos.slice(0, 50) });
    expect(armazem.getSnapshot().eventos).toHaveLength(50);
    expect(armazem.getSnapshot().animacoes.map((evento) => evento.n)).toEqual([
      44, 45, 46, 47, 48, 49,
    ]);
    receber({ ...avanco, n: 99, eventos: eventos.slice(50) });
    expect(armazem.getSnapshot().eventos).toEqual(eventos);
    expect(armazem.getSnapshot().animacoes).toHaveLength(24);
    expect(armazem.getSnapshot().animacoes[0]?.n).toBe(76);
  });

  it.each([
    { tipo: 'roubar', alvos: { vitima: [1] }, parametros: { vitima: 1 } },
    { tipo: 'responderTroca', alvos: { aceita: [false] }, parametros: { aceita: false } },
  ])('prepara a alternativa única de $tipo para confirmação', ({ tipo, alvos, parametros }) => {
    const { armazem, receber, avanco } = preparar();
    const acao = { tipo, alvos };
    receber({ ...avanco, acoes: [acao] });
    expect(armazem.getSnapshot().escolha?.parametros).toEqual(parametros);
    armazem.escolher(null);
    expect(armazem.getSnapshot().escolha?.parametros).toEqual(parametros);
  });

  it('conserva o descarte em edição enquanto outro jogador resolve sua própria decisão', () => {
    const { armazem, receber, avanco } = preparar();
    const acao = { tipo: 'descartar', limites: { quantidade: 2, maximos: { madeira: 4 } } };
    receber({ ...avanco, acoes: [acao] });
    armazem.escolher({ tipo: acao.tipo, acao, parametros: { recursos: { madeira: 1 } } });
    receber({ ...avanco, n: 1, acoes: [acao] });
    expect(armazem.getSnapshot().escolha?.parametros).toEqual({ recursos: { madeira: 1 } });
    receber({ ...avanco, n: 2, id: 'descarte-confirmado', acoes: [acao] });
    expect(armazem.getSnapshot().escolha?.parametros).toBeUndefined();
  });

  it.each([
    'descartar',
    'moverCavalaria',
    'roubar',
    'escolherRecurso',
    'responderTroca',
    'ativarTerreno',
  ])('%s substitui um modo de construção antes do toque', (tipo) => {
    const { armazem, receber, avanco } = preparar();
    armazem.escolher({ tipo: 'construirCasa', parametros: { vertice: '1_1' } });
    receber({ ...avanco, acoes: [{ tipo }] });
    expect(armazem.getSnapshot().escolha).toEqual({ tipo, acao: { tipo } });
    armazem.escolher({ tipo: 'construirCasa' });
    expect(armazem.getSnapshot().escolha?.tipo).toBe(tipo);
  });

  it('confirmações repetidas não narram duas vezes nem retrocedem a visão', () => {
    const { armazem, receber, avanco } = preparar();
    const evento = {
      n: 2,
      tipo: 'turnoEncerrado',
      autor: 0,
      turno: 1,
      dados: { jogador: 0, proximo: 1 },
    } as const;
    receber({ ...avanco, n: 2, eventos: [evento], visao: { ...avanco.visao, turno: 1 } });
    receber({ ...avanco, n: 2, eventos: [evento], visao: { ...avanco.visao, turno: 1 } });
    receber({ ...avanco, id: 'antigo', n: 1 });
    expect(armazem.getSnapshot().eventos).toHaveLength(1);
    expect(armazem.getSnapshot().animacoes).toHaveLength(1);
    expect(armazem.getSnapshot().visao?.turno).toBe(1);
  });

  it('fechar uma sessão limpa a mesa e bloqueia duplo envio até confirmação', () => {
    const { armazem, receber, avanco } = preparar();
    expect(armazem.enviar({ jogador: 0, tipo: 'padrao' })).toBe('comando-1');
    expect(armazem.enviar({ jogador: 0, tipo: 'padrao' })).toBeNull();
    receber({ ...avanco, id: 'comando-1' });
    expect(armazem.getSnapshot().enviando).toBe(false);
    armazem.fechar();
    expect(armazem.getSnapshot().visao).toBeNull();
    expect(armazem.getSnapshot().eventos).toEqual([]);
  });

  it('uma sala de espera recebida elimina qualquer mesa anterior', () => {
    const { armazem, receber, inicio } = preparar();
    receber({
      ...inicio,
      sala: { ...inicio.sala, estado: 'sala' },
      visao: null,
      geografia: null,
      acoes: [],
    });
    expect(armazem.getSnapshot().visao).toBeNull();
    expect(armazem.getSnapshot().geografia).toBeNull();
  });
});
