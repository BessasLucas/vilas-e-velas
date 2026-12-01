import { aparelhoConhecido } from './catalogo.js';
import type { Credencial, Identidade } from './identidade.js';
import { limitarNovasIdentidades } from './limite-identidades.js';
import type { Env, Relogio } from './tipos.js';
import { relogioSistema } from './tipos.js';

const NOME_COOKIE = '__Host-vivelas-aparelho';
const VALIDADE_SEGUNDOS = 180 * 24 * 60 * 60;

function lerCookie(pedido: Request): string | null {
  const cookies = pedido.headers.get('Cookie');
  if (!cookies || cookies.length > 8192) return null;
  const valores = cookies
    .split(';')
    .map((parte) => parte.trim())
    .filter((parte) => parte.startsWith(`${NOME_COOKIE}=`));
  if (valores.length !== 1) return null;
  const valor = valores[0]!.slice(NOME_COOKIE.length + 1);
  return /^[a-f0-9]{64}$/.test(valor) ? valor : null;
}

function hexadecimal(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function resumir(valor: string): Promise<string> {
  return hexadecimal(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(valor))),
  );
}

/** Uma instância por pedido: a credencial bruta só volta pelo cabeçalho Set-Cookie. */
export class IdentidadeAparelho implements Identidade {
  private cookie: string | null = null;

  constructor(
    private readonly env: Pick<
      Env,
      'DB' | 'LIMITE_IDENTIDADES_POR_IP' | 'JANELA_IDENTIDADES_SEGUNDOS'
    >,
    private readonly relogio: Relogio = relogioSistema,
  ) {}

  async identificar(pedido: Request): Promise<Credencial> {
    const agora = this.relogio.agora();
    let valor = lerCookie(pedido);
    let sujeito = valor ? await resumir(valor) : null;
    if (
      !sujeito ||
      !(await aparelhoConhecido(this.env.DB, sujeito, agora - VALIDADE_SEGUNDOS * 1000))
    ) {
      await limitarNovasIdentidades(
        this.env.DB,
        pedido.headers.get('CF-Connecting-IP'),
        agora,
        this.env,
      );
      valor = hexadecimal(crypto.getRandomValues(new Uint8Array(32)));
      sujeito = await resumir(valor);
    }
    const expira = new Date(agora + VALIDADE_SEGUNDOS * 1000).toUTCString();
    this.cookie = `${NOME_COOKIE}=${valor}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${VALIDADE_SEGUNDOS}; Expires=${expira}`;
    return { provedor: 'aparelho', sujeito, email: '', nome: 'Jogador' };
  }

  responder(resposta: Response): Response {
    if (!this.cookie) return resposta;
    const headers = new Headers(resposta.headers);
    headers.append('Set-Cookie', this.cookie);
    headers.set('Cache-Control', 'no-store');
    return new Response(resposta.body, {
      status: resposta.status,
      statusText: resposta.statusText,
      headers,
      ...(resposta.webSocket ? { webSocket: resposta.webSocket } : {}),
    });
  }
}
