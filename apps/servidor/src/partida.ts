import { DurableObject } from 'cloudflare:workers';
import { botMinimo } from '@vivelas/bots';
import { BRASOES_ASSENTOS, CORES_ASSENTOS, resolverRegras } from '@vivelas/conteudo';
import {
  acaoPadrao,
  acoesLegais,
  aplicar,
  criarPartida,
  eventosVisiveis,
  migrar,
  pendencias,
  visao,
} from '@vivelas/motor';
import type { Comando, ConfigPartida, Erro, Estado, Evento, Sementes } from '@vivelas/motor';
import {
  VERSAO_PROTOCOLO,
  MAX_BYTES_MENSAGEM,
  separarVisao,
  validarMensagemCliente,
} from '@vivelas/protocolo';
import type {
  AssentoPublico,
  ConfigSala,
  MensagemCliente,
  MensagemServidor,
  Prazo,
  SalaPublica,
} from '@vivelas/protocolo';
import type { Env, Relogio } from './tipos.js';

/** Proteções de transporte; limites de jogadores pertencem ao conjunto de regras. */
export const LIMITES_PARTIDA = {
  mensagemBytes: MAX_BYTES_MENSAGEM,
  mensagensPorSegundo: 30,
  conexoesPorUsuario: 3,
} as const;

type UsuarioMesa = { id: string; nome: string };
export interface CriacaoPartida {
  id: string;
  codigo: string;
  usuario: UsuarioMesa;
  config: ConfigSala;
}
type AnexoConexao = {
  usuario: UsuarioMesa;
  aberta: boolean;
  saudou: boolean;
  janela: number;
  mensagens: number;
};
export interface MetaPartida {
  sala: SalaPublica;
  sementes: Sementes;
  configMotor: ConfigPartida | null;
  prazos: Prazo[];
  semHumanosDesde: number | null;
  pausadaEm: number | null;
  ordemEntrada: string[];
  criadaEm: number;
  iniciadaEm: number | null;
  encerradaEm: number | null;
  catalogoPendente: boolean;
  proximoBotEm: number | null;
}

class FalhaPartida extends Error {
  constructor(readonly codigo: string) {
    super(codigo);
  }
}
function falhar(codigo: string): never {
  throw new FalhaPartida(codigo);
}
const respostaErro = (codigo: string, status: number): Response =>
  Response.json({ codigo }, { status });
const numeroFinal = (estado: Estado | null): number => (estado?.proximoEvento ?? 0) - 1;

/**
 * Cada entrada relê o SQLite. As únicas informações da conexão ficam no anexo
 * hibernável; não existe cache de estado necessário para continuar a partida.
 */
export class PartidaDO extends DurableObject<Env> {
  public relogio: Relogio = { agora: () => Date.now() };
  private fila: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS meta (chave TEXT PRIMARY KEY, valor TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS comandos (
        n INTEGER PRIMARY KEY,
        assento INTEGER NOT NULL,
        id_cliente TEXT NOT NULL,
        comando TEXT NOT NULL,
        recebido_em INTEGER NOT NULL,
        UNIQUE (assento, id_cliente)
      );
      CREATE TABLE IF NOT EXISTS instantaneo (
        id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL, estado TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS eventos (n INTEGER PRIMARY KEY, evento TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS respostas (
        assento INTEGER NOT NULL, id_cliente TEXT NOT NULL, resposta TEXT NOT NULL,
        PRIMARY KEY (assento, id_cliente)
      );
    `);
  }

  private emSerie<T>(operacao: () => Promise<T>): Promise<T> {
    const proxima = this.fila.then(operacao);
    this.fila = proxima.catch(() => undefined);
    return proxima;
  }

  public carregarMeta(): MetaPartida | null {
    const linha = this.ctx.storage.sql
      .exec<{ valor: string }>("SELECT valor FROM meta WHERE chave = 'sala'")
      .toArray()[0];
    return linha ? (JSON.parse(linha.valor) as MetaPartida) : null;
  }

  private guardarMeta(meta: MetaPartida): void {
    this.ctx.storage.sql.exec(
      "INSERT INTO meta (chave, valor) VALUES ('sala', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
      JSON.stringify(meta),
    );
  }

  /** O registro ordenado é a fonte de verdade; o instantâneo é dispensável. */
  public carregarEstado(): Estado | null {
    const meta = this.carregarMeta();
    if (!meta?.configMotor) return null;
    const salvo = this.ctx.storage.sql
      .exec<{ n: number; estado: string }>('SELECT n, estado FROM instantaneo WHERE id = 1')
      .toArray()[0];
    let estado = salvo
      ? migrar(JSON.parse(salvo.estado))
      : criarPartida(meta.configMotor, meta.sementes);
    const comandos = this.ctx.storage.sql
      .exec<{ n: number; comando: string }>(
        'SELECT n, comando FROM comandos WHERE n > ? ORDER BY n',
        salvo?.n ?? -1,
      )
      .toArray();
    for (const linha of comandos) {
      const resultado = aplicar(estado, JSON.parse(linha.comando) as Comando);
      if (!resultado.ok) throw new Error('registroInconsistente');
      estado = resultado.estado;
    }
    if (!salvo || comandos.length)
      this.guardarInstantaneo(estado, comandos.at(-1)?.n ?? salvo?.n ?? -1);
    return estado;
  }

  private guardarInstantaneo(estado: Estado, n: number): void {
    this.ctx.storage.sql.exec(
      'INSERT INTO instantaneo (id, n, estado) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET n = excluded.n, estado = excluded.estado',
      n,
      JSON.stringify(estado),
    );
  }

  override fetch(request: Request): Promise<Response> {
    return this.emSerie(async () => {
      try {
        const caminho = new URL(request.url).pathname;
        if (caminho === '/inicializar' && request.method === 'POST') {
          const criacao = await request.json<CriacaoPartida>();
          let meta = this.carregarMeta();
          if (!meta) {
            this.validarConfig(criacao.config);
            const agora = this.relogio.agora();
            const sorteio = crypto.getRandomValues(new Uint32Array(2));
            meta = {
              sala: {
                id: criacao.id,
                codigo: criacao.codigo,
                estado: 'sala',
                anfitriao: criacao.usuario.id,
                config: criacao.config,
                assentos: [this.criarAssento(0, criacao.usuario)],
                pausada: false,
              },
              sementes: { mapa: sorteio[0]!, jogo: sorteio[1]! },
              configMotor: null,
              prazos: [],
              semHumanosDesde: agora,
              pausadaEm: null,
              ordemEntrada: [criacao.usuario.id],
              criadaEm: agora,
              iniciadaEm: null,
              encerradaEm: null,
              catalogoPendente: true,
              proximoBotEm: null,
            };
            this.guardarMeta(meta);
          }
          await this.finalizarEntrada(meta);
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
          this.conexoes().filter((ws) => this.anexo(ws).usuario.id === id).length >=
          LIMITES_PARTIDA.conexoesPorUsuario
        ) {
          return respostaErro('limiteConexoes', 429);
        }
        const par = new WebSocketPair();
        const cliente = par[0],
          servidor = par[1];
        this.ctx.acceptWebSocket(servidor, [id]);
        servidor.serializeAttachment({
          usuario: { id, nome },
          aberta: true,
          saudou: false,
          janela: this.relogio.agora(),
          mensagens: 0,
        } satisfies AnexoConexao);
        this.atualizarPresenca(meta);
        this.guardarMeta(meta);
        this.transmitirPresenca(meta);
        await this.finalizarEntrada(meta);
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
        const anexo = this.anexo(ws);
        const agora = this.relogio.agora();
        if (agora - anexo.janela >= 1000 || agora < anexo.janela) {
          anexo.janela = agora;
          anexo.mensagens = 0;
        }
        anexo.mensagens++;
        ws.serializeAttachment(anexo);
        if (anexo.mensagens > LIMITES_PARTIDA.mensagensPorSegundo) falhar('limiteMensagens');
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
          this.recusar(ws, id, validacao.erro);
          return;
        }
        const mensagem = validacao.valor;
        const meta = this.carregarMeta();
        if (!meta) falhar('partidaNaoEncontrada');
        if (mensagem.tipo === 'ping') {
          this.enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'pong' });
          return;
        }
        if (mensagem.tipo === 'ola') {
          if (mensagem.desde > numeroFinal(this.carregarEstado())) falhar('cursorInvalido');
          anexo.saudou = true;
          ws.serializeAttachment(anexo);
          this.enviarBoasVindas(ws, meta, mensagem.desde);
          return;
        }
        if (!anexo.saudou) falhar('olaObrigatorio');
        if (mensagem.tipo === 'sala') {
          this.acaoSala(meta, anexo.usuario, mensagem);
        } else if (mensagem.tipo === 'comando') {
          this.comandoHumano(meta, ws, mensagem.id, mensagem.comando);
        } else if (mensagem.tipo === 'desistir') {
          if (meta.sala.estado !== 'em_jogo') falhar('partidaNaoIniciada');
          const assento = this.assentoDoUsuario(meta, anexo.usuario.id);
          if (!assento) falhar('semAssento');
          assento.desistiu = true;
          assento.bot = true;
          this.atualizarPresenca(meta);
          this.atualizarBot(meta, this.carregarEstado());
          this.guardarMeta(meta);
          this.transmitirSala(meta);
          this.transmitirPresenca(meta);
        }
        await this.finalizarEntrada(meta);
      } catch (erro) {
        if (erro instanceof FalhaPartida) this.recusar(ws, id, { codigo: erro.codigo });
        else {
          console.error('falhaPartidaMensagem', erro);
          this.recusar(ws, id, { codigo: 'erroInterno' });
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
      const anexo = this.anexo(ws);
      anexo.aberta = false;
      ws.serializeAttachment(anexo);
      try {
        if (codigo >= 1000 && codigo < 5000 && ![1004, 1005, 1006, 1015].includes(codigo))
          ws.close(codigo);
        else ws.close();
      } catch {
        /* A outra ponta já pode ter encerrado. */
      }
      const meta = this.carregarMeta();
      if (!meta) return;
      this.atualizarPresenca(meta);
      this.guardarMeta(meta);
      this.transmitirPresenca(meta);
      await this.finalizarEntrada(meta);
    });
  }

  override alarm(): Promise<void> {
    return this.emSerie(async () => {
      const meta = this.carregarMeta();
      if (!meta) return;
      try {
        const agora = this.relogio.agora();
        let estado = this.carregarEstado();
        if (meta.sala.estado === 'em_jogo' && meta.semHumanosDesde !== null) {
          if (agora >= meta.semHumanosDesde + meta.sala.config.relogio.abandonoMs) {
            meta.sala.estado = 'abandonada';
            meta.encerradaEm = agora;
            meta.catalogoPendente = true;
            meta.prazos = [];
            meta.proximoBotEm = null;
            this.guardarMeta(meta);
            this.transmitirFim(meta, estado);
          } else if (
            !meta.sala.pausada &&
            agora >= meta.semHumanosDesde + meta.sala.config.relogio.pausaMs
          ) {
            meta.sala.pausada = true;
            meta.pausadaEm = agora;
            this.guardarMeta(meta);
            this.transmitirSala(meta);
          }
        }
        if (estado && meta.sala.estado === 'em_jogo' && !meta.sala.pausada) {
          // Cada decisão expirada é conferida novamente após a anterior: uma
          // troca resolvida pode remover a pendência de outro assento.
          const vencidos = meta.prazos.filter((p) => p.venceEm <= agora);
          for (const prazo of vencidos) {
            if (
              !meta.prazos.some(
                (p) =>
                  p.jogador === prazo.jogador &&
                  p.tipo === prazo.tipo &&
                  p.venceEm === prazo.venceEm,
              )
            )
              continue;
            const comando = acaoPadrao(estado, prazo.jogador);
            const assento = meta.sala.assentos.find((a) => a.assento === prazo.jogador);
            if (!comando || !assento) continue;
            assento.faltas++;
            if (assento.faltas >= 3) assento.bot = true;
            estado = this.executarComando(
              meta,
              estado,
              comando,
              `prazo:${prazo.venceEm}:${prazo.jogador}:${prazo.tipo}`,
              null,
            );
          }
          if (
            meta.proximoBotEm !== null &&
            meta.proximoBotEm <= agora &&
            meta.sala.estado === 'em_jogo'
          ) {
            const pendente = pendencias(estado).find((p) =>
              meta.sala.assentos.some((a) => a.assento === p.jogador && a.bot),
            );
            if (pendente) {
              const comando = botMinimo.decidir(
                visao(estado, pendente.jogador),
                acoesLegais(estado, pendente.jogador),
                () => {
                  return crypto.getRandomValues(new Uint32Array(1))[0]! / 0x100000000;
                },
              );
              estado = this.executarComando(
                meta,
                estado,
                comando,
                `bot:${this.proximoComando()}`,
                null,
              );
            }
            this.atualizarBot(meta, estado, true);
          }
          this.guardarMeta(meta);
          this.transmitirPresenca(meta);
        }
        await this.finalizarEntrada(meta);
      } catch (erro) {
        console.error('falhaPartidaAlarme', erro);
        // A intenção no SQLite permanece e o alarme se recupera mesmo após
        // esgotar a política de novas tentativas do runtime.
        await this.ctx.storage.setAlarm(this.relogio.agora() + meta.sala.config.relogio.botMs);
        throw erro;
      }
    });
  }

  private criarAssento(assento: number, usuario: UsuarioMesa | null): AssentoPublico {
    return {
      assento,
      usuario: usuario?.id ?? null,
      nome: usuario?.nome ?? `Bot ${assento + 1}`,
      cor: CORES_ASSENTOS[assento % CORES_ASSENTOS.length]!,
      brasao: BRASOES_ASSENTOS[assento % BRASOES_ASSENTOS.length]!,
      bot: usuario === null,
      desistiu: false,
      faltas: 0,
    };
  }

  private validarConfig(config: ConfigSala): void {
    try {
      const regras = resolverRegras(config.regras);
      if (config.vagas < regras.minJogadores || config.vagas > regras.maxJogadores)
        falhar('quantidadeJogadoresInvalida');
      criarPartida(
        {
          regras: config.regras,
          mapa: config.mapa,
          jogadores: Array.from({ length: config.vagas }, (_, id) => ({ id })),
        },
        { mapa: 0, jogo: 0 },
      );
    } catch (erro) {
      if (erro instanceof FalhaPartida) throw erro;
      falhar('configuracaoInvalida');
    }
  }

  private assentoDoUsuario(meta: MetaPartida, usuario: string): AssentoPublico | undefined {
    return meta.sala.assentos.find((a) => a.usuario === usuario);
  }
  private acaoSala(
    meta: MetaPartida,
    usuario: UsuarioMesa,
    mensagem: Extract<MensagemCliente, { tipo: 'sala' }>,
  ): void {
    if (meta.sala.estado !== 'sala') falhar('salaFechada');
    const sala = meta.sala;
    const atual = this.assentoDoUsuario(meta, usuario.id);
    if (
      ['expulsar', 'configurar', 'preencherBots', 'iniciar'].includes(mensagem.acao) &&
      sala.anfitriao !== usuario.id
    )
      falhar('somenteAnfitriao');
    switch (mensagem.acao) {
      case 'entrar': {
        if (atual) break;
        const assento = Array.from({ length: sala.config.vagas }, (_, n) => n).find(
          (n) => !sala.assentos.some((a) => a.assento === n),
        );
        if (assento === undefined) falhar('salaLotada');
        const novo = this.criarAssento(assento, usuario);
        novo.cor = CORES_ASSENTOS.find((cor) => !sala.assentos.some((a) => a.cor === cor))!;
        sala.assentos.push(novo);
        meta.ordemEntrada.push(usuario.id);
        break;
      }
      case 'sair':
        if (!atual) falhar('semAssento');
        this.removerAssento(meta, atual.assento);
        break;
      case 'trocarAssento': {
        if (!atual) falhar('semAssento');
        if (mensagem.assento >= sala.config.vagas) falhar('assentoInvalido');
        if (sala.assentos.some((a) => a.assento === mensagem.assento && a !== atual))
          falhar('assentoOcupado');
        atual.assento = mensagem.assento;
        atual.brasao = BRASOES_ASSENTOS[mensagem.assento % BRASOES_ASSENTOS.length]!;
        break;
      }
      case 'trocarCor':
        if (!atual) falhar('semAssento');
        if (!(CORES_ASSENTOS as readonly string[]).includes(mensagem.cor)) falhar('corInvalida');
        if (sala.assentos.some((a) => a !== atual && a.cor === mensagem.cor)) falhar('corOcupada');
        atual.cor = mensagem.cor;
        break;
      case 'expulsar':
        if (atual?.assento === mensagem.assento) falhar('useSair');
        if (!sala.assentos.some((a) => a.assento === mensagem.assento)) falhar('assentoInvalido');
        this.removerAssento(meta, mensagem.assento);
        break;
      case 'configurar':
        this.validarConfig(mensagem.config);
        if (sala.assentos.some((a) => a.assento >= mensagem.config.vagas)) falhar('assentoOcupado');
        sala.config = mensagem.config;
        break;
      case 'preencherBots':
        for (let n = 0; n < sala.config.vagas; n++) {
          if (!sala.assentos.some((a) => a.assento === n)) {
            const novo = this.criarAssento(n, null);
            novo.cor = CORES_ASSENTOS.find((cor) => !sala.assentos.some((a) => a.cor === cor))!;
            sala.assentos.push(novo);
          }
        }
        break;
      case 'iniciar': {
        const regras = resolverRegras(sala.config.regras);
        if (
          sala.assentos.length < regras.minJogadores ||
          sala.assentos.length > regras.maxJogadores
        )
          falhar('quantidadeJogadoresInvalida');
        meta.configMotor = {
          regras: sala.config.regras,
          mapa: sala.config.mapa,
          jogadores: [...sala.assentos]
            .sort((a, b) => a.assento - b.assento)
            .map((a) => ({ id: a.assento, bot: a.bot })),
        };
        const estado = criarPartida(meta.configMotor, meta.sementes);
        sala.estado = 'em_jogo';
        meta.iniciadaEm = this.relogio.agora();
        this.atualizarPrazos(meta, estado);
        this.atualizarBot(meta, estado);
        this.ctx.storage.transactionSync(() => {
          this.guardarInstantaneo(estado, -1);
          this.guardarMeta(meta);
        });
        break;
      }
    }
    sala.assentos.sort((a, b) => a.assento - b.assento);
    this.atualizarPresenca(meta);
    meta.catalogoPendente = true;
    this.guardarMeta(meta);
    this.transmitirSala(meta);
    this.transmitirPresenca(meta);
    // Iniciar é o instante em que cada conexão recebe a geografia. A entrada e
    // a troca de assento também precisam atualizar a projecao do observador.
    for (const ws of this.conexoes())
      if (this.anexo(ws).saudou)
        this.enviarBoasVindas(ws, meta, numeroFinal(this.carregarEstado()));
  }

  private removerAssento(meta: MetaPartida, numero: number): void {
    const removido = meta.sala.assentos.find((a) => a.assento === numero);
    meta.sala.assentos = meta.sala.assentos.filter((a) => a.assento !== numero);
    meta.ordemEntrada = meta.ordemEntrada.filter((id) => id !== removido?.usuario);
    if (removido?.usuario === meta.sala.anfitriao) {
      const proximo = meta.ordemEntrada.find((id) =>
        meta.sala.assentos.some((a) => a.usuario === id),
      );
      if (proximo) meta.sala.anfitriao = proximo;
      else {
        // Bots não detêm a sala: o último humano encerra a espera.
        meta.sala.assentos = [];
        meta.sala.estado = 'encerrada';
        meta.encerradaEm = this.relogio.agora();
      }
    }
    if (!meta.sala.assentos.length) {
      meta.sala.estado = 'encerrada';
      meta.encerradaEm = this.relogio.agora();
    }
  }

  private comandoHumano(meta: MetaPartida, ws: WebSocket, id: string, comando: Comando): void {
    const assento = this.assentoDoUsuario(meta, this.anexo(ws).usuario.id);
    if (!assento) falhar('semAssento');
    if (comando.jogador !== assento.assento) falhar('jogadorIncorreto');
    const salva = this.ctx.storage.sql
      .exec<{ resposta: string }>(
        'SELECT resposta FROM respostas WHERE assento = ? AND id_cliente = ?',
        assento.assento,
        id,
      )
      .toArray()[0];
    if (salva) {
      ws.send(salva.resposta);
      return;
    }
    if (meta.sala.estado !== 'em_jogo') falhar('partidaNaoIniciada');
    if (assento.desistiu) falhar('jogadorDesistiu');
    const estado = this.carregarEstado();
    if (!estado) falhar('partidaNaoIniciada');
    this.executarComando(meta, estado, comando, id, ws);
  }

  private proximoComando(): number {
    return this.ctx.storage.sql
      .exec<{ n: number }>('SELECT COALESCE(MAX(n), -1) + 1 AS n FROM comandos')
      .one().n;
  }

  private executarComando(
    meta: MetaPartida,
    anterior: Estado,
    comando: Comando,
    id: string,
    remetente: WebSocket | null,
  ): Estado {
    const resultado = aplicar(anterior, comando);
    if (!resultado.ok) {
      if (remetente) {
        const recusa: MensagemServidor = {
          v: VERSAO_PROTOCOLO,
          tipo: 'recusa',
          id,
          erro: resultado.erro,
        };
        this.ctx.storage.sql.exec(
          'INSERT INTO respostas (assento, id_cliente, resposta) VALUES (?, ?, ?)',
          comando.jogador,
          id,
          JSON.stringify(recusa),
        );
        this.enviar(remetente, recusa);
      } else throw new Error('botOuPadraoInvalido');
      return anterior;
    }
    const estado = resultado.estado;
    const retomando =
      remetente !== null &&
      meta.sala.assentos.some((a) => a.assento === comando.jogador && (a.bot || a.faltas > 0));
    if (remetente) {
      const assento = meta.sala.assentos.find((a) => a.assento === comando.jogador)!;
      assento.bot = false;
      assento.faltas = 0;
    }
    this.atualizarPrazos(meta, estado, comando.jogador);
    this.atualizarBot(meta, estado, true);
    if (estado.fase === 'fim') {
      meta.sala.estado = 'encerrada';
      meta.encerradaEm = this.relogio.agora();
      meta.catalogoPendente = true;
    }
    const numero = this.proximoComando();
    const resposta = remetente
      ? this.avanco(meta, estado, comando.jogador, resultado.eventos, id)
      : null;
    // Estado, registro, eventos, prazos e resposta idempotente têm o mesmo commit.
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        'INSERT INTO comandos (n, assento, id_cliente, comando, recebido_em) VALUES (?, ?, ?, ?, ?)',
        numero,
        comando.jogador,
        remetente ? id : `@${id}`,
        JSON.stringify(comando),
        this.relogio.agora(),
      );
      for (const evento of resultado.eventos)
        this.ctx.storage.sql.exec(
          'INSERT INTO eventos (n, evento) VALUES (?, ?)',
          evento.n,
          JSON.stringify(evento),
        );
      this.guardarInstantaneo(estado, numero);
      this.guardarMeta(meta);
      if (resposta)
        this.ctx.storage.sql.exec(
          'INSERT INTO respostas (assento, id_cliente, resposta) VALUES (?, ?, ?)',
          comando.jogador,
          id,
          JSON.stringify(resposta),
        );
    });
    for (const ws of this.conexoes()) {
      if (!this.anexo(ws).saudou) continue;
      const observador = this.assentoDoUsuario(meta, this.anexo(ws).usuario.id)?.assento ?? null;
      this.enviar(
        ws,
        ws === remetente && resposta
          ? resposta
          : this.avanco(meta, estado, observador, resultado.eventos),
      );
    }
    if (retomando) {
      this.transmitirSala(meta);
      this.transmitirPresenca(meta);
    }
    if (estado.fase === 'fim') this.transmitirFim(meta, estado);
    return estado;
  }

  private atualizarPrazos(meta: MetaPartida, estado: Estado, jogador?: number): void {
    const agora = this.relogio.agora();
    const relogio = meta.sala.config.relogio;
    meta.prazos = pendencias(estado).map((pendencia) => {
      const anterior = meta.prazos.find(
        (p) => p.jogador === pendencia.jogador && p.tipo === pendencia.tipo,
      );
      const duracao =
        pendencia.tipo === 'troca' || pendencia.tipo === 'responderTroca'
          ? relogio.trocaMs
          : pendencia.tipo === 'descartar'
            ? relogio.descarteMs
            : relogio.decisaoMs;
      return {
        ...pendencia,
        venceEm: anterior && pendencia.jogador !== jogador ? anterior.venceEm : agora + duracao,
      };
    });
  }
  private atualizarBot(meta: MetaPartida, estado: Estado | null, renovar = false): void {
    const existe =
      estado &&
      pendencias(estado).some((p) =>
        meta.sala.assentos.some((a) => a.assento === p.jogador && a.bot),
      );
    meta.proximoBotEm = existe
      ? !renovar && meta.proximoBotEm !== null
        ? meta.proximoBotEm
        : this.relogio.agora() + meta.sala.config.relogio.botMs
      : null;
  }

  private atualizarPresenca(meta: MetaPartida): void {
    const conectados = new Set(this.conexoes().map((ws) => this.anexo(ws).usuario.id));
    const humanoConectado = meta.sala.assentos.some(
      (a) => a.usuario !== null && !a.desistiu && conectados.has(a.usuario),
    );
    const agora = this.relogio.agora();
    if (humanoConectado) {
      meta.semHumanosDesde = null;
      if (meta.sala.pausada) {
        const suspenso = agora - (meta.pausadaEm ?? agora);
        meta.prazos.forEach((p) => {
          p.venceEm += suspenso;
        });
        if (meta.proximoBotEm !== null) meta.proximoBotEm = agora + meta.sala.config.relogio.botMs;
        meta.sala.pausada = false;
        meta.pausadaEm = null;
        this.transmitirSala(meta);
      }
    } else if (meta.semHumanosDesde === null) meta.semHumanosDesde = agora;
  }

  private avanco(
    meta: MetaPartida,
    estado: Estado,
    assento: number | null,
    eventos: Evento[],
    id?: string,
  ): MensagemServidor {
    return {
      v: VERSAO_PROTOCOLO,
      tipo: 'avanco',
      n: numeroFinal(estado),
      eventos: eventosVisiveis(eventos, assento),
      visao: separarVisao(visao(estado, assento)).visao,
      acoes: assento === null ? [] : acoesLegais(estado, assento),
      prazos: meta.prazos,
      ...(id === undefined ? {} : { id }),
    };
  }
  private enviarBoasVindas(ws: WebSocket, meta: MetaPartida, desde: number): void {
    const estado = this.carregarEstado();
    const assento = this.assentoDoUsuario(meta, this.anexo(ws).usuario.id)?.assento ?? null;
    const projecao = estado ? separarVisao(visao(estado, assento)) : null;
    const eventos = this.ctx.storage.sql
      .exec<{ evento: string }>('SELECT evento FROM eventos WHERE n > ? ORDER BY n', desde)
      .toArray()
      .map((e) => JSON.parse(e.evento) as Evento);
    this.enviar(ws, {
      v: VERSAO_PROTOCOLO,
      tipo: 'bemVindo',
      assento,
      sala: meta.sala,
      geografia: projecao?.geografia ?? null,
      visao: projecao?.visao ?? null,
      acoes: estado && assento !== null ? acoesLegais(estado, assento) : [],
      prazos: meta.prazos,
      n: numeroFinal(estado),
      eventos: eventosVisiveis(eventos, assento),
    });
    if (meta.sala.estado === 'encerrada' || meta.sala.estado === 'abandonada')
      this.enviar(ws, this.mensagemFim(meta, estado));
  }

  private mensagemFim(
    meta: MetaPartida,
    estado: Estado | null,
  ): Extract<MensagemServidor, { tipo: 'fim' }> {
    return {
      v: VERSAO_PROTOCOLO,
      tipo: 'fim',
      resultado: {
        estado: meta.sala.estado === 'abandonada' ? 'abandonada' : 'encerrada',
        vencedor: estado?.vencedor ?? null,
        jogadores: meta.sala.assentos.map((a) => {
          const publico = estado
            ? visao(estado, null).jogadores.find((j) => j.id === a.assento)
            : null;
          const pontos = publico?.pontosFinais ?? publico?.pontosTotais ?? publico?.pontos ?? 0;
          return {
            assento: a.assento,
            pontos: typeof pontos === 'number' ? pontos : 0,
            resultado:
              a.desistiu || meta.sala.estado === 'abandonada'
                ? 'abandono'
                : estado?.vencedor === a.assento
                  ? 'vitoria'
                  : 'derrota',
          };
        }),
      },
    };
  }
  private transmitirFim(meta: MetaPartida, estado: Estado | null): void {
    const mensagem = this.mensagemFim(meta, estado);
    for (const ws of this.conexoes()) if (this.anexo(ws).saudou) this.enviar(ws, mensagem);
  }
  private transmitirSala(meta: MetaPartida): void {
    for (const ws of this.conexoes())
      if (this.anexo(ws).saudou)
        this.enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'sala', sala: meta.sala });
  }
  private transmitirPresenca(meta: MetaPartida): void {
    const conectados = new Set(this.conexoes().map((ws) => this.anexo(ws).usuario.id));
    const mensagem: MensagemServidor = {
      v: VERSAO_PROTOCOLO,
      tipo: 'presenca',
      assentos: meta.sala.assentos.map((a) => ({
        assento: a.assento,
        conectado: a.usuario !== null && conectados.has(a.usuario),
        bot: a.bot,
      })),
    };
    for (const ws of this.conexoes()) if (this.anexo(ws).saudou) this.enviar(ws, mensagem);
  }
  private recusar(ws: WebSocket, id: string | null, erro: Erro): void {
    this.enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'recusa', id, erro });
  }
  private enviar(ws: WebSocket, mensagem: MensagemServidor): void {
    try {
      ws.send(JSON.stringify(mensagem));
    } catch {
      const anexo = this.anexo(ws);
      anexo.aberta = false;
      ws.serializeAttachment(anexo);
    }
  }
  private anexo(ws: WebSocket): AnexoConexao {
    return ws.deserializeAttachment() as AnexoConexao;
  }
  private conexoes(): WebSocket[] {
    return this.ctx.getWebSockets().filter((ws) => this.anexo(ws)?.aberta);
  }

  private async finalizarEntrada(meta: MetaPartida): Promise<void> {
    this.atualizarPresenca(meta);
    this.guardarMeta(meta);
    // Agende antes da chamada externa: uma interrupção no D1 nunca perde a
    // obrigação de publicar o catálogo ou o arquivo final.
    await this.agendar(meta);
    if (meta.catalogoPendente) {
      try {
        await this.sincronizarCatalogo(meta);
      } catch (erro) {
        console.error('falhaCatalogo', erro);
      }
      await this.agendar(meta);
    }
  }
  private async agendar(meta: MetaPartida): Promise<void> {
    const agora = this.relogio.agora();
    const tempos: number[] = [];
    if (meta.catalogoPendente) tempos.push(agora + meta.sala.config.relogio.botMs);
    if (meta.sala.estado === 'em_jogo') {
      if (meta.semHumanosDesde !== null) {
        if (!meta.sala.pausada)
          tempos.push(meta.semHumanosDesde + meta.sala.config.relogio.pausaMs);
        tempos.push(meta.semHumanosDesde + meta.sala.config.relogio.abandonoMs);
      }
      if (!meta.sala.pausada) {
        tempos.push(...meta.prazos.map((p) => p.venceEm));
        if (meta.proximoBotEm !== null) tempos.push(meta.proximoBotEm);
      }
    }
    if (tempos.length) await this.ctx.storage.setAlarm(Math.max(agora + 1, Math.min(...tempos)));
    else await this.ctx.storage.deleteAlarm();
  }

  private async sincronizarCatalogo(meta: MetaPartida): Promise<void> {
    const sala = meta.sala;
    const estado = this.carregarEstado();
    const resultado = this.mensagemFim(meta, estado).resultado;
    const vencedor =
      estado?.vencedor === null || !estado
        ? null
        : (sala.assentos.find((a) => a.assento === estado.vencedor)?.usuario ?? null);
    const consultas = [
      this.env.DB.prepare(
        `UPDATE partidas SET estado = ?, regras_id = ?, regras_versao = ?, modulos = ?, opcoes = ?, anfitriao = ?, iniciada_em = ?, encerrada_em = ?, vencedor = ? WHERE id = ?`,
      ).bind(
        sala.estado,
        sala.config.regras.id,
        sala.config.regras.versao,
        JSON.stringify(sala.config.regras.modulos),
        JSON.stringify(sala.config),
        sala.anfitriao,
        meta.iniciadaEm,
        meta.encerradaEm,
        vencedor,
        sala.id,
      ),
      this.env.DB.prepare('DELETE FROM partida_jogadores WHERE partida = ?').bind(sala.id),
      ...sala.assentos.map((a) => {
        const encerrada = sala.estado === 'encerrada' || sala.estado === 'abandonada';
        const final = resultado.jogadores.find((j) => j.assento === a.assento)!;
        return this.env.DB.prepare(
          'INSERT INTO partida_jogadores (partida, assento, usuario, nome, cor, pontos, resultado) VALUES (?, ?, ?, ?, ?, ?, ?)',
        ).bind(
          sala.id,
          a.assento,
          a.usuario,
          a.nome,
          a.cor,
          encerrada ? final.pontos : null,
          encerrada ? final.resultado : null,
        );
      }),
    ];
    if (
      (sala.estado === 'encerrada' || sala.estado === 'abandonada') &&
      meta.configMotor &&
      estado
    ) {
      const comandos = this.ctx.storage.sql
        .exec<{ comando: string }>('SELECT comando FROM comandos ORDER BY n')
        .toArray()
        .map((c) => JSON.parse(c.comando) as Comando);
      consultas.push(
        this.env.DB.prepare(
          `INSERT INTO partida_arquivo (partida, versao_esquema, config, sementes, comandos) VALUES (?, ?, ?, ?, ?) ON CONFLICT(partida) DO UPDATE SET versao_esquema = excluded.versao_esquema, config = excluded.config, sementes = excluded.sementes, comandos = excluded.comandos`,
        ).bind(
          sala.id,
          estado.versaoEsquema,
          JSON.stringify(meta.configMotor),
          JSON.stringify(meta.sementes),
          JSON.stringify(comandos),
        ),
      );
    }
    await this.env.DB.batch(consultas);
    meta.catalogoPendente = false;
    this.guardarMeta(meta);
  }
}
