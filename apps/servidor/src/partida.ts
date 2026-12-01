/** Orquestra as entradas do Durable Object; nunca concentra regra, persistência ou transporte. */
import { DurableObject } from 'cloudflare:workers';
import { VERSAO_PROTOCOLO, validarMensagemCliente } from '@vivelas/protocolo';
import { finalizarEntrada } from './arquivo.js';
import {
  carregarEstado,
  carregarMeta,
  guardarMeta,
  inicializarArmazenamento,
} from './armazenamento.js';
import {
  anexo,
  atualizarPresenca,
  conexoes,
  enviar,
  enviarBoasVindas,
  LIMITES_PARTIDA,
  recusar,
  transmitirPresenca,
  transmitirSala,
} from './conexoes.js';
import { comandoHumano, executarComando } from './execucao.js';
import type { CriacaoPartida, MetaPartida } from './partida-modelo.js';
import {
  assentoDoUsuario,
  FalhaPartida,
  falhar,
  numeroFinal,
  respostaErro,
} from './partida-modelo.js';
import { atualizarBot, processarAlarme } from './relogio.js';
import { acaoSala, atualizarOpcoesPublicas, criarMetaPartida } from './sala.js';
import type { Env, Relogio } from './tipos.js';

export { LIMITES_PARTIDA } from './conexoes.js';
export type { CriacaoPartida, MetaPartida } from './partida-modelo.js';

/**
 * Cada entrada relê o SQLite. As únicas informações da conexão ficam no anexo
 * hibernável; não existe cache de estado necessário para continuar a partida.
 */
export class PartidaDO extends DurableObject<Env> {
  public relogio: Relogio = { agora: () => Date.now() };
  private fila: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    inicializarArmazenamento(ctx);
  }

  private contexto(): { ctx: DurableObjectState; env: Env; relogio: Relogio } {
    return { ctx: this.ctx, env: this.env, relogio: this.relogio };
  }

  private emSerie<T>(operacao: () => Promise<T>): Promise<T> {
    const proxima = this.fila.then(operacao);
    this.fila = proxima.catch(() => undefined);
    return proxima;
  }

  public carregarMeta(): MetaPartida | null {
    const meta = carregarMeta(this.ctx);
    if (meta) atualizarOpcoesPublicas(meta, this.env);
    return meta;
  }

  public carregarEstado() {
    return carregarEstado(this.ctx);
  }

  override fetch(request: Request): Promise<Response> {
    return this.emSerie(async () => {
      try {
        const caminho = new URL(request.url).pathname;
        if (caminho === '/inicializar' && request.method === 'POST') {
          const criacao = await request.json<CriacaoPartida>();
          let meta = this.carregarMeta();
          if (!meta) {
            meta = criarMetaPartida(criacao, this.relogio.agora(), this.env);
            guardarMeta(this.ctx, meta);
          }
          await finalizarEntrada(this.contexto(), meta);
          return Response.json({ id: meta.sala.id, codigo: meta.sala.codigo });
        }
        const meta = this.carregarMeta();
        if (!meta) return respostaErro('partidaNaoEncontrada', 404);
        if (caminho === '/resumo' && request.method === 'GET') return Response.json(meta.sala);
        if (caminho !== '/ws' || request.method !== 'GET')
          return respostaErro('rotaNaoEncontrada', 404);
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
          return respostaErro('websocketObrigatorio', 426);
        const id = request.headers.get('X-Usuario-Id');
        const nomeCodificado = request.headers.get('X-Usuario-Nome');
        const nome = nomeCodificado === null ? null : decodeURIComponent(nomeCodificado);
        if (!id || !nome) return respostaErro('naoAutenticado', 401);
        if (
          conexoes(this.ctx).filter((ws) => anexo(ws).usuario.id === id).length >=
          LIMITES_PARTIDA.conexoesPorUsuario
        )
          return respostaErro('limiteConexoes', 429);
        const par = new WebSocketPair();
        const cliente = par[0];
        const servidor = par[1];
        this.ctx.acceptWebSocket(servidor, [id]);
        servidor.serializeAttachment({
          usuario: { id, nome },
          aberta: true,
          saudou: false,
          janela: this.relogio.agora(),
          mensagens: 0,
        });
        atualizarPresenca(this.contexto(), meta);
        guardarMeta(this.ctx, meta);
        transmitirPresenca(this.ctx, meta);
        await finalizarEntrada(this.contexto(), meta);
        return new Response(null, { status: 101, webSocket: cliente });
      } catch (erro) {
        if (erro instanceof FalhaPartida) return respostaErro(erro.codigo, 400);
        console.error('falhaPartidaHttp', erro);
        return respostaErro('erroInterno', 500);
      }
    });
  }

  override webSocketMessage(ws: WebSocket, dados: string | ArrayBuffer): Promise<void> {
    return this.emSerie(async () => {
      let id: string | null = null;
      try {
        const dadosConexao = anexo(ws);
        const agora = this.relogio.agora();
        if (agora - dadosConexao.janela >= 1000 || agora < dadosConexao.janela) {
          dadosConexao.janela = agora;
          dadosConexao.mensagens = 0;
        }
        dadosConexao.mensagens++;
        ws.serializeAttachment(dadosConexao);
        if (dadosConexao.mensagens > LIMITES_PARTIDA.mensagensPorSegundo) falhar('limiteMensagens');
        const bytes =
          typeof dados === 'string' ? new TextEncoder().encode(dados).byteLength : dados.byteLength;
        if (bytes > LIMITES_PARTIDA.mensagemBytes) falhar('mensagemGrande');
        if (typeof dados !== 'string') falhar('mensagemMalformada');
        let objeto: unknown;
        try {
          objeto = JSON.parse(dados);
        } catch {
          falhar('mensagemMalformada');
        }
        if (
          objeto &&
          typeof objeto === 'object' &&
          'id' in objeto &&
          typeof objeto.id === 'string' &&
          objeto.id.length <= 128
        )
          id = objeto.id;
        const validacao = validarMensagemCliente(objeto);
        if (!validacao.ok) {
          recusar(ws, id, validacao.erro);
          return;
        }
        const mensagem = validacao.valor;
        const meta = this.carregarMeta();
        if (!meta) falhar('partidaNaoEncontrada');
        if (mensagem.tipo === 'ping') {
          enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'pong' });
          return;
        }
        if (mensagem.tipo === 'ola') {
          if (mensagem.desde > numeroFinal(carregarEstado(this.ctx))) falhar('cursorInvalido');
          dadosConexao.saudou = true;
          ws.serializeAttachment(dadosConexao);
          enviarBoasVindas(this.contexto(), ws, meta, mensagem.desde);
          return;
        }
        if (!dadosConexao.saudou) falhar('olaObrigatorio');
        if (mensagem.tipo === 'sala') {
          acaoSala(this.contexto(), meta, dadosConexao.usuario, mensagem);
        } else if (mensagem.tipo === 'comando') {
          comandoHumano(this.contexto(), meta, ws, mensagem.id, mensagem.comando);
        } else if (mensagem.tipo === 'desistir') {
          if (meta.sala.estado !== 'em_jogo') falhar('partidaNaoIniciada');
          const assento = assentoDoUsuario(meta, dadosConexao.usuario.id);
          if (!assento) falhar('semAssento');
          assento.desistiu = true;
          assento.bot = true;
          atualizarPresenca(this.contexto(), meta);
          atualizarBot(this.relogio, meta, carregarEstado(this.ctx));
          guardarMeta(this.ctx, meta);
          transmitirSala(this.ctx, meta);
          transmitirPresenca(this.ctx, meta);
        }
        await finalizarEntrada(this.contexto(), meta);
      } catch (erro) {
        if (erro instanceof FalhaPartida) recusar(ws, id, { codigo: erro.codigo });
        else {
          console.error('falhaPartidaMensagem', erro);
          recusar(ws, id, { codigo: 'erroInterno' });
        }
      }
    });
  }

  override webSocketClose(ws: WebSocket, codigo: number): Promise<void> {
    return this.fecharConexao(ws, codigo);
  }

  override webSocketError(ws: WebSocket): Promise<void> {
    return this.fecharConexao(ws, 1011);
  }

  private fecharConexao(ws: WebSocket, codigo: number): Promise<void> {
    return this.emSerie(async () => {
      const dadosConexao = anexo(ws);
      dadosConexao.aberta = false;
      ws.serializeAttachment(dadosConexao);
      try {
        if (codigo >= 1000 && codigo < 5000 && ![1004, 1005, 1006, 1015].includes(codigo))
          ws.close(codigo);
        else ws.close();
      } catch {
        /* A outra ponta já pode ter encerrado. */
      }
      const meta = this.carregarMeta();
      if (!meta) return;
      atualizarPresenca(this.contexto(), meta);
      guardarMeta(this.ctx, meta);
      transmitirPresenca(this.ctx, meta);
      await finalizarEntrada(this.contexto(), meta);
    });
  }

  override alarm(): Promise<void> {
    return this.emSerie(async () => {
      const meta = this.carregarMeta();
      if (!meta) return;
      try {
        processarAlarme(
          this.contexto(),
          meta,
          carregarEstado(this.ctx),
          (metaAtual, estado, comando, id, remetente) =>
            executarComando(this.contexto(), metaAtual, estado, comando, id, remetente),
        );
        await finalizarEntrada(this.contexto(), meta);
      } catch (erro) {
        console.error('falhaPartidaAlarme', erro);
        await this.ctx.storage.setAlarm(this.relogio.agora() + meta.sala.config.relogio.botMs);
        throw erro;
      }
    });
  }
}
