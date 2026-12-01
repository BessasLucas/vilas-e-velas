import type { EstiloMapa } from '@vivelas/conteudo';
import type { Comando, Sementes } from '@vivelas/motor';
import type { AcaoSala, MensagemCliente, MensagemServidor, NivelBot } from '@vivelas/protocolo';

export type EstadoConexao = 'desconectado' | 'conectando' | 'conectado' | 'reconectando';
export type Receber = (mensagem: MensagemServidor) => void;
/** Canal exclusivo do aparelho; nunca é serializado pelo transporte online. */
export type AtualizacaoLocal =
  | { tipo: 'desfazerDisponivel'; disponivel: boolean }
  | { tipo: 'restaurarLocal'; fotografia: Extract<MensagemServidor, { tipo: 'bemVindo' }> };
export type RespostaWorker = MensagemServidor | AtualizacaoLocal;
export interface Transporte {
  conectar(): void;
  enviar(comando: Comando): string;
  enviarSala(acao: AcaoSala): void;
  desistir(): void;
  aoReceber(receber: Receber): () => void;
  aoConexao(receber: (estado: EstadoConexao) => void): () => void;
  fechar(): void;
  desfazer?(): void;
  aoAtualizarLocal?(receber: (atualizacao: AtualizacaoLocal) => void): () => void;
}

export interface ConfigLocal {
  nome: string;
  mapa?: string;
  estilo?: EstiloMapa | 'sorteado';
  /** Nível indexado pelo assento, a partir de 1; ausentes usam normal. */
  niveisBots?: Partial<Record<number, NivelBot>>;
  modulos?: string[];
  bots?: number;
  /** Sementes explícitas permitem reproduzir uma partida nos testes. */
  sementes?: Sementes;
  /** Código público escolhido na preparação; a sorte do jogo continua independente. */
  sementeMapa?: number;
  intervaloBotMs?: number;
}
export type PedidoWorker =
  | { tipo: 'iniciar'; config: ConfigLocal; nomesBots: readonly string[] }
  | { tipo: 'desfazer' }
  | { tipo: 'mensagem'; mensagem: MensagemCliente };
