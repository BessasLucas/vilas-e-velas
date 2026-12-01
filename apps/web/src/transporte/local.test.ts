import * as bots from '@vivelas/bots';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarBot } from '@vivelas/bots';
import type { ConfigLocal } from './tipos';
import type { Visao } from '@vivelas/motor';
import { validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import { SessaoLocal } from './sessao-local';
import { gerarPrevia } from '../saguao/previa-geracao';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('autoridade no aparelho', () => {
  it('projeta o mesmo contrato online, sem semente privada nem mão dos rivais', () => {
    const mensagens: MensagemServidor[] = [];
    const sessao = new SessaoLocal(
      { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 23 } },
      ['Bento'],
      (mensagem) => mensagens.push(mensagem),
    );
    sessao.iniciar();
    for (const mensagem of mensagens) expect(validarMensagemServidor(mensagem).ok).toBe(true);
    const inicio = mensagens[0];
    expect(inicio?.tipo).toBe('bemVindo');
    if (inicio?.tipo !== 'bemVindo') throw new Error('fotografiaAusente');
    expect(inicio.visao).not.toHaveProperty('sementeMapa');
    expect(inicio.visao).not.toHaveProperty('rng');
    expect(inicio.visao?.jogadores[0]).toHaveProperty('recursos');
    expect(inicio.visao?.jogadores[1]).not.toHaveProperty('recursos');
    sessao.fechar();
  });

  it('usa a edição atual e conserva o estilo e os níveis independentes dos bots', () => {
    const criar = vi.spyOn(bots, 'criarBot');
    const mensagens: MensagemServidor[] = [];
    const sessao = new SessaoLocal(
      {
        nome: 'Ana',
        bots: 3,
        estilo: 'passagem',
        niveisBots: { 1: 'facil', 2: 'dificil' },
        sementeMapa: 17,
      },
      ['Bento', 'Marina', 'Tomé'],
      (m) => mensagens.push(m),
    );
    sessao.iniciar();
    const inicio = mensagens[0];
    if (inicio?.tipo !== 'bemVindo') throw new Error('fotografiaAusente');
    expect(inicio.visao?.regras.versao).toBe(resolverRegrasAtuais('classico').versao);
    expect(inicio.visao?.mapa.opcoes?.estilo).toBe('passagem');
    expect(inicio.sala.config.mapa.opcoes?.sementeMapa).toBe(17);
    expect(inicio.sala.niveisBotDisponiveis).toEqual(['facil', 'normal', 'dificil']);
    expect(inicio.geografia).toEqual(
      gerarPrevia({ mapa: 'pequeno', estilo: 'passagem', sementeMapa: 17 }),
    );
    expect(inicio.sala.assentos.map((a) => a.nivelBot)).toEqual([
      undefined,
      'facil',
      'dificil',
      'normal',
    ]);
    expect(criar.mock.calls.map(([opcoes]) => opcoes)).toEqual([
      { nivel: 'facil', simulacao: bots.ORCAMENTO_LOCAL },
      { nivel: 'dificil', simulacao: bots.ORCAMENTO_LOCAL },
      { nivel: 'normal', simulacao: bots.ORCAMENTO_LOCAL },
    ]);
    for (const jogador of inicio.visao!.jogadores) expect(jogador).not.toHaveProperty('nivelBot');
    sessao.fechar();
  });

  it('recusa estilo e nível desconhecidos também na criação local', () => {
    const base = { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 23 } };
    for (const config of [
      { ...base, estilo: 'inexistente' },
      { ...base, niveisBots: { 1: 'inexistente' } },
    ]) {
      expect(() => new SessaoLocal(config as ConfigLocal, ['Bento'], () => undefined)).toThrow();
    }
  });

  it('conserva idempotência e rejeita o controle de outro assento', () => {
    const mensagens: MensagemServidor[] = [];
    const sessao = new SessaoLocal(
      { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 23 } },
      ['Bento'],
      (mensagem) => mensagens.push(mensagem),
    );
    sessao.iniciar();
    const comando = {
      v: 1,
      tipo: 'comando',
      id: 'fundacao',
      comando: { jogador: 0, tipo: 'padrao' },
    } as const;
    sessao.processar(comando);
    const primeira = mensagens.at(-1);
    sessao.processar(comando);
    expect(mensagens.at(-1)).toEqual(primeira);
    sessao.processar({ ...comando, id: 'invasao', comando: { jogador: 1, tipo: 'padrao' } });
    expect(mensagens.at(-1)).toMatchObject({ tipo: 'recusa', erro: { codigo: 'jogadorInvalido' } });
    sessao.fechar();
  });

  it('avança os bots até a vitória sem jogar o assento humano', async () => {
    vi.useFakeTimers();
    let atual: Extract<MensagemServidor, { tipo: 'avanco' | 'bemVindo' }> | null = null;
    let geografia: Visao['geografia'] | null = null;
    let fim = false;
    const bot = criarBot();
    const sessao = new SessaoLocal(
      {
        nome: 'Ana',
        bots: 1,
        modulos: ['bando', 'contratos'],
        sementes: { mapa: 17, jogo: 23 },
        intervaloBotMs: 1,
      },
      ['Bento'],
      (mensagem) => {
        if (mensagem.tipo === 'bemVindo') geografia = mensagem.geografia;
        if (mensagem.tipo === 'bemVindo' || mensagem.tipo === 'avanco') atual = mensagem;
        if (mensagem.tipo === 'fim') fim = true;
        if (mensagem.tipo === 'recusa') throw new Error(mensagem.erro.codigo);
      },
    );
    sessao.iniciar();
    const antes = atual as Extract<MensagemServidor, { tipo: 'bemVindo' }> | null;
    // Quem vence o sorteio da ordem começa: o bot joga sozinho só quando é ele.
    const sorteio = antes?.visao?.modulos.preparacao as
      { sorteio?: { primeiro: number } } | undefined;
    await vi.advanceTimersByTimeAsync(10);
    if (sorteio?.sorteio?.primeiro === 1) expect(atual).not.toBe(antes);
    else expect(atual).toBe(antes);
    let passos = 0;
    while (!fim && passos++ < 6000) {
      const fotografia = atual as Extract<MensagemServidor, { tipo: 'avanco' | 'bemVindo' }> | null;
      if (!fotografia?.visao || !geografia) throw new Error('fotografiaAusente');
      if (fotografia.acoes.some((acao) => acao.pagavel !== false && !acao.motivo)) {
        const comando = bot.decidir(
          { ...fotografia.visao, geografia, sementeMapa: 0 },
          fotografia.acoes,
          () => 0.37,
        );
        sessao.processar({ v: 1, tipo: 'comando', id: String(passos), comando });
      }
      await vi.advanceTimersByTimeAsync(1);
    }
    sessao.fechar();
    expect(fim).toBe(true);
  });
});
