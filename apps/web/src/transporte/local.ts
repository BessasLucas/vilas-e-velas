import type { MensagemCliente, MensagemServidor } from '@vivelas/protocolo';
import { nomesBots } from '../textos';
import { TransporteBase } from './base';
import type { ConfigLocal, PedidoWorker } from './tipos';

/** Porta mínima; os testes conectam a sessão real sem precisar abrir um Worker. */
export interface PortaWorkerLocal {
  onmessage: ((evento: MessageEvent<MensagemServidor>) => void) | null;
  onerror: ((evento: ErrorEvent) => void) | null;
  postMessage(pedido: PedidoWorker): void;
  terminate(): void;
}

export class TransporteLocal extends TransporteBase {
  private worker: PortaWorkerLocal | null = null;

  constructor(
    private readonly config: ConfigLocal,
    private readonly criarWorker: () => PortaWorkerLocal = () =>
      new Worker(new URL('./local.worker.ts', import.meta.url), { type: 'module' }),
  ) {
    super();
  }

  conectar(): void {
    if (this.worker) return;
    this.mudarConexao('conectando');
    this.worker = this.criarWorker();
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
