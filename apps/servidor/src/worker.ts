import { validarAlterarNome, validarCriarSala } from '@vivelas/protocolo';
import { resolverMapa, resolverRegras } from '@vivelas/conteudo';
import { AccessCloudflare } from './identidade.js';
import type { Identidade } from './identidade.js';
import { IdentidadeAparelho } from './identidade-aparelho.js';
import { listarPartidas, obterUsuario, reservarSala } from './catalogo.js';
import { FalhaHttp, erroHttp, lerJson } from './http.js';
import type { Env, Relogio } from './tipos.js';
import { relogioSistema } from './tipos.js';
export { PartidaDO } from './partida.js';

// O cache contém somente o resolvedor de chaves públicas, nunca estado de partidas.
const identidades = new Map<string, Identidade>();

type ReservaPersistida = {
  id: string;
  codigo: string;
  opcoes: string;
  anfitriao: string;
  nome: string;
};

/** Uma reserva D1 continua recuperável mesmo se a primeira chamada ao objeto falhar. */
async function inicializarReserva(env: Env, reserva: ReservaPersistida): Promise<void> {
  const resposta = await env.PARTIDA.getByName(reserva.id).fetch(
    new Request('https://partida/inicializar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: reserva.id,
        codigo: reserva.codigo,
        usuario: { id: reserva.anfitriao, nome: reserva.nome },
        config: JSON.parse(reserva.opcoes) as unknown,
      }),
    }),
  );
  if (!resposta.ok) throw new Error('salaNaoInicializada');
}

async function encontrarReserva(
  env: Env,
  valor: string,
  porCodigo = false,
): Promise<ReservaPersistida | null> {
  const coluna = porCodigo ? 'codigo' : 'id';
  return env.DB.prepare(
    `SELECT p.id, p.codigo, p.opcoes, p.anfitriao, u.nome
    FROM partidas p JOIN usuarios u ON u.id = p.anfitriao WHERE p.${coluna} = ?1`,
  )
    .bind(valor)
    .first<ReservaPersistida>();
}
function hostDeDesenvolvimento(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.endsWith('.localhost') ||
    host.endsWith('.test')
  );
}

async function identidade(env: Env, host: string): Promise<Identidade> {
  if (env.AMBIENTE === 'dev' && hostDeDesenvolvimento(host)) {
    const { IdentidadeLocal } = await import('./identidade-local.js');
    return new IdentidadeLocal();
  }
  const chave = `${env.ACCESS_TEAM_DOMAIN}\n${env.ACCESS_AUD}`;
  let atual = identidades.get(chave);
  if (!atual) {
    atual = new AccessCloudflare(env);
    identidades.set(chave, atual);
  }
  return atual;
}

async function resumirConvite(env: Env, codigo: string): Promise<Response> {
  const partida = await encontrarReserva(env, codigo, true);
  if (!partida) return erroHttp('partidaNaoEncontrada', 404);
  await inicializarReserva(env, partida);
  return env.PARTIDA.getByName(partida.id).fetch('https://partida/resumo');
}

async function rotear(
  pedido: Request,
  env: Env,
  relogio: Relogio,
  aparelho: IdentidadeAparelho | null,
): Promise<Response> {
  try {
    const url = new URL(pedido.url);
    const origem = pedido.headers.get('Origin');
    const altera = !['GET', 'HEAD', 'OPTIONS'].includes(pedido.method);
    const websocket = pedido.headers.get('Upgrade')?.toLowerCase() === 'websocket';
    if ((altera || websocket) && (aparelho !== null || origem !== null) && origem !== url.origin)
      return erroHttp('origemInvalida', 403);
    const { pathname } = url;
    const convite = /^\/api\/partidas\/([ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7})$/.exec(pathname);
    const ws = /^\/api\/partidas\/([0-9A-HJKMNP-TV-Z]{26})\/ws$/.exec(pathname);
    if (aparelho) {
      if (!pathname.startsWith('/api/'))
        return env.ASSETS ? await env.ASSETS.fetch(pedido) : erroHttp('rotaNaoEncontrada', 404);
      if (convite && pedido.method === 'GET') return await resumirConvite(env, convite[1]!);
      const precisaIdentidade =
        (pathname === '/api/eu' && ['GET', 'PATCH'].includes(pedido.method)) ||
        (pathname === '/api/historico' && pedido.method === 'GET') ||
        (pathname === '/api/partidas' && pedido.method === 'POST') ||
        (ws && pedido.method === 'GET' && websocket);
      if (ws && pedido.method === 'GET' && !websocket) return erroHttp('websocketNecessario', 426);
      if (!precisaIdentidade) return erroHttp('rotaNaoEncontrada', 404);
    }
    const credencial = await (aparelho ?? (await identidade(env, url.hostname))).identificar(
      pedido,
    );
    if (!credencial) return erroHttp('naoAutenticado', 401);
    const usuario = await obterUsuario(env.DB, credencial, relogio.agora());
    if (pathname === '/api/eu' && pedido.method === 'GET') {
      return Response.json(
        { usuario, partidas: await listarPartidas(env.DB, usuario.id, false) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (pathname === '/api/eu' && pedido.method === 'PATCH') {
      const validacao = validarAlterarNome(await lerJson(pedido));
      if (!validacao.ok) return Response.json(validacao.erro, { status: 400 });
      await env.DB.prepare('UPDATE usuarios SET nome = ?1 WHERE id = ?2')
        .bind(validacao.valor.nome, usuario.id)
        .run();
      return Response.json({ usuario: { ...usuario, nome: validacao.valor.nome } });
    }
    if (pathname === '/api/historico' && pedido.method === 'GET') {
      return Response.json(
        { partidas: await listarPartidas(env.DB, usuario.id, true) },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }
    if (pathname === '/api/partidas' && pedido.method === 'POST') {
      const validacao = validarCriarSala(await lerJson(pedido));
      if (!validacao.ok) return Response.json(validacao.erro, { status: 400 });
      const config = validacao.valor;
      try {
        const regras = resolverRegras(config.regras);
        resolverMapa(config.mapa);
        if (
          config.vagas < regras.minJogadores ||
          config.vagas > regras.maxJogadores ||
          config.regras.modulos.some((modulo) => !regras.expansoes.includes(modulo))
        )
          return erroHttp('configuracaoInvalida', 400);
      } catch {
        return erroHttp('configuracaoInvalida', 400);
      }
      const reserva = await reservarSala(env.DB, usuario.id, config, relogio.agora());
      if (!reserva) return erroHttp('limiteSalas', 429);
      try {
        await inicializarReserva(env, {
          ...reserva,
          opcoes: JSON.stringify(config),
          anfitriao: usuario.id,
          nome: usuario.nome,
        });
      } catch (erro) {
        if (aparelho) console.error('falhaInicializacao');
        else console.error('falhaInicializacao', erro);
        return Response.json({ codigo: 'inicializacaoPendente', params: reserva }, { status: 503 });
      }
      return Response.json(reserva, { status: 201 });
    }
    if (ws && pedido.method === 'GET') {
      if (pedido.headers.get('Upgrade')?.toLowerCase() !== 'websocket')
        return erroHttp('websocketNecessario', 426);
      const partida = await encontrarReserva(env, ws[1]!);
      if (!partida) return erroHttp('partidaNaoEncontrada', 404);
      await inicializarReserva(env, partida);
      // Não encaminhar headers fornecidos pelo cliente que se passam por identidade interna.
      const headers = new Headers({
        Upgrade: 'websocket',
        'X-Usuario-Id': usuario.id,
        'X-Usuario-Nome': encodeURIComponent(usuario.nome),
      });
      return await env.PARTIDA.getByName(partida.id).fetch(
        new Request('https://partida/ws', { headers }),
      );
    }
    if (convite && pedido.method === 'GET') {
      return await resumirConvite(env, convite[1]!);
    }
    if (pathname.startsWith('/api/')) return erroHttp('rotaNaoEncontrada', 404);
    return env.ASSETS ? await env.ASSETS.fetch(pedido) : erroHttp('rotaNaoEncontrada', 404);
  } catch (erro) {
    if (erro instanceof FalhaHttp) return erroHttp(erro.codigo, erro.status);
    if (aparelho) console.error('falhaPedido');
    else console.error('falhaPedido', erro);
    return erroHttp('erroInterno', 500);
  }
}

export async function atender(
  pedido: Request,
  env: Env,
  relogio: Relogio = relogioSistema,
): Promise<Response> {
  const local = env.AMBIENTE === 'dev' && hostDeDesenvolvimento(new URL(pedido.url).hostname);
  const aparelho =
    env.IDENTIDADE === 'aparelho' && !local ? new IdentidadeAparelho(env, relogio) : null;
  const resposta = await rotear(pedido, env, relogio, aparelho);
  return aparelho ? aparelho.responder(resposta) : resposta;
}

export default {
  fetch(pedido: Request, env: Env): Promise<Response> {
    return atender(pedido, env);
  },
} satisfies ExportedHandler<Env>;
