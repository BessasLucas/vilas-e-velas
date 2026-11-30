import type { MensagemCliente, MensagemServidor } from '@vivelas/protocolo';
import { nomesBots } from '../textos';
import { TransporteBase } from './base';
import type { ConfigLocal, PedidoWorker } from './tipos';

export class TransporteLocal extends TransporteBase {
  private worker: Worker | null = null;

  constructor(private readonly config: ConfigLocal) {
    super();
  }

  conectar(): void {
    if (this.worker) return;
    this.mudarConexao('conectando');
    this.worker = new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (evento: MessageEvent<MensagemServidor>) => {
      if (evento.data.tipo === 'bemVindo') this.mudarConexao('conectado');
      this.publicar(evento.data);
    };
    this.worker.onerror = () => {
      this.mudarConexao('desconectado');
      this.publicar({ v: 1, tipo: 'recusa', id: null, erro: { codigo: 'erroInterno' } });
    };
    const pedido: PedidoWorker = { tipo: 'iniciar', config: this.config, nomesBots };
    this.worker.postMessage(pedido);
  }

  protected transmitir(mensagem: MensagemCliente): void {
    const pedido: PedidoWorker = { tipo: 'mensagem', mensagem };
    this.worker?.postMessage(pedido);
  }

  fechar(): void {
    this.worker?.terminate();
    this.worker = null;
    this.mudarConexao('desconectado');
  }
}
