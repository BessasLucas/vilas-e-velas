import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarBot } from '@vivelas/bots';
import type { Visao } from '@vivelas/motor';
import { validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import { SessaoLocal } from './sessao-local';

afterEach(() => vi.useRealTimers());

describe('autoridade no aparelho', () => {
  it('projeta o mesmo contrato online, sem sementes nem mão dos rivais', () => {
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
    const antes = atual;
    await vi.advanceTimersByTimeAsync(10);
    expect(atual).toBe(antes);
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
