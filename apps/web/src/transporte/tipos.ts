import type { Comando, Sementes } from '@vivelas/motor';
import type { AcaoSala, MensagemCliente, MensagemServidor } from '@vivelas/protocolo';

export type EstadoConexao = 'desconectado' | 'conectando' | 'conectado' | 'reconectando';
export type Receber = (mensagem: MensagemServidor) => void;
export interface Transporte {
  conectar(): void;
  enviar(comando: Comando): string;
  enviarSala(acao: AcaoSala): void;
  desistir(): void;
  aoReceber(receber: Receber): () => void;
  aoConexao(receber: (estado: EstadoConexao) => void): () => void;
  fechar(): void;
}

export interface ConfigLocal {
  nome: string;
  mapa?: string;
  modulos?: string[];
  bots?: number;
  /** Sementes explícitas permitem reproduzir uma partida nos testes. */
  sementes?: Sementes;
  intervaloBotMs?: number;
}
export type PedidoWorker =
  | { tipo: 'iniciar'; config: ConfigLocal; nomesBots: readonly string[] }
  | { tipo: 'mensagem'; mensagem: MensagemCliente };
