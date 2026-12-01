import { criarBot, ORCAMENTO_LOCAL } from '@vivelas/bots';
import { BRASOES_ASSENTOS, CORES_ASSENTOS, resolverRegrasAtuais } from '@vivelas/conteudo';
import {
  acaoPadrao,
  acoesLegais,
  aplicar,
  criarPartida,
  eventosVisiveis,
  pendencias,
  visao,
} from '@vivelas/motor';
import type { Comando, Estado, Evento, EventoVisivel } from '@vivelas/motor';
import { CONFIG_SALA_PADRAO, separarVisao } from '@vivelas/protocolo';
import type {
  MensagemCliente,
  MensagemServidor,
  Prazo,
  ResultadoPartida,
  SalaPublica,
} from '@vivelas/protocolo';
import type { AtualizacaoLocal, ConfigLocal, Receber } from './tipos';
import { construcaoDesfazivel } from './desfazer';

/** Autoridade local: este módulo só é carregado pelo Worker em produção. */
export class SessaoLocal {
  private estado: Estado;
  private readonly sala: SalaPublica;
  private readonly bots: Record<number, ReturnType<typeof criarBot>> = {};
  private readonly comandos = new Map<string, MensagemServidor>();
  private eventos: EventoVisivel[] = [];
  private temporizador: ReturnType<typeof setTimeout> | null = null;
  private temporizadorPrazo: ReturnType<typeof setTimeout> | null = null;
  private prazos: Prazo[] = [];
  private encerrada = false;
  private sequenciaBot = 0x12345678;
  private instantaneo: { estado: Estado; eventos: EventoVisivel[]; id?: string } | null = null;

  constructor(
    private readonly config: ConfigLocal,
    nomesBots: readonly string[],
    private readonly receber: Receber,
    private readonly atualizarLocal: (atualizacao: AtualizacaoLocal) => void = () => {},
  ) {
    const quantidade = (config.bots ?? 3) + 1;
    const sementes = config.sementes ?? {
      mapa: config.sementeMapa ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
      jogo: crypto.getRandomValues(new Uint32Array(1))[0]!,
    };
    const regras = resolverRegrasAtuais('classico');
    for (let assento = 1; assento < quantidade; assento++) {
      const nivel = config.niveisBots?.[assento] ?? 'normal';
      if (!['facil', 'normal', 'dificil'].includes(nivel)) throw new Error('configuracaoInvalida');
      this.bots[assento] = criarBot({ nivel, simulacao: ORCAMENTO_LOCAL });
    }
    this.estado = criarPartida(
      {
        regras: { id: regras.id, versao: regras.versao, modulos: config.modulos ?? [] },
        mapa: { id: config.mapa ?? 'pequeno', opcoes: { estilo: config.estilo ?? 'sorteado' } },
        jogadores: Array.from({ length: quantidade }, (_, id) => ({ id, bot: id !== 0 })),
      },
      sementes,
    );
    this.sala = {
      id: '00000000000000000000000001',
      codigo: 'APARE23',
      estado: 'em_jogo',
      anfitriao: '00000000000000000000000002',
      pausada: false,
      niveisBotDisponiveis: ['facil', 'normal', 'dificil'],
      config: {
        ...structuredClone(CONFIG_SALA_PADRAO),
        regras: this.estado.regras,
        mapa: {
          ...this.estado.mapa,
          opcoes: { ...this.estado.mapa.opcoes, sementeMapa: sementes.mapa },
        },
        vagas: quantidade,
      },
      assentos: this.estado.jogadores.map((jogador) => ({
        assento: jogador.id,
        usuario: jogador.id === 0 ? '00000000000000000000000002' : null,
        nome: jogador.id === 0 ? config.nome : (nomesBots[jogador.id - 1] ?? String(jogador.id)),
        cor: CORES_ASSENTOS[jogador.id]!,
        brasao: BRASOES_ASSENTOS[jogador.id]!,
        bot: jogador.bot,
        ...(jogador.bot ? { nivelBot: config.niveisBots?.[jogador.id] ?? 'normal' } : {}),
        desistiu: false,
        faltas: 0,
      })),
    };
  }

  iniciar(desde = -1): void {
    this.atualizarPrazos();
    this.receber(this.fotografia(desde));
    this.atualizarLocal({ tipo: 'desfazerDisponivel', disponivel: this.instantaneo !== null });
    this.receber({
      v: 1,
      tipo: 'presenca',
      assentos: this.sala.assentos.map((assento) => ({
        assento: assento.assento,
        conectado: true,
        bot: assento.bot,
      })),
    });
    this.agendarBot();
  }

  private fotografia(desde = -1): Extract<MensagemServidor, { tipo: 'bemVindo' }> {
    const fotografia = separarVisao(visao(this.estado, 0));
    return {
      v: 1,
      tipo: 'bemVindo',
      assento: 0,
      sala: structuredClone(this.sala),
      ...fotografia,
      acoes: acoesLegais(this.estado, 0),
      prazos: structuredClone(this.prazos),
      n: this.estado.proximoEvento - 1,
      eventos: this.eventos.filter((evento) => evento.n > desde),
    };
  }

  desfazer(): void {
    if (this.encerrada || !this.instantaneo) return;
    const anterior = this.instantaneo;
    this.instantaneo = null;
    this.estado = anterior.estado;
    this.eventos = anterior.eventos;
    if (anterior.id)
      this.comandos.set(anterior.id, {
        v: 1,
        tipo: 'recusa',
        id: anterior.id,
        erro: { codigo: 'acaoIndisponivel' },
      });
    if (this.temporizador !== null) clearTimeout(this.temporizador);
    this.temporizador = null;
    this.atualizarPrazos();
    this.atualizarLocal({ tipo: 'restaurarLocal', fotografia: this.fotografia() });
    this.atualizarLocal({ tipo: 'desfazerDisponivel', disponivel: false });
    this.agendarBot();
  }

  processar(mensagem: MensagemCliente): void {
    if (this.encerrada) return;
    if (mensagem.tipo === 'ola') this.iniciar(mensagem.desde);
    if (mensagem.tipo === 'ping') this.receber({ v: 1, tipo: 'pong' });
    if (mensagem.tipo !== 'comando') return;
    const anterior = this.comandos.get(mensagem.id);
    if (anterior) {
      this.receber(anterior);
      return;
    }
    if (mensagem.comando.jogador !== 0) {
      this.receber({ v: 1, tipo: 'recusa', id: mensagem.id, erro: { codigo: 'jogadorInvalido' } });
      return;
    }
    this.executar(mensagem.comando, mensagem.id);
    this.agendarBot();
  }

  private executar(comando: Comando, id?: string): void {
    const antes = this.estado;
    this.instantaneo = null;
    this.atualizarLocal({ tipo: 'desfazerDisponivel', disponivel: false });
    const resultado = aplicar(this.estado, comando);
    if (!resultado.ok) {
      const mensagem: MensagemServidor = {
        v: 1,
        tipo: 'recusa',
        id: id ?? null,
        erro: resultado.erro,
      };
      if (id) this.comandos.set(id, mensagem);
      this.receber(mensagem);
      return;
    }
    if (construcaoDesfazivel(antes, resultado.estado, comando, resultado.eventos)) {
      this.instantaneo = {
        estado: structuredClone(antes),
        eventos: [...this.eventos],
        ...(id ? { id } : {}),
      };
    }
    this.estado = resultado.estado;
    this.atualizarPrazos();
    this.avancar(resultado.eventos, id);
    this.atualizarLocal({ tipo: 'desfazerDisponivel', disponivel: this.instantaneo !== null });
  }

  private avancar(eventos: Evento[], id?: string): void {
    const publicos = eventosVisiveis(eventos, 0);
    this.eventos.push(...publicos);
    const fotografia = separarVisao(visao(this.estado, 0));
    const mensagem: MensagemServidor = {
      v: 1,
      tipo: 'avanco',
      ...(id ? { id } : {}),
      n: this.estado.proximoEvento - 1,
      eventos: publicos,
      visao: fotografia.visao,
      acoes: acoesLegais(this.estado, 0),
      prazos: structuredClone(this.prazos),
    };
    if (id) this.comandos.set(id, mensagem);
    this.receber(mensagem);
    if (this.estado.fase === 'fim') {
      this.sala.estado = 'encerrada';
      const resultado: ResultadoPartida = {
        estado: 'encerrada',
        vencedor: this.estado.vencedor,
        jogadores: fotografia.visao.jogadores.map((jogador) => ({
          assento: Number(jogador.id),
          pontos: Number(jogador.pontosFinais ?? jogador.pontosTotais ?? jogador.pontos ?? 0),
          resultado: jogador.id === this.estado.vencedor ? 'vitoria' : 'derrota',
        })),
      };
      this.receber({ v: 1, tipo: 'fim', resultado });
    }
  }

  private agendarBot(): void {
    if (this.encerrada || this.temporizador !== null || this.estado.fase === 'fim') return;
    const pendencia = this.proximoBot();
    if (!pendencia) return;
    this.temporizador = setTimeout(() => {
      this.temporizador = null;
      // Uma decisão humana pode ter resolvido a pendência durante o intervalo.
      const proxima = this.proximoBot();
      if (!proxima || this.encerrada) return;
      const comando = this.bots[proxima.jogador]!.decidir(
        visao(this.estado, proxima.jogador),
        acoesLegais(this.estado, proxima.jogador),
        () => {
          this.sequenciaBot = (Math.imul(this.sequenciaBot, 1664525) + 1013904223) >>> 0;
          return this.sequenciaBot / 4294967296;
        },
      );
      this.executar(comando);
      this.agendarBot();
    }, this.config.intervaloBotMs ?? 400);
  }

  private proximoBot() {
    const atuais = pendencias(this.estado);
    const humanoRespondendo = atuais.some(
      (pendente) => pendente.jogador === 0 && pendente.tipo === 'responderTroca',
    );
    // Respostas e descartes dos bots continuam; só o encerramento aguarda o humano.
    return atuais.find(
      (pendente) => pendente.jogador !== 0 && !(pendente.tipo === 'troca' && humanoRespondendo),
    );
  }

  private atualizarPrazos(): void {
    const agora = Date.now();
    this.prazos = pendencias(this.estado)
      .filter(
        (pendente) =>
          pendente.jogador === 0 &&
          (pendente.tipo === 'responderTroca' || pendente.tipo === 'descartar'),
      )
      .map((pendente) => {
        const anterior = this.prazos.find((prazo) => prazo.tipo === pendente.tipo);
        const duracao =
          pendente.tipo === 'responderTroca'
            ? this.sala.config.relogio.trocaMs
            : this.sala.config.relogio.descarteMs;
        return { ...pendente, venceEm: anterior?.venceEm ?? agora + duracao };
      });
    if (this.temporizadorPrazo !== null) clearTimeout(this.temporizadorPrazo);
    this.temporizadorPrazo = null;
    const prazo = this.prazos[0];
    if (!prazo || this.encerrada) return;
    this.temporizadorPrazo = setTimeout(
      () => {
        this.temporizadorPrazo = null;
        const comando = acaoPadrao(this.estado, prazo.jogador);
        if (comando && !this.encerrada) this.executar(comando);
        this.agendarBot();
      },
      Math.max(0, prazo.venceEm - agora),
    );
  }

  fechar(): void {
    this.encerrada = true;
    if (this.temporizador !== null) clearTimeout(this.temporizador);
    if (this.temporizadorPrazo !== null) clearTimeout(this.temporizadorPrazo);
    this.temporizador = null;
    this.temporizadorPrazo = null;
  }
}
