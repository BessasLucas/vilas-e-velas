import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MensagemServidor } from '@vivelas/protocolo';
import { SessaoLocal } from './sessao-local';
import { TransporteOnline } from './online';

class SocketFalso {
  static OPEN = 1;
  static instancias: SocketFalso[] = [];
  readyState = 0;
  enviadas: string[] = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((evento: { data: string }) => void) | null = null;
  constructor(readonly url: URL) {
    SocketFalso.instancias.push(this);
  }
  send(mensagem: string) {
    this.enviadas.push(mensagem);
  }
  close() {
    this.readyState = 3;
    this.onclose?.();
  }
  abrir() {
    this.readyState = 1;
    this.onopen?.();
  }
  receber(mensagem: unknown) {
    this.onmessage?.({ data: JSON.stringify(mensagem) });
  }
}

function fotografia() {
  let inicio: Extract<MensagemServidor, { tipo: 'bemVindo' }> | null = null;
  const sessao = new SessaoLocal(
    { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 23 } },
    ['Bento'],
    (mensagem) => {
      if (mensagem.tipo === 'bemVindo') inicio = mensagem;
    },
  );
  sessao.iniciar();
  sessao.fechar();
  return inicio!;
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  SocketFalso.instancias = [];
});

describe('reconexão do transporte online', () => {
  it('retoma desde o último evento e reenvia uma intenção com o mesmo id só após bemVindo', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('WebSocket', SocketFalso);
    const transporte = new TransporteOnline({ partidaId: 'mesa', origem: 'http://localhost:5173' });
    const recebidas: MensagemServidor[] = [];
    transporte.aoReceber((mensagem) => recebidas.push(mensagem));
    transporte.conectar();
    const primeiro = SocketFalso.instancias[0]!;
    primeiro.abrir();
    const inicio = fotografia();
    primeiro.receber(inicio);
    const id = transporte.enviar({ jogador: 0, tipo: 'padrao' });
    const original = primeiro.enviadas.at(-1);
    primeiro.receber({ ...inicio, n: 4 });
    primeiro.close();
    await vi.advanceTimersByTimeAsync(500);
    const segundo = SocketFalso.instancias[1]!;
    segundo.abrir();
    expect(segundo.enviadas.map((texto) => JSON.parse(texto) as unknown)).toEqual([
      { v: 1, tipo: 'ola', desde: 4 },
    ]);
    segundo.receber({ ...inicio, n: 4 });
    expect(segundo.enviadas.at(-1)).toBe(original);
    segundo.receber({
      v: 1,
      tipo: 'avanco',
      id,
      n: 5,
      visao: inicio.visao,
      acoes: inicio.acoes,
      eventos: [],
      prazos: [],
    });
    segundo.close();
    await vi.advanceTimersByTimeAsync(500);
    const terceiro = SocketFalso.instancias[2]!;
    terceiro.abrir();
    terceiro.receber({ ...inicio, n: 5 });
    expect(terceiro.enviadas).toHaveLength(1);
    expect(recebidas.at(-1)?.tipo).toBe('bemVindo');
    transporte.fechar();
  });

  it('rejeita quadros malformados antes de atualizar a mesa', () => {
    vi.stubGlobal('WebSocket', SocketFalso);
    const transporte = new TransporteOnline({ partidaId: 'mesa', origem: 'http://localhost:5173' });
    const recebidas: MensagemServidor[] = [];
    transporte.aoReceber((mensagem) => recebidas.push(mensagem));
    transporte.conectar();
    const socket = SocketFalso.instancias[0]!;
    socket.abrir();
    socket.receber({ v: 1, tipo: 'avanco', visao: { segredo: true } });
    expect(recebidas).toHaveLength(1);
    expect(recebidas[0]?.tipo).toBe('recusa');
    transporte.fechar();
  });
});
