import type { ConfigSala, ResumoPartida } from '@vivelas/protocolo';
import type { Credencial } from './identidade.js';
import type { Usuario } from './tipos.js';
import { codigoConvite, ulid } from './identificadores.js';

export const MAX_SALAS_ABERTAS = 3;

export async function aparelhoConhecido(
  db: D1Database,
  sujeito: string,
  vistoDesde: number,
): Promise<boolean> {
  const usuario = await db
    .prepare(
      "SELECT id FROM usuarios WHERE provedor = 'aparelho' AND sujeito = ?1 AND visto_em > ?2",
    )
    .bind(sujeito, vistoDesde)
    .first();
  return usuario !== null;
}

export async function obterUsuario(
  db: D1Database,
  credencial: Credencial,
  agora: number,
): Promise<Usuario> {
  // UPSERT conserva id/nome do usuário inclusive em logins simultâneos.
  const usuario = await db
    .prepare(
      `
    INSERT INTO usuarios (id, provedor, sujeito, email, nome, criado_em, visto_em)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
    ON CONFLICT (provedor, sujeito) DO UPDATE SET email = excluded.email, visto_em = excluded.visto_em
    RETURNING id, nome
  `,
    )
    .bind(
      ulid(agora),
      credencial.provedor,
      credencial.sujeito,
      credencial.email,
      credencial.nome,
      agora,
    )
    .first<Usuario>();
  if (!usuario) throw new Error('usuarioNaoPersistido');
  return usuario;
}

export async function listarPartidas(
  db: D1Database,
  usuario: string,
  historico: boolean,
): Promise<ResumoPartida[]> {
  const estados = historico ? ['encerrada', 'abandonada'] : ['sala', 'em_jogo'];
  const { results } = await db
    .prepare(
      `
    SELECT DISTINCT p.id, p.codigo, p.estado, p.criada_em AS criadaEm,
      p.iniciada_em AS iniciadaEm, p.encerrada_em AS encerradaEm, p.vencedor
    FROM partidas p LEFT JOIN partida_jogadores j ON j.partida = p.id
    WHERE (j.usuario = ?1 OR p.anfitriao = ?1) AND p.estado IN (?2, ?3)
    ORDER BY p.criada_em DESC LIMIT 100
  `,
    )
    .bind(usuario, ...estados)
    .all<ResumoPartida>();
  return results;
}

export async function reservarSala(
  db: D1Database,
  usuario: string,
  config: ConfigSala,
  agora: number,
): Promise<{ id: string; codigo: string } | null> {
  for (let tentativa = 0; tentativa < 5; tentativa++) {
    const id = ulid(agora),
      codigo = codigoConvite();
    // Contagem e reserva na mesma instrução evitam ultrapassar o limite sob concorrência.
    const resultado = await db
      .prepare(
        `
      INSERT INTO partidas (id,codigo,estado,regras_id,regras_versao,modulos,opcoes,anfitriao,criada_em)
      SELECT ?1, ?2, 'sala', ?3, ?4, ?5, ?6, ?7, ?8
      WHERE (SELECT COUNT(*) FROM partidas WHERE anfitriao = ?7 AND estado IN ('sala','em_jogo')) < ?9
      ON CONFLICT (codigo) DO NOTHING
    `,
      )
      .bind(
        id,
        codigo,
        config.regras.id,
        config.regras.versao,
        JSON.stringify(config.regras.modulos),
        JSON.stringify(config),
        usuario,
        agora,
        MAX_SALAS_ABERTAS,
      )
      .run();
    if (resultado.meta.changes === 1) return { id, codigo };
    const limite = await db
      .prepare(
        "SELECT COUNT(*) AS quantidade FROM partidas WHERE anfitriao = ?1 AND estado IN ('sala','em_jogo')",
      )
      .bind(usuario)
      .first<{ quantidade: number }>();
    if ((limite?.quantidade ?? 0) >= MAX_SALAS_ABERTAS) return null;
  }
  throw new Error('codigoIndisponivel');
}
