import { useSyncExternalStore } from 'react';
import type { AcaoLegal, Comando, Erro, EventoVisivel, Json, Visao } from '@vivelas/motor';
import type {
  AcaoSala,
  MensagemServidor,
  Prazo,
  PresencaAssento,
  ResultadoPartida,
  SalaPublica,
  VisaoDinamica,
} from '@vivelas/protocolo';
import type { EstadoConexao, Transporte } from '../transporte/tipos';
import { iniciarEscolha } from '../mesa/escolhas';

export interface Escolha {
  tipo: string;
  acao?: AcaoLegal;
  parametros?: Record<string, Json>;
}

export interface EstadoMesa {
  visao: VisaoDinamica | null;
  geografia: Visao['geografia'] | null;
  acoes: AcaoLegal[];
  sala: SalaPublica | null;
  assento: number | null;
  prazos: Prazo[];
  presenca: PresencaAssento[];
  eventos: EventoVisivel[];
  animacoes: EventoVisivel[];
  n: number;
  conexao: EstadoConexao;
  erro: Erro | null;
  resultado: ResultadoPartida | null;
  escolha: Escolha | null;
  obrigatoria: AcaoLegal | null;
  enviando: boolean;
  ultimoComando: Comando | null;
}

const escolhasObrigatorias = new Set([
  'descartar',
  'moverCavalaria',
  'roubar',
  'escolherRecurso',
  'responderTroca',
  'ativarTerreno',
]);

// A narração pode alcançar o jogo depois de uma reconexão ou sequência rápida de bots.
// O histórico completo permanece em eventos; estes limites só resumem efeitos visuais.
const maximoAnimacoesPendentes = 24;
const maximoAnimacoesRetomada = 6;

/** Classificação de apresentação; a disponibilidade continua vindo exclusivamente de acoes. */
export function escolhaObrigatoria(acoes: AcaoLegal[]): AcaoLegal | null {
  return (
    acoes.find(
      (acao) => escolhasObrigatorias.has(acao.tipo) && acao.pagavel !== false && !acao.motivo,
    ) ?? null
  );
}

const estadoInicial = (): EstadoMesa => ({
  visao: null,
  geografia: null,
  acoes: [],
  sala: null,
  assento: null,
  prazos: [],
  presenca: [],
  eventos: [],
  animacoes: [],
  n: -1,
  conexao: 'desconectado',
  erro: null,
  resultado: null,
  escolha: null,
  obrigatoria: null,
  enviando: false,
  ultimoComando: null,
});

export function criarArmazem(transporte: Transporte) {
  let estado = estadoInicial();
  const ouvintes = new Set<() => void>();
  let cancelarMensagens: (() => void) | null = null;
  let cancelarConexao: (() => void) | null = null;

  function atualizar(parcial: Partial<EstadoMesa>) {
    estado = { ...estado, ...parcial };
    for (const ouvinte of ouvintes) ouvinte();
  }

  function receber(mensagem: MensagemServidor) {
    if (mensagem.tipo === 'bemVindo' || mensagem.tipo === 'avanco') {
      // Confirmações repetidas reconhecem a intenção sem retroceder a fotografia.
      if (mensagem.n < estado.n && mensagem.tipo === 'avanco') {
        if (mensagem.id) atualizar({ enviando: false });
        return;
      }
      const vistos = new Set(estado.eventos.map((evento) => evento.n));
      const novos = mensagem.eventos.filter((evento) => !vistos.has(evento.n));
      const obrigatoria = escolhaObrigatoria(mensagem.acoes);
      const mudouMomento =
        mensagem.visao?.fase !== estado.visao?.fase ||
        mensagem.visao?.turno !== estado.visao?.turno;
      const confirmouComando = mensagem.tipo === 'avanco' && !!mensagem.id;
      const escolhaAindaOferecida =
        !estado.escolha?.acao ||
        mensagem.acoes.some(
          (acao) => JSON.stringify(acao) === JSON.stringify(estado.escolha!.acao),
        );
      const conservaEscolha =
        obrigatoria !== null &&
        !mudouMomento &&
        estado.escolha?.tipo === obrigatoria.tipo &&
        JSON.stringify(estado.obrigatoria) === JSON.stringify(obrigatoria) &&
        !confirmouComando;
      atualizar({
        ...(mensagem.tipo === 'bemVindo'
          ? { sala: mensagem.sala, assento: mensagem.assento, geografia: mensagem.geografia }
          : {}),
        visao: mensagem.visao,
        acoes: mensagem.acoes,
        prazos: mensagem.prazos,
        n: Math.max(estado.n, mensagem.n),
        eventos: [...estado.eventos, ...novos],
        animacoes:
          mensagem.tipo === 'bemVindo'
            ? novos.slice(-maximoAnimacoesRetomada)
            : [...estado.animacoes, ...novos].slice(-maximoAnimacoesPendentes),
        obrigatoria,
        escolha: obrigatoria
          ? conservaEscolha
            ? estado.escolha
            : iniciarEscolha(obrigatoria)
          : estado.obrigatoria || mudouMomento || confirmouComando || !escolhaAindaOferecida
            ? null
            : estado.escolha,
        erro: null,
        ...(mensagem.tipo === 'avanco' && mensagem.id ? { enviando: false } : {}),
      });
    } else if (mensagem.tipo === 'sala') {
      // Uma sala de espera nunca conserva uma mesa carregada por outro transporte.
      atualizar({
        sala: mensagem.sala,
        ...(mensagem.sala.estado === 'sala'
          ? { visao: null, geografia: null, acoes: [], escolha: null, obrigatoria: null }
          : {}),
      });
    } else if (mensagem.tipo === 'presenca') atualizar({ presenca: mensagem.assentos });
    else if (mensagem.tipo === 'recusa') atualizar({ erro: mensagem.erro, enviando: false });
    else if (mensagem.tipo === 'fim')
      atualizar({
        resultado: mensagem.resultado,
        escolha: null,
        obrigatoria: null,
        enviando: false,
      });
  }

  return {
    getSnapshot: () => estado,
    subscribe(ouvinte: () => void) {
      ouvintes.add(ouvinte);
      return () => {
        ouvintes.delete(ouvinte);
      };
    },
    conectar() {
      if (cancelarMensagens) return;
      cancelarMensagens = transporte.aoReceber(receber);
      cancelarConexao = transporte.aoConexao((conexao) => atualizar({ conexao }));
      transporte.conectar();
    },
    enviar(comando: Comando) {
      if (estado.enviando || estado.conexao !== 'conectado') return null;
      atualizar({ enviando: true, erro: null, escolha: null, ultimoComando: comando });
      return transporte.enviar(comando);
    },
    enviarSala(acao: AcaoSala) {
      transporte.enviarSala(acao);
    },
    desistir() {
      transporte.desistir();
    },
    escolher(escolha: Escolha | null) {
      if (estado.obrigatoria && escolha?.tipo !== estado.obrigatoria.tipo) {
        atualizar({ escolha: iniciarEscolha(estado.obrigatoria) });
        return;
      }
      atualizar({ escolha });
    },
    consumirAnimacoes(quantidade?: number) {
      if (!estado.animacoes.length) return;
      atualizar({
        animacoes:
          quantidade === undefined
            ? []
            : estado.animacoes.slice(Math.max(0, Math.floor(quantidade))),
      });
    },
    limparErro() {
      atualizar({ erro: null });
    },
    fechar() {
      cancelarMensagens?.();
      cancelarConexao?.();
      cancelarMensagens = null;
      cancelarConexao = null;
      transporte.fechar();
      estado = estadoInicial();
      for (const ouvinte of ouvintes) ouvinte();
    },
  };
}

export type Armazem = ReturnType<typeof criarArmazem>;
export function useMesa(armazem: Armazem): EstadoMesa {
  return useSyncExternalStore(armazem.subscribe, armazem.getSnapshot, armazem.getSnapshot);
}
