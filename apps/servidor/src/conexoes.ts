/** Guarda WebSockets, presença e projeções enviadas; nunca aplica comandos ou escreve no D1. */
import { acoesLegais, eventosVisiveis, visao } from '@vivelas/motor';
import type { Erro, Estado, Evento } from '@vivelas/motor';
import { MAX_BYTES_MENSAGEM, separarVisao, VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import { carregarEstado, eventosDesde } from './armazenamento.js';
import type { AnexoConexao, MetaPartida } from './partida-modelo.js';
import { assentoDoUsuario, numeroFinal } from './partida-modelo.js';
import type { Relogio } from './tipos.js';

/** Proteções de transporte; limites de jogadores pertencem ao conjunto de regras. */
export const LIMITES_PARTIDA = {
  mensagemBytes: MAX_BYTES_MENSAGEM,
  mensagensPorSegundo: 30,
  conexoesPorUsuario: 3,
} as const;

type ContextoConexoes = { ctx: DurableObjectState; relogio: Relogio };

export function anexo(ws: WebSocket): AnexoConexao {
  return ws.deserializeAttachment() as AnexoConexao;
}

export function conexoes(ctx: DurableObjectState): WebSocket[] {
  return ctx.getWebSockets().filter((ws) => anexo(ws)?.aberta);
}

export function enviar(ws: WebSocket, mensagem: MensagemServidor): void {
  try {
    ws.send(JSON.stringify(mensagem));
  } catch {
    const dados = anexo(ws);
    dados.aberta = false;
    ws.serializeAttachment(dados);
  }
}

export function recusar(ws: WebSocket, id: string | null, erro: Erro): void {
  enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'recusa', id, erro });
}

export function avanco(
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

export function mensagemFim(
  meta: MetaPartida,
  estado: Estado | null,
): Extract<MensagemServidor, { tipo: 'fim' }> {
  return {
    v: VERSAO_PROTOCOLO,
    tipo: 'fim',
    resultado: {
      estado: meta.sala.estado === 'abandonada' ? 'abandonada' : 'encerrada',
      vencedor: estado?.vencedor ?? null,
      jogadores: meta.sala.assentos.map((assento) => {
        const publico = estado
          ? visao(estado, null).jogadores.find((jogador) => jogador.id === assento.assento)
          : null;
        const pontos = publico?.pontosFinais ?? publico?.pontosTotais ?? publico?.pontos ?? 0;
        return {
          assento: assento.assento,
          pontos: typeof pontos === 'number' ? pontos : 0,
          resultado:
            assento.desistiu || meta.sala.estado === 'abandonada'
              ? 'abandono'
              : estado?.vencedor === assento.assento
                ? 'vitoria'
                : 'derrota',
        };
      }),
    },
  };
}

export function enviarBoasVindas(
  contexto: ContextoConexoes,
  ws: WebSocket,
  meta: MetaPartida,
  desde: number,
): void {
  const estado = carregarEstado(contexto.ctx);
  const assento = assentoDoUsuario(meta, anexo(ws).usuario.id)?.assento ?? null;
  const projecao = estado ? separarVisao(visao(estado, assento)) : null;
  enviar(ws, {
    v: VERSAO_PROTOCOLO,
    tipo: 'bemVindo',
    assento,
    sala: meta.sala,
    geografia: projecao?.geografia ?? null,
    visao: projecao?.visao ?? null,
    acoes: estado && assento !== null ? acoesLegais(estado, assento) : [],
    prazos: meta.prazos,
    n: numeroFinal(estado),
    eventos: eventosVisiveis(eventosDesde(contexto.ctx, desde), assento),
  });
  if (meta.sala.estado === 'encerrada' || meta.sala.estado === 'abandonada')
    enviar(ws, mensagemFim(meta, estado));
}

export function transmitirFim(
  ctx: DurableObjectState,
  meta: MetaPartida,
  estado: Estado | null,
): void {
  const mensagem = mensagemFim(meta, estado);
  for (const ws of conexoes(ctx)) if (anexo(ws).saudou) enviar(ws, mensagem);
}

export function transmitirSala(ctx: DurableObjectState, meta: MetaPartida): void {
  for (const ws of conexoes(ctx))
    if (anexo(ws).saudou) enviar(ws, { v: VERSAO_PROTOCOLO, tipo: 'sala', sala: meta.sala });
}

export function transmitirPresenca(ctx: DurableObjectState, meta: MetaPartida): void {
  const conectados = new Set(conexoes(ctx).map((ws) => anexo(ws).usuario.id));
  const mensagem: MensagemServidor = {
    v: VERSAO_PROTOCOLO,
    tipo: 'presenca',
    assentos: meta.sala.assentos.map((assento) => ({
      assento: assento.assento,
      conectado: assento.usuario !== null && conectados.has(assento.usuario),
      bot: assento.bot,
    })),
  };
  for (const ws of conexoes(ctx)) if (anexo(ws).saudou) enviar(ws, mensagem);
}

export function atualizarPresenca(contexto: ContextoConexoes, meta: MetaPartida): void {
  const conectados = new Set(conexoes(contexto.ctx).map((ws) => anexo(ws).usuario.id));
  const humanoConectado = meta.sala.assentos.some(
    (assento) => assento.usuario !== null && !assento.desistiu && conectados.has(assento.usuario),
  );
  const agora = contexto.relogio.agora();
  if (humanoConectado) {
    meta.semHumanosDesde = null;
    if (meta.sala.pausada) {
      const suspenso = agora - (meta.pausadaEm ?? agora);
      meta.prazos.forEach((prazo) => {
        prazo.venceEm += suspenso;
      });
      if (meta.proximoBotEm !== null) meta.proximoBotEm = agora + meta.sala.config.relogio.botMs;
      meta.sala.pausada = false;
      meta.pausadaEm = null;
      transmitirSala(contexto.ctx, meta);
    }
  } else if (meta.semHumanosDesde === null) meta.semHumanosDesde = agora;
}
