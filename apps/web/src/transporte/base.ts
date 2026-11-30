import type { AcaoSala, MensagemCliente, MensagemServidor } from '@vivelas/protocolo';
import type { Comando } from '@vivelas/motor';
import type { EstadoConexao, Receber, Transporte } from './tipos';

export abstract class TransporteBase implements Transporte {
  private ouvintes = new Set<Receber>();
  private ouvintesConexao = new Set<(estado: EstadoConexao) => void>();
  private estado: EstadoConexao = 'desconectado';

  abstract conectar(): void;
  abstract fechar(): void;
  protected abstract transmitir(mensagem: MensagemCliente): void;

  enviar(comando: Comando): string {
    const id = crypto.randomUUID();
    this.transmitir({ v: 1, tipo: 'comando', id, comando });
    return id;
  }

  enviarSala(acao: AcaoSala): void {
    this.transmitir({ v: 1, tipo: 'sala', ...acao });
  }

  desistir(): void {
    this.transmitir({ v: 1, tipo: 'desistir' });
  }

  aoReceber(receber: Receber): () => void {
    this.ouvintes.add(receber);
    return () => this.ouvintes.delete(receber);
  }

  aoConexao(receber: (estado: EstadoConexao) => void): () => void {
    this.ouvintesConexao.add(receber);
    receber(this.estado);
    return () => this.ouvintesConexao.delete(receber);
  }

  protected publicar(mensagem: MensagemServidor): void {
    for (const receber of this.ouvintes) receber(mensagem);
  }

  protected mudarConexao(estado: EstadoConexao): void {
    this.estado = estado;
    for (const receber of this.ouvintesConexao) receber(estado);
  }
}
