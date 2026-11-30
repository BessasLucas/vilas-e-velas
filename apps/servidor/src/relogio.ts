/** Guarda prazos, faltas, alarmes e decisões de bot; nunca autentica ou escreve no D1. */
import { botMinimo, criarBot, ORCAMENTO_SERVIDOR } from '@vivelas/bots';
import { acaoPadrao, acoesLegais, pendencias, visao } from '@vivelas/motor';
import type { Comando, Estado, Pendencia } from '@vivelas/motor';
import { guardarMeta, proximoComando } from './armazenamento.js';
import { transmitirFim, transmitirPresenca, transmitirSala } from './conexoes.js';
import type { MetaPartida } from './partida-modelo.js';
import type { Relogio } from './tipos.js';

/** A estratégia não guarda estado entre jogadas; uma instância serve a todas as mesas. */
const estrategias = {
  facil: criarBot({ nivel: 'facil', simulacao: ORCAMENTO_SERVIDOR }),
  normal: criarBot({ nivel: 'normal', simulacao: ORCAMENTO_SERVIDOR }),
  dificil: criarBot({ nivel: 'dificil', simulacao: ORCAMENTO_SERVIDOR }),
};

type ContextoRelogio = { ctx: DurableObjectState; relogio: Relogio };
type ExecutarComando = (
  meta: MetaPartida,
  anterior: Estado,
  comando: Comando,
  id: string,
  remetente: WebSocket | null,
) => Estado;

function ehBot(meta: MetaPartida, jogador: number): boolean {
  return meta.sala.assentos.some((assento) => assento.assento === jogador && assento.bot);
}

/** A política de tempo protege respostas humanas; a legalidade continua no motor. */
function aguardaHumano(
  meta: MetaPartida,
  pendencia: Pendencia,
  atuais: Pendencia[] = meta.prazos,
): boolean {
  return (
    pendencia.tipo === 'troca' &&
    ehBot(meta, pendencia.jogador) &&
    atuais.some((atual) => atual.tipo === 'responderTroca' && !ehBot(meta, atual.jogador))
  );
}

function proximoBot(meta: MetaPartida, estado: Estado): Pendencia | undefined {
  const atuais = pendencias(estado);
  // Descartes e respostas individuais não encerram a pendência dos outros assentos.
  return atuais.find(
    (pendencia) => ehBot(meta, pendencia.jogador) && !aguardaHumano(meta, pendencia, atuais),
  );
}

export function atualizarPrazos(
  relogioSistema: Relogio,
  meta: MetaPartida,
  estado: Estado,
  jogador?: number,
): void {
  const agora = relogioSistema.agora();
  const relogio = meta.sala.config.relogio;
  meta.prazos = pendencias(estado).map((pendencia) => {
    const anterior = meta.prazos.find(
      (prazo) => prazo.jogador === pendencia.jogador && prazo.tipo === pendencia.tipo,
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

export function atualizarBot(
  relogio: Relogio,
  meta: MetaPartida,
  estado: Estado | null,
  renovar = false,
): void {
  const existe = Boolean(estado && proximoBot(meta, estado));
  meta.proximoBotEm = existe
    ? !renovar && meta.proximoBotEm !== null
      ? meta.proximoBotEm
      : relogio.agora() + meta.sala.config.relogio.botMs
    : null;
}

export async function agendar(contexto: ContextoRelogio, meta: MetaPartida): Promise<void> {
  const agora = contexto.relogio.agora();
  const tempos: number[] = [];
  if (meta.catalogoPendente) tempos.push(agora + meta.sala.config.relogio.botMs);
  if (meta.sala.estado === 'em_jogo') {
    if (meta.semHumanosDesde !== null) {
      if (!meta.sala.pausada) tempos.push(meta.semHumanosDesde + meta.sala.config.relogio.pausaMs);
      tempos.push(meta.semHumanosDesde + meta.sala.config.relogio.abandonoMs);
    }
    if (!meta.sala.pausada) {
      tempos.push(
        ...meta.prazos.filter((prazo) => !aguardaHumano(meta, prazo)).map((prazo) => prazo.venceEm),
      );
      if (meta.proximoBotEm !== null) tempos.push(meta.proximoBotEm);
    }
  }
  if (tempos.length) await contexto.ctx.storage.setAlarm(Math.max(agora + 1, Math.min(...tempos)));
  else await contexto.ctx.storage.deleteAlarm();
}

export function processarAlarme(
  contexto: ContextoRelogio,
  meta: MetaPartida,
  estadoInicial: Estado | null,
  executarComando: ExecutarComando,
): void {
  const agora = contexto.relogio.agora();
  let estado = estadoInicial;
  if (meta.sala.estado === 'em_jogo' && meta.semHumanosDesde !== null) {
    if (agora >= meta.semHumanosDesde + meta.sala.config.relogio.abandonoMs) {
      meta.sala.estado = 'abandonada';
      meta.encerradaEm = agora;
      meta.catalogoPendente = true;
      meta.prazos = [];
      meta.proximoBotEm = null;
      guardarMeta(contexto.ctx, meta);
      transmitirFim(contexto.ctx, meta, estado);
    } else if (
      !meta.sala.pausada &&
      agora >= meta.semHumanosDesde + meta.sala.config.relogio.pausaMs
    ) {
      meta.sala.pausada = true;
      meta.pausadaEm = agora;
      guardarMeta(contexto.ctx, meta);
      transmitirSala(contexto.ctx, meta);
    }
  }
  if (estado && meta.sala.estado === 'em_jogo' && !meta.sala.pausada) {
    // Uma decisão expirada pode remover a pendência seguinte.
    // No mesmo instante, recusas por prazo antecedem o encerramento do proponente.
    const vencidos = meta.prazos
      .filter((prazo) => prazo.venceEm <= agora)
      .sort((a, b) => Number(a.tipo === 'troca') - Number(b.tipo === 'troca'));
    for (const prazo of vencidos) {
      if (aguardaHumano(meta, prazo, pendencias(estado))) continue;
      if (
        !meta.prazos.some(
          (atual) =>
            atual.jogador === prazo.jogador &&
            atual.tipo === prazo.tipo &&
            atual.venceEm === prazo.venceEm,
        )
      )
        continue;
      const comando = acaoPadrao(estado, prazo.jogador);
      const assento = meta.sala.assentos.find((atual) => atual.assento === prazo.jogador);
      if (!comando || !assento) continue;
      assento.faltas++;
      if (assento.faltas >= 3) assento.bot = true;
      estado = executarComando(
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
      const pendente = proximoBot(meta, estado);
      if (pendente) {
        const visaoDoBot = visao(estado, pendente.jogador);
        const acoesDoBot = acoesLegais(estado, pendente.jogador);
        const sorteio = (): number => crypto.getRandomValues(new Uint32Array(1))[0]! / 0x100000000;
        let comando;
        try {
          const assento = meta.sala.assentos.find((atual) => atual.assento === pendente.jogador);
          const nivel = assento?.usuario === null ? (assento.nivelBot ?? 'normal') : 'normal';
          comando = estrategias[nivel].decidir(visaoDoBot, acoesDoBot, sorteio);
        } catch (erro) {
          // A estratégia nunca pode parar a mesa: na falha, joga-se o mínimo.
          console.error('falhaBot', erro);
          comando = botMinimo.decidir(visaoDoBot, acoesDoBot, sorteio);
        }
        estado = executarComando(
          meta,
          estado,
          comando,
          `bot:${proximoComando(contexto.ctx)}`,
          null,
        );
      }
      atualizarBot(contexto.relogio, meta, estado, true);
    }
    guardarMeta(contexto.ctx, meta);
    transmitirPresenca(contexto.ctx, meta);
  }
}
