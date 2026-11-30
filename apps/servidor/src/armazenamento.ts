/** Guarda meta, comandos, instantâneo, eventos e respostas; nunca decide sala ou relógio. */
import { aplicar, criarPartida, migrar } from '@vivelas/motor';
import type { Comando, Estado, Evento } from '@vivelas/motor';
import type { MensagemServidor } from '@vivelas/protocolo';
import type { MetaPartida } from './partida-modelo.js';

export function inicializarArmazenamento(ctx: DurableObjectState): void {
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

export function carregarMeta(ctx: DurableObjectState): MetaPartida | null {
  const linha = ctx.storage.sql
    .exec<{ valor: string }>("SELECT valor FROM meta WHERE chave = 'sala'")
    .toArray()[0];
  return linha ? (JSON.parse(linha.valor) as MetaPartida) : null;
}

export function guardarMeta(ctx: DurableObjectState, meta: MetaPartida): void {
  ctx.storage.sql.exec(
    "INSERT INTO meta (chave, valor) VALUES ('sala', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor",
    JSON.stringify(meta),
  );
}

export function guardarInstantaneo(ctx: DurableObjectState, estado: Estado, numero: number): void {
  ctx.storage.sql.exec(
    'INSERT INTO instantaneo (id, n, estado) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET n = excluded.n, estado = excluded.estado',
    numero,
    JSON.stringify(estado),
  );
}

/** O registro ordenado é a fonte de verdade; o instantâneo é dispensável. */
export function carregarEstado(ctx: DurableObjectState): Estado | null {
  const meta = carregarMeta(ctx);
  if (!meta?.configMotor) return null;
  const salvo = ctx.storage.sql
    .exec<{ n: number; estado: string }>('SELECT n, estado FROM instantaneo WHERE id = 1')
    .toArray()[0];
  let estado = salvo
    ? migrar(JSON.parse(salvo.estado))
    : criarPartida(meta.configMotor, meta.sementes);
  const comandos = ctx.storage.sql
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
    guardarInstantaneo(ctx, estado, comandos.at(-1)?.n ?? salvo?.n ?? -1);
  return estado;
}

export function proximoComando(ctx: DurableObjectState): number {
  return ctx.storage.sql
    .exec<{ n: number }>('SELECT COALESCE(MAX(n), -1) + 1 AS n FROM comandos')
    .one().n;
}

export function respostaPersistida(
  ctx: DurableObjectState,
  assento: number,
  id: string,
): string | null {
  return (
    ctx.storage.sql
      .exec<{ resposta: string }>(
        'SELECT resposta FROM respostas WHERE assento = ? AND id_cliente = ?',
        assento,
        id,
      )
      .toArray()[0]?.resposta ?? null
  );
}

export function guardarRecusa(
  ctx: DurableObjectState,
  assento: number,
  id: string,
  resposta: MensagemServidor,
): void {
  ctx.storage.sql.exec(
    'INSERT INTO respostas (assento, id_cliente, resposta) VALUES (?, ?, ?)',
    assento,
    id,
    JSON.stringify(resposta),
  );
}

export function guardarComando(
  ctx: DurableObjectState,
  dados: {
    numero: number;
    comando: Comando;
    id: string;
    humano: boolean;
    recebidoEm: number;
    eventos: Evento[];
    estado: Estado;
    meta: MetaPartida;
    resposta: MensagemServidor | null;
  },
): void {
  ctx.storage.transactionSync(() => {
    ctx.storage.sql.exec(
      'INSERT INTO comandos (n, assento, id_cliente, comando, recebido_em) VALUES (?, ?, ?, ?, ?)',
      dados.numero,
      dados.comando.jogador,
      dados.humano ? dados.id : `@${dados.id}`,
      JSON.stringify(dados.comando),
      dados.recebidoEm,
    );
    for (const evento of dados.eventos)
      ctx.storage.sql.exec(
        'INSERT INTO eventos (n, evento) VALUES (?, ?)',
        evento.n,
        JSON.stringify(evento),
      );
    guardarInstantaneo(ctx, dados.estado, dados.numero);
    guardarMeta(ctx, dados.meta);
    if (dados.resposta)
      ctx.storage.sql.exec(
        'INSERT INTO respostas (assento, id_cliente, resposta) VALUES (?, ?, ?)',
        dados.comando.jogador,
        dados.id,
        JSON.stringify(dados.resposta),
      );
  });
}

export function eventosDesde(ctx: DurableObjectState, desde: number): Evento[] {
  return ctx.storage.sql
    .exec<{ evento: string }>('SELECT evento FROM eventos WHERE n > ? ORDER BY n', desde)
    .toArray()
    .map((linha) => JSON.parse(linha.evento) as Evento);
}

export function listarComandos(ctx: DurableObjectState): Comando[] {
  return ctx.storage.sql
    .exec<{ comando: string }>('SELECT comando FROM comandos ORDER BY n')
    .toArray()
    .map((linha) => JSON.parse(linha.comando) as Comando);
}
