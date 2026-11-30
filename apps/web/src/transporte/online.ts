import { validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemCliente } from '@vivelas/protocolo';
import { TransporteBase } from './base';

export interface ConfigOnline {
  partidaId: string;
  identidadeDev?: string;
  origem?: string;
}

export class TransporteOnline extends TransporteBase {
  private socket: WebSocket | null = null;
  private encerrado = true;
  private pronto = false;
  private desde = -1;
  private tentativa = 0;
  private reconexao: ReturnType<typeof setTimeout> | null = null;
  private pulso: ReturnType<typeof setInterval> | null = null;
  private ultimoRecebimento = 0;
  private pendentes = new Map<string, Extract<MensagemCliente, { tipo: 'comando' }>>();
  private fila: MensagemCliente[] = [];
  private aoFicarOffline = () => this.socket?.close();
  private aoFicarOnline = () => {
    if (this.encerrado || this.socket) return;
    if (this.reconexao !== null) clearTimeout(this.reconexao);
    this.reconexao = null;
    this.abrir();
  };

  constructor(private readonly config: ConfigOnline) {
    super();
  }

  conectar(): void {
    if (!this.encerrado) return;
    this.encerrado = false;
    globalThis.addEventListener?.('offline', this.aoFicarOffline);
    globalThis.addEventListener?.('online', this.aoFicarOnline);
    this.abrir();
  }

  private abrir(): void {
    if (this.encerrado) return;
    this.pronto = false;
    this.mudarConexao(this.tentativa > 0 ? 'reconectando' : 'conectando');
    const url = new URL(
      `/api/partidas/${encodeURIComponent(this.config.partidaId)}/ws`,
      this.config.origem ?? location.origin,
    );
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    if (import.meta.env.DEV && this.config.identidadeDev)
      url.searchParams.set('dev_usuario', this.config.identidadeDev);
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () => {
      if (socket !== this.socket) return;
      this.ultimoRecebimento = Date.now();
      socket.send(JSON.stringify({ v: 1, tipo: 'ola', desde: this.desde }));
      this.pulso = setInterval(() => {
        if (Date.now() - this.ultimoRecebimento > 45_000) socket.close();
        else if (socket.readyState === WebSocket.OPEN)
          socket.send(JSON.stringify({ v: 1, tipo: 'ping' }));
      }, 15_000);
    };
    socket.onmessage = (evento) => {
      if (socket !== this.socket) return;
      let entrada: unknown;
      try {
        entrada = JSON.parse(String(evento.data));
      } catch {
        this.publicar({ v: 1, tipo: 'recusa', id: null, erro: { codigo: 'mensagemInvalida' } });
        return;
      }
      const validado = validarMensagemServidor(entrada);
      if (!validado.ok) {
        this.publicar({ v: 1, tipo: 'recusa', id: null, erro: validado.erro });
        return;
      }
      const mensagem = validado.valor;
      this.ultimoRecebimento = Date.now();
      if (mensagem.tipo === 'avanco' || mensagem.tipo === 'bemVindo')
        this.desde = Math.max(this.desde, mensagem.n);
      if ((mensagem.tipo === 'avanco' || mensagem.tipo === 'recusa') && mensagem.id)
        this.pendentes.delete(mensagem.id);
      if (mensagem.tipo === 'bemVindo') {
        this.pronto = true;
        this.tentativa = 0;
        this.mudarConexao('conectado');
      }
      this.publicar(mensagem);
      if (mensagem.tipo === 'bemVindo') {
        // O mesmo id atravessa todas as tentativas; o servidor decide se já o aplicou.
        for (const pendente of this.pendentes.values()) socket.send(JSON.stringify(pendente));
        for (const pendente of this.fila.splice(0)) socket.send(JSON.stringify(pendente));
      }
    };
    socket.onerror = () => socket.close();
    socket.onclose = () => {
      if (socket !== this.socket) return;
      this.pronto = false;
      this.socket = null;
      if (this.pulso !== null) clearInterval(this.pulso);
      this.pulso = null;
      if (this.encerrado) return;
      this.mudarConexao('reconectando');
      const intervalo = Math.min(500 * 2 ** this.tentativa++, 8_000);
      this.reconexao = setTimeout(() => this.abrir(), intervalo);
    };
  }

  protected transmitir(mensagem: MensagemCliente): void {
    if (mensagem.tipo === 'comando') this.pendentes.set(mensagem.id, mensagem);
    else if (!this.pronto) this.fila.push(mensagem);
    if (this.pronto && this.socket?.readyState === WebSocket.OPEN)
      this.socket.send(JSON.stringify(mensagem));
  }

  fechar(): void {
    this.encerrado = true;
    this.pronto = false;
    globalThis.removeEventListener?.('offline', this.aoFicarOffline);
    globalThis.removeEventListener?.('online', this.aoFicarOnline);
    if (this.reconexao !== null) clearTimeout(this.reconexao);
    if (this.pulso !== null) clearInterval(this.pulso);
    this.reconexao = null;
    this.pulso = null;
    this.socket?.close();
    this.socket = null;
    this.pendentes.clear();
    this.fila = [];
    this.mudarConexao('desconectado');
  }
}
