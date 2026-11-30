/** Guarda aplicação, idempotência e transmissão de avanço; nunca administra sala ou alarmes. */
import { aplicar } from '@vivelas/motor';
import type { Comando, Estado } from '@vivelas/motor';
import { VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import {
  carregarEstado,
  guardarComando,
  guardarRecusa,
  proximoComando,
  respostaPersistida,
} from './armazenamento.js';
import {
  anexo,
  avanco,
  conexoes,
  enviar,
  transmitirFim,
  transmitirPresenca,
  transmitirSala,
} from './conexoes.js';
import type { MetaPartida } from './partida-modelo.js';
import { assentoDoUsuario, falhar } from './partida-modelo.js';
import { atualizarBot, atualizarPrazos } from './relogio.js';
import type { Relogio } from './tipos.js';

type ContextoExecucao = { ctx: DurableObjectState; relogio: Relogio };

export function comandoHumano(
  contexto: ContextoExecucao,
  meta: MetaPartida,
  ws: WebSocket,
  id: string,
  comando: Comando,
): void {
  const assento = assentoDoUsuario(meta, anexo(ws).usuario.id);
  if (!assento) falhar('semAssento');
  if (comando.jogador !== assento.assento) falhar('jogadorIncorreto');
  const salva = respostaPersistida(contexto.ctx, assento.assento, id);
  if (salva) {
    ws.send(salva);
    return;
  }
  if (meta.sala.estado !== 'em_jogo') falhar('partidaNaoIniciada');
  if (assento.desistiu) falhar('jogadorDesistiu');
  const estado = carregarEstado(contexto.ctx);
  if (!estado) falhar('partidaNaoIniciada');
  executarComando(contexto, meta, estado, comando, id, ws);
}

export function executarComando(
  contexto: ContextoExecucao,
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
      guardarRecusa(contexto.ctx, comando.jogador, id, recusa);
      enviar(remetente, recusa);
    } else throw new Error('botOuPadraoInvalido');
    return anterior;
  }
  const estado = resultado.estado;
  const retomando =
    remetente !== null &&
    meta.sala.assentos.some(
      (assento) => assento.assento === comando.jogador && (assento.bot || assento.faltas > 0),
    );
  if (remetente) {
    const assento = meta.sala.assentos.find((atual) => atual.assento === comando.jogador)!;
    assento.bot = false;
    assento.faltas = 0;
  }
  atualizarPrazos(contexto.relogio, meta, estado, comando.jogador);
  atualizarBot(contexto.relogio, meta, estado, true);
  if (estado.fase === 'fim') {
    meta.sala.estado = 'encerrada';
    meta.encerradaEm = contexto.relogio.agora();
    meta.catalogoPendente = true;
  }
  const numero = proximoComando(contexto.ctx);
  const resposta = remetente ? avanco(meta, estado, comando.jogador, resultado.eventos, id) : null;
  guardarComando(contexto.ctx, {
    numero,
    comando,
    id,
    humano: remetente !== null,
    recebidoEm: contexto.relogio.agora(),
    eventos: resultado.eventos,
    estado,
    meta,
    resposta,
  });
  for (const ws of conexoes(contexto.ctx)) {
    if (!anexo(ws).saudou) continue;
    const observador = assentoDoUsuario(meta, anexo(ws).usuario.id)?.assento ?? null;
    enviar(
      ws,
      ws === remetente && resposta ? resposta : avanco(meta, estado, observador, resultado.eventos),
    );
  }
  if (retomando) {
    transmitirSala(contexto.ctx, meta);
    transmitirPresenca(contexto.ctx, meta);
  }
  if (estado.fase === 'fim') transmitirFim(contexto.ctx, meta, estado);
  return estado;
}
