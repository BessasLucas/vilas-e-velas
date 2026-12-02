import { afterEach, describe, expect, it, vi } from 'vitest';
import { acoesLegais, aplicar } from '@vivelas/motor';
import type { AcaoLegal, Json, Visao } from '@vivelas/motor';
import { validarMensagemCliente, validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemCliente, MensagemServidor } from '@vivelas/protocolo';
import { criarArmazem } from '../armazem';
import type { Armazem, Escolha } from '../armazem';
import { TransporteLocal } from '../transporte/local';
import type { PortaWorkerLocal } from '../transporte/local';
import { TransporteOnline } from '../transporte/online';
import { SessaoLocal } from '../transporte/sessao-local';
import type { ConfigLocal, PedidoWorker, Transporte } from '../transporte/tipos';
import {
  acoesDisponiveis,
  comandoDaEscolha,
  iniciarEscolha,
  lugaresDisponiveis,
  selecionarLugar,
} from './escolhas';
import { lista, numero, objeto, parametroMapa } from './dados';
import { criarCenario } from '../../test/cenarios';

/** As entregas atravessam uma fila e uma cópia JSON, como Worker e WebSocket reais. */
class FilaMensagens {
  private fila: (() => void)[] = [];
  adiar(tarefa: () => void) {
    this.fila.push(tarefa);
  }
  entregar() {
    while (this.fila.length) this.fila.shift()!();
  }
}

class WorkerNaMemoria implements PortaWorkerLocal {
  onmessage: PortaWorkerLocal['onmessage'] = null;
  onerror: PortaWorkerLocal['onerror'] = null;
  sessao!: SessaoLocal;
  constructor(readonly fila: FilaMensagens) {}
  postMessage(pedido: PedidoWorker) {
    const copia = structuredClone(pedido);
    this.fila.adiar(() => {
      if (copia.tipo === 'iniciar') {
        this.sessao = new SessaoLocal(copia.config, copia.nomesBots, (mensagem) => {
          const fotografia = structuredClone(mensagem);
          this.fila.adiar(() =>
            this.onmessage?.({ data: fotografia } as MessageEvent<MensagemServidor>),
          );
        });
        this.sessao.iniciar();
      } else if (copia.tipo === 'desfazer') this.sessao.desfazer();
      else this.sessao.processar(copia.mensagem);
    });
  }
  terminate() {
    this.sessao.fechar();
  }
}

/** Autoridade real em memória, com protocolo validado nas duas direções e reconexão. */
function servidorNaMemoria(config: ConfigLocal, fila: FilaMensagens) {
  let socketAtual: SocketNaMemoria | null = null;
  let perderProximaConfirmacao = false;
  const comandos: Extract<MensagemCliente, { tipo: 'comando' }>[] = [];
  const sessao = new SessaoLocal(config, ['Bento', 'Cecília', 'Davi'], (mensagem) => {
    expect(validarMensagemServidor(mensagem).ok).toBe(true);
    if (perderProximaConfirmacao && mensagem.tipo === 'avanco' && mensagem.id) {
      perderProximaConfirmacao = false;
      socketAtual?.close();
      return;
    }
    const socket = socketAtual;
    const serializada = JSON.stringify(mensagem);
    fila.adiar(() => {
      if (socket?.readyState === SocketNaMemoria.OPEN) socket.onmessage?.({ data: serializada });
    });
  });
  function registrar(socket: SocketNaMemoria) {
    socketAtual = socket;
  }
  class SocketNaMemoria {
    static OPEN = 1;
    readyState = 0;
    onopen: (() => void) | null = null;
    onclose: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onmessage: ((evento: { data: string }) => void) | null = null;
    constructor() {
      registrar(this);
      fila.adiar(() => {
        this.readyState = SocketNaMemoria.OPEN;
        this.onopen?.();
      });
    }
    send(texto: string) {
      const validada = validarMensagemCliente(JSON.parse(texto));
      if (!validada.ok) throw new Error(`Protocolo recusado: ${JSON.stringify(validada.erro)}`);
      const mensagem = validada.valor;
      if (mensagem.tipo === 'comando') comandos.push(mensagem);
      fila.adiar(() => sessao.processar(mensagem));
    }
    close() {
      this.readyState = 3;
      this.onclose?.();
    }
  }
  vi.stubGlobal('WebSocket', SocketNaMemoria);
  return {
    sessao,
    comandos,
    perderConfirmacao() {
      perderProximaConfirmacao = true;
    },
    fechar: () => sessao.fechar(),
  };
}

function sorteador(semente: number) {
  return () => {
    semente = (Math.imul(semente, 1664525) + 1013904223) >>> 0;
    return semente / 4294967296;
  };
}
function sortear<T>(itens: T[], sorteio: () => number): T {
  if (!itens.length) throw new Error('Nenhuma alternativa oferecida');
  return itens[Math.floor(sorteio() * itens.length)]!;
}

/** Decide entre opções que a tela oferece, sem bot, padrao ou comando fabricado pelo teste. */
function preencherEscolha(
  acao: AcaoLegal,
  sorteio: () => number,
  geografia: Visao['geografia'],
): Escolha {
  let escolha = iniciarEscolha(acao, { aguardarLugar: true });
  const mapa = parametroMapa(acao);
  for (const [parametro, alternativas] of Object.entries(acao.alvos ?? {})) {
    if (parametro === mapa) {
      const lugares = lugaresDisponiveis(geografia, [acao], acao);
      expect(lugares.map((lugar) => lugar.valor)).toEqual(alternativas);
      expect(lugares.every((lugar) => Number.isFinite(lugar.x) && Number.isFinite(lugar.y))).toBe(
        true,
      );
      escolha = selecionarLugar(escolha, sortear(lugares, sorteio))!;
    } else
      escolha = {
        ...escolha,
        parametros: { ...escolha.parametros, [parametro]: sortear(alternativas, sorteio) },
      };
  }
  if (acao.tipo === 'descartar') {
    const maximos = objeto(acao.limites?.maximos);
    const recursos: Record<string, Json> = {};
    for (let restante = numero(acao.limites?.quantidade); restante > 0; restante--) {
      const recurso = sortear(
        Object.keys(maximos).filter(
          (recurso) => numero(recursos[recurso]) < numero(maximos[recurso]),
        ),
        sorteio,
      );
      recursos[recurso] = numero(recursos[recurso]) + 1;
    }
    escolha = { ...escolha, parametros: { ...escolha.parametros, recursos } };
  }
  if (acao.tipo === 'proporTroca') {
    const limites = acao.limites ?? {};
    const oferta = sortear(
      Object.entries(objeto(limites.ofertaMaxima)).filter(
        ([, n]) => numero(n) >= numero(limites.minimoPorMao),
      ),
      sorteio,
    )[0];
    const pedido = sortear(
      lista(limites.recursos)
        .map(String)
        .filter((recurso) => recurso !== oferta),
      sorteio,
    );
    escolha = {
      ...escolha,
      parametros: {
        ...escolha.parametros,
        oferta: { [oferta]: numero(limites.minimoPorMao) },
        pedido: { [pedido]: numero(limites.minimoPorMao) },
      },
    };
  }
  return escolha;
}

function conferirFotografia(armazem: Armazem, sessao: SessaoLocal) {
  const mesa = armazem.getSnapshot();
  // A autoridade é o oráculo; ler o estado privado aqui evita adicionar acesso ao cliente real.
  const estadoAutoridade = sessao['estado'];
  expect(mesa.acoes).toEqual(acoesLegais(estadoAutoridade, 0));
  expect(mesa.visao?.fase).toBe(estadoAutoridade.fase);
  expect(mesa.visao?.construcoes).toEqual(estadoAutoridade.construcoes);
  expect(mesa.visao?.ligacoes).toEqual(estadoAutoridade.ligacoes);
  expect(mesa.erro).toBeNull();
  if (mesa.escolha?.acao) expect(mesa.acoes).toContainEqual(mesa.escolha.acao);
}

const formatos = ['pequeno', 'medio', 'grande'];
const expansoes = [[], ['bando'], ['contratos'], ['bando', 'contratos']];
const casos = formatos.flatMap((mapa) =>
  expansoes.map((modulos) => ({ mapa, modulos, descricao: modulos.join('+') || 'base' })),
);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

for (const caminho of ['local', 'online'] as const) {
  describe(`recusa de decisão vencida pelo transporte ${caminho}`, () => {
    it.each(['troca', 'descarte'] as const)(
      '%s vencido entre envio e processamento segue a fotografia atual',
      (cenario) => {
        vi.useFakeTimers();
        const fila = new FilaMensagens();
        const config: ConfigLocal = { nome: 'Ana', bots: 2, sementes: { mapa: 17, jogo: 23 } };
        const worker = new WorkerNaMemoria(fila);
        const servidor = caminho === 'online' ? servidorNaMemoria(config, fila) : null;
        const transporte =
          caminho === 'local'
            ? new TransporteLocal(config, () => worker)
            : new TransporteOnline({ partidaId: 'coletiva', origem: 'http://localhost' });
        const armazem = criarArmazem(transporte);
        try {
          armazem.conectar();
          fila.entregar();
          const sessao = servidor?.sessao ?? worker.sessao;
          sessao['estado'] = criarCenario(cenario).estado;
          sessao.iniciar();
          fila.entregar();
          const acao = armazem.getSnapshot().obrigatoria!;
          const escolha = preencherEscolha(acao, () => 0, armazem.getSnapshot().geografia!);
          armazem.escolher(escolha);
          armazem.enviar(comandoDaEscolha(escolha, 0)!);
          // O prazo vence na autoridade enquanto o comando ainda atravessa a fila.
          sessao['executar']({ tipo: 'padrao', jogador: 0 });
          if (cenario === 'troca') sessao['executar']({ tipo: 'cancelarTroca', jogador: 1 });
          fila.entregar();
          conferirFotografia(armazem, sessao);
          expect(armazem.getSnapshot().escolha).toBeNull();
          expect(armazem.getSnapshot().obrigatoria).toBeNull();
          expect(armazem.getSnapshot().enviando).toBe(false);
        } finally {
          armazem.fechar();
          servidor?.fechar();
        }
      },
    );
  });
  describe(`partida completa pelo transporte ${caminho}, armazém e escolhas da tela`, () => {
    it.each(casos)(
      '$mapa / $descricao chega ao fim e atualiza cada fotografia',
      ({ mapa, modulos }) => {
        vi.useFakeTimers();
        const fila = new FilaMensagens();
        const config: ConfigLocal = {
          nome: 'Navegante',
          mapa,
          modulos,
          bots: 3,
          sementes: { mapa: 17, jogo: 23 },
          intervaloBotMs: 1,
        };
        const worker = new WorkerNaMemoria(fila);
        const servidor = caminho === 'online' ? servidorNaMemoria(config, fila) : null;
        const transporte: Transporte =
          caminho === 'local'
            ? new TransporteLocal(config, () => worker)
            : new TransporteOnline({
                partidaId: 'mesa-integracao',
                origem: 'http://localhost:5173',
              });
        const armazem = criarArmazem(transporte);
        armazem.conectar();
        fila.entregar();
        const sessao = servidor?.sessao ?? worker.sessao;
        const sorteio = sorteador(12345);
        let comandos = 0;
        let passos = 0;
        const tipos = new Set<string>();
        try {
          while (armazem.getSnapshot().visao?.fase !== 'fim' && passos++ < 20000) {
            const mesa = armazem.getSnapshot();
            const disponiveis = mesa.obrigatoria
              ? [mesa.obrigatoria]
              : acoesDisponiveis(mesa.acoes).filter((acao) => acao.tipo !== 'padrao');
            if (disponiveis.length) {
              const acao = sortear(disponiveis, sorteio);
              const escolha = preencherEscolha(acao, sorteio, mesa.geografia!);
              armazem.escolher(escolha);
              const comando = comandoDaEscolha(armazem.getSnapshot().escolha, mesa.assento);
              expect(comando, JSON.stringify({ acao, escolha })).not.toBeNull();
              tipos.add(comando!.tipo);
              expect(armazem.enviar(comando!)).not.toBeNull();
              expect(armazem.getSnapshot().enviando).toBe(true);
              fila.entregar();
              expect(armazem.getSnapshot().enviando).toBe(false);
              conferirFotografia(armazem, sessao);
              comandos++;
            }
            // O relógio dos bots também anda quando o humano pode cancelar uma troca.
            vi.advanceTimersByTime(1);
            fila.entregar();
            conferirFotografia(armazem, sessao);
          }
          expect(
            armazem.getSnapshot().visao?.fase,
            `${mapa}/${modulos}: ${passos} passos, ${comandos} comandos humanos`,
          ).toBe('fim');
          expect(armazem.getSnapshot().resultado?.estado).toBe('encerrada');
          expect(tipos.has('colocarCasaInicial')).toBe(true);
          expect(tipos.has('colocarLigacaoInicial')).toBe(true);
          expect(tipos.has('rolar')).toBe(true);
        } finally {
          armazem.fechar();
          servidor?.fechar();
        }
      },
      30000,
    );
  });
}

describe('fundação e retomada com o protocolo online', () => {
  it('retoma Casa confirmada sem repetir a peça e monta aresta com rota ou barco', () => {
    vi.useFakeTimers();
    const fila = new FilaMensagens();
    // Semente em que Ana (assento 0) vence o sorteio da ordem e funda a primeira Casa.
    const servidor = servidorNaMemoria(
      { nome: 'Ana', bots: 1, sementes: { mapa: 17, jogo: 24 }, intervaloBotMs: 1 },
      fila,
    );
    const armazem = criarArmazem(
      new TransporteOnline({ partidaId: 'mesa', origem: 'http://localhost' }),
    );
    try {
      armazem.conectar();
      fila.entregar();
      const casa = preencherEscolha(
        armazem.getSnapshot().acoes[0]!,
        () => 0,
        armazem.getSnapshot().geografia!,
      );
      armazem.escolher(casa);
      servidor.perderConfirmacao();
      armazem.enviar(comandoDaEscolha(casa, 0)!);
      fila.entregar();
      expect(armazem.getSnapshot().conexao).toBe('reconectando');
      vi.advanceTimersByTime(500);
      fila.entregar();
      conferirFotografia(armazem, servidor.sessao);
      expect(servidor.comandos).toHaveLength(2);
      expect(servidor.comandos[1]).toEqual(servidor.comandos[0]);
      expect(
        armazem.getSnapshot().eventos.filter((evento) => evento.tipo === 'casaFundada'),
      ).toHaveLength(1);
      expect(armazem.getSnapshot().escolha).toBeNull();
      for (const acao of armazem
        .getSnapshot()
        .acoes.filter((acao) => acao.tipo === 'colocarLigacaoInicial')) {
        const escolha = preencherEscolha(acao, () => 0, armazem.getSnapshot().geografia!);
        const comando = comandoDaEscolha(escolha, 0)!;
        expect(comando.tipo).toBe('colocarLigacaoInicial');
        expect(acao.alvos!.aresta).toContain(comando.aresta);
        expect(acao.alvos!.peca).toContain(comando.peca);
        expect(aplicar(servidor.sessao['estado'], comando).ok).toBe(true);
      }
      const ligacao = preencherEscolha(
        armazem.getSnapshot().acoes[0]!,
        () => 0,
        armazem.getSnapshot().geografia!,
      );
      armazem.enviar(comandoDaEscolha(ligacao, 0)!);
      fila.entregar();
      conferirFotografia(armazem, servidor.sessao);
      expect(armazem.getSnapshot().erro).toBeNull();
    } finally {
      armazem.fechar();
      servidor.fechar();
    }
  });
});
