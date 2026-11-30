import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aplicar, criarPartida, pendencias } from '@vivelas/motor';
import type { Estado } from '@vivelas/motor';
import { CONFIG_SALA_PADRAO, validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import { SessaoLocal } from './sessao-local';

const sessoes: SessaoLocal[] = [];
afterEach(() => {
  sessoes.splice(0).forEach((sessao) => sessao.fechar());
  vi.useRealTimers();
});

function preparar(fase: 'troca' | 'descartar') {
  vi.useFakeTimers();
  let estado = criarPartida(
    {
      regras: { id: 'classico', versao: resolverRegrasAtuais('classico').versao, modulos: [] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1, bot: true }, { id: 2, bot: true }],
    },
    { mapa: 17, jogo: 23 },
  );
  estado.fase = 'acoes';
  estado.atual = 1;
  for (const jogador of estado.jogadores) jogador.recursos = { pedra: 8, madeira: 8 };
  if (fase === 'troca') {
    const resultado = aplicar(estado, {
      jogador: 1,
      tipo: 'proporTroca',
      oferta: { madeira: 1 },
      pedido: { pedra: 1 },
    });
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    estado = resultado.estado;
  } else {
    estado.fase = 'descartar';
    estado.modulos.cavalaria.descartes = { 0: 8, 1: 8, 2: 8 };
  }
  const mensagens: MensagemServidor[] = [];
  const sessao = new SessaoLocal(
    { nome: 'Ana', bots: 2, sementes: { mapa: 17, jogo: 23 }, intervaloBotMs: 100 },
    ['Bento', 'Clara'],
    (mensagem) => {
      expect(validarMensagemServidor(mensagem).ok).toBe(true);
      mensagens.push(structuredClone(mensagem));
    },
  );
  sessoes.push(sessao);
  // Fotografia preparada para isolar o agendamento; comandos continuam passando pelo motor.
  const autoridade = sessao as unknown as { estado: Estado };
  autoridade.estado = estado;
  sessao.iniciar();
  return { sessao, autoridade, mensagens };
}

describe('decisões coletivas no aparelho', () => {
  it.each([true, false])(
    'o proponente espera a resposta humana %s e deixa os outros bots responderem',
    async (aceita) => {
      const { sessao, autoridade, mensagens } = preparar('troca');
      await vi.advanceTimersByTimeAsync(1000);
      expect(autoridade.estado.fase).toBe('troca');
      expect(autoridade.estado.modulos.comercio.proposta?.respostas[0]).toBeNull();
      expect(autoridade.estado.modulos.comercio.proposta?.respostas[2]).not.toBeNull();
      sessao.processar({
        v: 1,
        tipo: 'comando',
        id: 'resposta-humana',
        comando: { jogador: 0, tipo: 'responderTroca', aceita },
      });
      expect(mensagens.at(-1)).toMatchObject({ tipo: 'avanco', id: 'resposta-humana' });
      await vi.advanceTimersByTimeAsync(100);
      expect(autoridade.estado.modulos.comercio.proposta).toBeNull();
      expect(mensagens.some((mensagem) => mensagem.tipo === 'recusa')).toBe(false);
    },
  );

  it('mantém o prazo original entre respostas de bots e retomadas, recusando por padrão ao vencer', async () => {
    const { sessao, autoridade, mensagens } = preparar('troca');
    const inicio = mensagens.find((mensagem) => mensagem.tipo === 'bemVindo');
    expect(inicio?.prazos).toEqual([
      {
        jogador: 0,
        tipo: 'responderTroca',
        venceEm: Date.now() + CONFIG_SALA_PADRAO.relogio.trocaMs,
      },
    ]);
    await vi.advanceTimersByTimeAsync(1000);
    sessao.iniciar();
    const retomada = mensagens.filter((mensagem) => mensagem.tipo === 'bemVindo').at(-1)!;
    expect(retomada.prazos).toEqual(inicio?.prazos);
    await vi.advanceTimersByTimeAsync(CONFIG_SALA_PADRAO.relogio.trocaMs - 1001);
    expect(autoridade.estado.modulos.comercio.proposta?.respostas[0]).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(autoridade.estado.modulos.comercio.proposta?.respostas[0]).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(autoridade.estado.modulos.comercio.proposta).toBeNull();
  });

  it('bots descartam apenas a própria mão e aguardam o descarte humano até o prazo', async () => {
    const { autoridade, mensagens } = preparar('descartar');
    await vi.advanceTimersByTimeAsync(1000);
    expect(pendencias(autoridade.estado)).toEqual([{ jogador: 0, tipo: 'descartar' }]);
    expect(autoridade.estado.jogadores[0]?.recursos).toEqual({ pedra: 8, madeira: 8 });
    await vi.advanceTimersByTimeAsync(CONFIG_SALA_PADRAO.relogio.descarteMs - 1000);
    expect(autoridade.estado.fase).toBe('cavalaria');
    expect(
      Object.values(autoridade.estado.jogadores[0]!.recursos).reduce((soma, n) => soma + n, 0),
    ).toBe(8);
    expect(mensagens.some((mensagem) => mensagem.tipo === 'recusa')).toBe(false);
  });
});
