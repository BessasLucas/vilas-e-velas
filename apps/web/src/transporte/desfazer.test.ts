import { afterEach, describe, expect, it } from 'vitest';
import { acoesLegais, aplicar } from '@vivelas/motor';
import type { Comando, Estado, Evento } from '@vivelas/motor';
import type { MensagemServidor } from '@vivelas/protocolo';
import { criarCenario } from '../../test/cenarios';
import { criarArmazem } from '../armazem';
import { SessaoLocal } from './sessao-local';
import { TransporteLocal } from './local';
import { TransporteOnline } from './online';
import type { AtualizacaoLocal } from './tipos';
import { construcaoDesfazivel } from './desfazer';

const sessoes: SessaoLocal[] = [];
afterEach(() => sessoes.splice(0).forEach((s) => s.fechar()));

function comandoPara(estado: Estado, tipo: string): Comando {
  const acao = acoesLegais(estado, 0).find((a) => a.tipo === tipo && a.pagavel !== false);
  if (!acao) throw new Error(`Ação ausente: ${tipo}`);
  return {
    jogador: 0,
    tipo,
    ...Object.fromEntries(Object.entries(acao.alvos ?? {}).map(([k, v]) => [k, v[0]!])),
  };
}
function preparar(tipo = 'construirLigacao') {
  let estado = criarCenario('acoes').estado;
  estado.jogadores[0]!.recursos = { madeira: 100, pedra: 100, barro: 100, feno: 100, ovelha: 100 };
  if (tipo === 'fortificar') {
    const resultado = aplicar(estado, comandoPara(estado, 'evoluir'));
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    estado = resultado.estado;
  }
  for (
    let passo = 0;
    tipo === 'construirCasa' && !acoesLegais(estado, 0).some((a) => a.tipo === tipo) && passo < 30;
    passo++
  ) {
    const resultado = aplicar(estado, comandoPara(estado, 'construirLigacao'));
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    estado = resultado.estado;
  }
  const mensagens: MensagemServidor[] = [];
  const locais: AtualizacaoLocal[] = [];
  const sessao = new SessaoLocal(
    { nome: 'Ana', bots: 2, sementes: { mapa: 17, jogo: 29 }, intervaloBotMs: 60000 },
    ['Bento', 'Clara'],
    (m) => mensagens.push(m),
    (a) => locais.push(a),
  );
  sessoes.push(sessao);
  const autoridade = sessao as unknown as { estado: Estado };
  autoridade.estado = estado;
  sessao.iniciar();
  return { sessao, autoridade, mensagens, locais, estado, comando: comandoPara(estado, tipo) };
}

describe('desfazer somente a última construção no aparelho', () => {
  it.each(['construirCasa', 'evoluir', 'fortificar', 'construirLigacao', 'recrutar'])(
    'restaura estado completo, custo e eventos de %s',
    (tipo) => {
      const { sessao, autoridade, locais, estado, comando } = preparar(tipo);
      sessao.processar({ v: 1, tipo: 'comando', id: 'construcao', comando });
      expect(locais.at(-1)).toEqual({ tipo: 'desfazerDisponivel', disponivel: true });
      expect(autoridade.estado).not.toEqual(estado);
      sessao.desfazer();
      expect(autoridade.estado).toEqual(estado);
      const restauracao = locais.find((m) => m.tipo === 'restaurarLocal');
      expect(restauracao?.tipo === 'restaurarLocal' && restauracao.fotografia.eventos).toEqual([]);
      expect(locais.at(-1)).toEqual({ tipo: 'desfazerDisponivel', disponivel: false });
      const quantidade = locais.length;
      sessao.desfazer();
      expect(locais).toHaveLength(quantidade);
    },
  );

  it.each(['comprarCarta', 'encerrarTurno', 'comandoInexistente'])(
    'perde o instantâneo ao tentar outra ação: %s',
    (tipo) => {
      const { sessao, autoridade, locais, comando } = preparar();
      sessao.processar({ v: 1, tipo: 'comando', id: 'obra', comando });
      sessao.processar({ v: 1, tipo: 'comando', id: 'outra', comando: { jogador: 0, tipo } });
      const depois = structuredClone(autoridade.estado);
      sessao.desfazer();
      expect(autoridade.estado).toEqual(depois);
      expect(locais.filter((m) => m.tipo === 'restaurarLocal')).toHaveLength(0);
    },
  );

  it('não oferece desfazer da construção que encerra e revela os pontos ocultos', () => {
    const { sessao, autoridade, locais, comando } = preparar('evoluir');
    autoridade.estado.modulos.contratos!.jogadores[0]!.pontos = 30;
    sessao.processar({ v: 1, tipo: 'comando', id: 'vitoria', comando });
    expect(autoridade.estado.fase).toBe('fim');
    expect(locais.at(-1)).toEqual({ tipo: 'desfazerDisponivel', disponivel: false });
  });

  it('nega qualquer construção com sorteio, carta nova, fato privado ou revelação adicional', () => {
    const { estado, comando } = preparar();
    const resultado = aplicar(estado, comando);
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    expect(construcaoDesfazivel(estado, resultado.estado, comando, resultado.eventos)).toBe(true);
    const sorteado = structuredClone(resultado.estado);
    sorteado.rng.estado++;
    expect(construcaoDesfazivel(estado, sorteado, comando, resultado.eventos)).toBe(false);
    const revelado = structuredClone(resultado.estado);
    revelado.jogadores[0]!.cartas.push({ tipo: 'reliquia', turno: estado.turno });
    expect(construcaoDesfazivel(estado, revelado, comando, resultado.eventos)).toBe(false);
    const privado = structuredClone(resultado.eventos);
    privado[0]!.visivel = [0];
    expect(construcaoDesfazivel(estado, resultado.estado, comando, privado)).toBe(false);
    const evento: Evento = {
      n: 999,
      turno: estado.turno,
      autor: 0,
      tipo: 'cartaConcedida',
      visivel: [0],
      dados: { jogador: 0, carta: 'reliquia', origem: 'bando' },
    };
    expect(
      construcaoDesfazivel(estado, resultado.estado, comando, [...resultado.eventos, evento]),
    ).toBe(false);
  });

  it('restaura cursor e diário pela porta assíncrona e bloqueia envio durante o desfazer', async () => {
    const { sessao, autoridade, comando } = preparar();
    sessao.fechar();
    let real: SessaoLocal;
    const transporte = new TransporteLocal({ nome: 'Ana', bots: 2 }, () => {
      const porta = {
        onmessage: null,
        onerror: null,
        postMessage(pedido: import('./tipos').PedidoWorker) {
          queueMicrotask(() => {
            if (pedido.tipo === 'iniciar') {
              real = new SessaoLocal(
                pedido.config,
                pedido.nomesBots,
                (m) => porta.onmessage?.({ data: m } as MessageEvent),
                (a) => porta.onmessage?.({ data: a } as MessageEvent),
              );
              sessoes.push(real);
              (real as unknown as { estado: Estado }).estado = autoridade.estado;
              real.iniciar();
            } else if (pedido.tipo === 'desfazer') real.desfazer();
            else real.processar(pedido.mensagem);
          });
        },
        terminate() {
          real.fechar();
        },
      } as import('./local').PortaWorkerLocal;
      return porta;
    });
    const armazem = criarArmazem(transporte);
    armazem.conectar();
    await Promise.resolve();
    const antes = armazem.getSnapshot();
    armazem.enviar(comando);
    await Promise.resolve();
    expect(armazem.getSnapshot().podeDesfazer).toBe(true);
    expect(armazem.getSnapshot().n).toBeGreaterThan(antes.n);
    armazem.desfazer();
    expect(armazem.getSnapshot().enviando).toBe(true);
    expect(armazem.enviar({ jogador: 0, tipo: 'encerrarTurno' })).toBeNull();
    await Promise.resolve();
    expect(armazem.getSnapshot()).toMatchObject({
      visao: antes.visao,
      n: antes.n,
      eventos: [],
      animacoes: [],
      podeDesfazer: false,
      enviando: false,
    });
    armazem.enviar(comando);
    await Promise.resolve();
    expect(armazem.getSnapshot().erro).toBeNull();
    expect(armazem.getSnapshot().eventos.length).toBeGreaterThan(0);
    armazem.fechar();
  });

  it('não tem comando nem canal de desfazer no transporte online', () => {
    const transporte = new TransporteOnline({ partidaId: '01K00000000000000000000001' });
    expect('desfazer' in transporte).toBe(false);
    expect('aoAtualizarLocal' in transporte).toBe(false);
  });
});
