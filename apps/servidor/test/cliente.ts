import { validarMensagemServidor, VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { MensagemCliente, MensagemServidor, VisaoDinamica } from '@vivelas/protocolo';
import type { AcaoLegal, Visao } from '@vivelas/motor';

type DeTipo<T extends MensagemServidor['tipo']> = Extract<MensagemServidor, { tipo: T }>;

/** A mesma leitura de mensagens serve aos testes no workerd e à fumaça em Node. */
export class Cliente {
  historico: MensagemServidor[] = [];
  tamanhos = { bemVindo: [] as number[], avanco: [] as number[] };
  geografia: Visao['geografia'] | null = null;
  visao: VisaoDinamica | null = null;
  acoes: AcaoLegal[] = [];
  assento: number | null = null;
  n = -1;
  private fila: MensagemServidor[] = [];
  private avisos = new Set<() => void>();
  private erro: Error | null = null;

  constructor(readonly socket: WebSocket) {
    socket.addEventListener('message', (evento) => {
      const texto = String(evento.data);
      try {
        const resultado = validarMensagemServidor(JSON.parse(texto));
        if (!resultado.ok) throw new Error(`respostaInvalida:${JSON.stringify(resultado.erro)}`);
        const mensagem = resultado.valor;
        this.historico.push(mensagem);
        this.fila.push(mensagem);
        if (mensagem.tipo === 'bemVindo') {
          this.geografia = mensagem.geografia;
          this.assento = mensagem.assento;
        }
        if (mensagem.tipo === 'bemVindo' || mensagem.tipo === 'avanco') {
          this.visao = mensagem.visao;
          this.acoes = mensagem.acoes;
          this.n = mensagem.n;
          this.tamanhos[mensagem.tipo].push(new TextEncoder().encode(texto).length);
        }
      } catch (erro) {
        this.erro = erro instanceof Error ? erro : new Error(String(erro));
      }
      for (const avisar of this.avisos) avisar();
    });
  }

  enviar(mensagem: MensagemCliente): void {
    this.socket.send(JSON.stringify(mensagem));
  }

  async receber<T extends MensagemServidor['tipo']>(
    tipo: T,
    aceitar: (mensagem: DeTipo<T>) => boolean = () => true,
  ): Promise<DeTipo<T>> {
    return new Promise((resolve, reject) => {
      const tempo = setTimeout(() => {
        limpar();
        reject(
          new Error(`mensagemNaoRecebida:${tipo};ultimas:${JSON.stringify(this.fila.slice(-2))}`),
        );
      }, 15_000);
      const limpar = () => {
        clearTimeout(tempo);
        this.avisos.delete(tentar);
      };
      const tentar = () => {
        if (this.erro) {
          limpar();
          reject(this.erro);
          return;
        }
        if (tipo !== 'recusa') {
          const recusa = this.fila.find((m) => m.tipo === 'recusa');
          if (recusa) {
            limpar();
            reject(new Error(JSON.stringify(recusa)));
            return;
          }
        }
        const indice = this.fila.findIndex((m) => m.tipo === tipo && aceitar(m as DeTipo<T>));
        if (indice >= 0) {
          const mensagem = this.fila.splice(indice, 1)[0]! as DeTipo<T>;
          limpar();
          resolve(mensagem);
        }
      };
      this.avisos.add(tentar);
      tentar();
    });
  }

  async sincronizar(desde = -1): Promise<DeTipo<'bemVindo'>> {
    this.fila = this.fila.filter((m) => m.tipo !== 'bemVindo');
    this.enviar({ v: VERSAO_PROTOCOLO, tipo: 'ola', desde });
    return this.receber('bemVindo');
  }

  fechar(): void {
    this.socket.close(1000, 'fim');
  }
}
