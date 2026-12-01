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
import { objeto } from '../mesa/dados';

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
  podeDesfazer: boolean;
}

const escolhasObrigatorias = new Set([
  'descartar',
  'moverCavalaria',
  'roubar',
  'escolherRecurso',
  'responderTroca',
  'cancelarTroca',
  'fecharTroca',
  'ativarTerreno',
]);

// A narração pode alcançar o jogo depois de uma reconexão ou sequência rápida de bots.
// O histórico completo permanece em eventos; estes limites só resumem efeitos visuais.
const maximoAnimacoesPendentes = 24;
const maximoAnimacoesRetomada = 6;

/** Classificação de apresentação; a disponibilidade continua vindo exclusivamente de acoes. */
export function escolhaObrigatoria(
  acoes: AcaoLegal[],
  visao?: VisaoDinamica | null,
  assento?: number | null,
): AcaoLegal | null {
  const proposta = objeto(objeto(visao?.modulos.comercio).proposta);
  const resposta =
    assento === null || assento === undefined ? undefined : objeto(proposta.respostas)[assento];
  return (
    acoes.find(
      (acao) =>
        escolhasObrigatorias.has(acao.tipo) &&
        acao.pagavel !== false &&
        !acao.motivo &&
        // O motor permite revisar uma resposta; isso não a torna novamente obrigatória.
        !(acao.tipo === 'responderTroca' && typeof resposta === 'boolean'),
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
  podeDesfazer: false,
});

export function criarArmazem(transporte: Transporte) {
  let estado = estadoInicial();
  const ouvintes = new Set<() => void>();
  let cancelarMensagens: (() => void) | null = null;
  let cancelarConexao: (() => void) | null = null;
  let cancelarLocal: (() => void) | null = null;
  let envio: {
    id: string | null;
    tipo: string;
    decisao: string | null;
    encerrada: boolean;
    escolha: Escolha | null;
  } | null = null;

  function decisaoColetiva(tipo: string): string | null {
    if (tipo !== 'responderTroca' && tipo !== 'descartar') return null;
    if (escolhaObrigatoria(estado.acoes, estado.visao, estado.assento)?.tipo !== tipo) return null;
    const origem = tipo === 'responderTroca' ? 'trocaProposta' : 'descartesExigidos';
    const evento = [...estado.eventos].reverse().find((evento) => evento.tipo === origem);
    return `${estado.visao?.turno}:${evento?.n ?? -1}`;
  }

  function atualizar(parcial: Partial<EstadoMesa>) {
    estado = { ...estado, ...parcial };
    for (const ouvinte of ouvintes) ouvinte();
  }

  function envioCorrespondente(id: string | null | undefined) {
    // Adaptadores síncronos podem responder antes de enviar() devolver o identificador.
    return envio && typeof id === 'string' && (envio.id === null || envio.id === id) ? envio : null;
  }

  function receber(mensagem: MensagemServidor) {
    if (mensagem.tipo === 'bemVindo' || mensagem.tipo === 'avanco') {
      const confirmado = mensagem.tipo === 'avanco' ? envioCorrespondente(mensagem.id) : null;
      // Confirmações repetidas reconhecem a intenção sem retroceder a fotografia.
      if (mensagem.n < estado.n && mensagem.tipo === 'avanco') {
        if (confirmado) {
          envio = null;
          atualizar({ enviando: false });
        }
        return;
      }
      const vistos = new Set(estado.eventos.map((evento) => evento.n));
      const novos = mensagem.eventos.filter((evento) => !vistos.has(evento.n));
      const obrigatoria = escolhaObrigatoria(
        mensagem.acoes,
        mensagem.visao,
        mensagem.tipo === 'bemVindo' ? mensagem.assento : estado.assento,
      );
      const mudouMomento =
        mensagem.visao?.fase !== estado.visao?.fase ||
        mensagem.visao?.turno !== estado.visao?.turno;
      const confirmouComando = confirmado !== null;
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
        ...(confirmouComando ? { enviando: false } : {}),
      });
      if (envio?.decisao !== null && envio) {
        envio.encerrada ||= decisaoColetiva(envio.tipo) !== envio.decisao;
      }
      if (confirmado && envio === confirmado) envio = null;
    } else if (mensagem.tipo === 'sala') {
      // Uma sala de espera nunca conserva uma mesa carregada por outro transporte.
      atualizar({
        sala: mensagem.sala,
        ...(mensagem.sala.estado === 'sala'
          ? { visao: null, geografia: null, acoes: [], escolha: null, obrigatoria: null }
          : {}),
      });
    } else if (mensagem.tipo === 'presenca') atualizar({ presenca: mensagem.assentos });
    else if (mensagem.tipo === 'recusa') {
      const correspondente = envioCorrespondente(mensagem.id);
      if (mensagem.id !== null && !correspondente) return;
      // Só uma fotografia autoritativa prova que a decisão enviada deixou de existir.
      // Uma recusa de formato, recursos ou conexão continua sendo apresentada.
      const vencida =
        correspondente?.encerrada &&
        (mensagem.erro.codigo === 'acaoIndisponivel' || mensagem.erro.codigo === 'semPendencia');
      if (correspondente) envio = null;
      atualizar({
        erro: vencida ? null : mensagem.erro,
        ...(correspondente ? { enviando: false } : {}),
        ...(!vencida && correspondente && !estado.escolha && !correspondente.encerrada
          ? { escolha: correspondente.escolha }
          : {}),
      });
    } else if (mensagem.tipo === 'fim')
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
      cancelarLocal =
        transporte.aoAtualizarLocal?.((atualizacao) => {
          if (atualizacao.tipo === 'desfazerDisponivel') {
            atualizar({ podeDesfazer: atualizacao.disponivel });
          } else {
            // O cursor local retrocede junto do instantâneo; eventos desfeitos não entram no diário.
            envio = null;
            estado = { ...estadoInicial(), conexao: estado.conexao, presenca: estado.presenca };
            receber(atualizacao.fotografia);
            atualizar({ animacoes: [] });
          }
        }) ?? null;
      transporte.conectar();
    },
    enviar(comando: Comando) {
      if (estado.enviando || estado.conexao !== 'conectado') return null;
      const proximoEnvio = {
        id: null as string | null,
        tipo: comando.tipo,
        decisao: decisaoColetiva(comando.tipo),
        encerrada: false,
        escolha: estado.escolha,
      };
      envio = proximoEnvio;
      atualizar({ enviando: true, erro: null, escolha: null, ultimoComando: comando });
      proximoEnvio.id = transporte.enviar(comando);
      return proximoEnvio.id;
    },
    enviarSala(acao: AcaoSala) {
      if (estado.erro) atualizar({ erro: null });
      transporte.enviarSala(acao);
    },
    desfazer() {
      if (!estado.podeDesfazer || estado.enviando || estado.conexao !== 'conectado') return;
      atualizar({ podeDesfazer: false, enviando: true, escolha: null, erro: null });
      transporte.desfazer?.();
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
      cancelarLocal?.();
      cancelarMensagens = null;
      cancelarConexao = null;
      cancelarLocal = null;
      transporte.fechar();
      envio = null;
      estado = estadoInicial();
      for (const ouvinte of ouvintes) ouvinte();
    },
  };
}

export type Armazem = ReturnType<typeof criarArmazem>;
export function useMesa(armazem: Armazem): EstadoMesa {
  return useSyncExternalStore(armazem.subscribe, armazem.getSnapshot, armazem.getSnapshot);
}
