/** Guarda sincronização do catálogo e arquivo final no D1; nunca decide regras ou transporte. */
import { carregarEstado, guardarMeta, listarComandos } from './armazenamento.js';
import { atualizarPresenca, mensagemFim } from './conexoes.js';
import type { MetaPartida } from './partida-modelo.js';
import { agendar } from './relogio.js';
import type { Env, Relogio } from './tipos.js';

type ContextoArquivo = { ctx: DurableObjectState; env: Env; relogio: Relogio };

export async function finalizarEntrada(
  contexto: ContextoArquivo,
  meta: MetaPartida,
): Promise<void> {
  atualizarPresenca(contexto, meta);
  guardarMeta(contexto.ctx, meta);
  // Agende antes da chamada externa: uma interrupção no D1 nunca perde a
  // obrigação de publicar o catálogo ou o arquivo final.
  await agendar(contexto, meta);
  if (meta.catalogoPendente) {
    try {
      await sincronizarCatalogo(contexto, meta);
    } catch (erro) {
      console.error('falhaCatalogo', erro);
    }
    await agendar(contexto, meta);
  }
}

async function sincronizarCatalogo(contexto: ContextoArquivo, meta: MetaPartida): Promise<void> {
  const sala = meta.sala;
  const estado = carregarEstado(contexto.ctx);
  const resultado = mensagemFim(meta, estado).resultado;
  const vencedor =
    estado?.vencedor === null || !estado
      ? null
      : (sala.assentos.find((assento) => assento.assento === estado.vencedor)?.usuario ?? null);
  const consultas = [
    contexto.env.DB.prepare(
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
    contexto.env.DB.prepare('DELETE FROM partida_jogadores WHERE partida = ?').bind(sala.id),
    ...sala.assentos.map((assento) => {
      const encerrada = sala.estado === 'encerrada' || sala.estado === 'abandonada';
      const final = resultado.jogadores.find((jogador) => jogador.assento === assento.assento)!;
      return contexto.env.DB.prepare(
        'INSERT INTO partida_jogadores (partida, assento, usuario, nome, cor, pontos, resultado) VALUES (?, ?, ?, ?, ?, ?, ?)',
      ).bind(
        sala.id,
        assento.assento,
        assento.usuario,
        assento.nome,
        assento.cor,
        encerrada ? final.pontos : null,
        encerrada ? final.resultado : null,
      );
    }),
  ];
  if ((sala.estado === 'encerrada' || sala.estado === 'abandonada') && meta.configMotor && estado) {
    consultas.push(
      contexto.env.DB.prepare(
        `INSERT INTO partida_arquivo (partida, versao_esquema, config, sementes, comandos) VALUES (?, ?, ?, ?, ?) ON CONFLICT(partida) DO UPDATE SET versao_esquema = excluded.versao_esquema, config = excluded.config, sementes = excluded.sementes, comandos = excluded.comandos`,
      ).bind(
        sala.id,
        estado.versaoEsquema,
        JSON.stringify(meta.configMotor),
        JSON.stringify(meta.sementes),
        JSON.stringify(listarComandos(contexto.ctx)),
      ),
    );
  }
  await contexto.env.DB.batch(consultas);
  meta.catalogoPendente = false;
  guardarMeta(contexto.ctx, meta);
}
