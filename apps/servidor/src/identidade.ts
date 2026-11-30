import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import type { Env, Relogio } from './tipos.js';
import { relogioSistema } from './tipos.js';

export interface Credencial {
  provedor: string;
  sujeito: string;
  email: string;
  nome: string;
}

export interface Identidade {
  identificar(pedido: Request): Promise<Credencial | null>;
}

export class AccessCloudflare implements Identidade {
  private readonly emissor: string | null;
  private readonly chaves: ReturnType<typeof createRemoteJWKSet> | null;

  constructor(
    private readonly env: Pick<Env, 'ACCESS_TEAM_DOMAIN' | 'ACCESS_AUD'>,
    private readonly relogio: Relogio = relogioSistema,
    fetchChaves: typeof fetch = fetch,
  ) {
    // O emissor é configuração confiável; nunca derive a URL de uma claim do token.
    const dominio = env.ACCESS_TEAM_DOMAIN.replace(/^https:\/\//, '').replace(/\/$/, '');
    this.emissor = /^[a-z0-9-]+\.cloudflareaccess\.com$/i.test(dominio)
      ? `https://${dominio}`
      : null;
    this.chaves = this.emissor
      ? createRemoteJWKSet(new URL(`${this.emissor}/cdn-cgi/access/certs`), {
          [customFetch]: fetchChaves,
          timeoutDuration: 5000,
        })
      : null;
  }

  async identificar(pedido: Request): Promise<Credencial | null> {
    const token = pedido.headers.get('Cf-Access-Jwt-Assertion');
    if (!token || token.length > 16384 || !this.chaves || !this.emissor || !this.env.ACCESS_AUD)
      return null;
    try {
      const { payload } = await jwtVerify(token, this.chaves, {
        algorithms: ['RS256'],
        audience: this.env.ACCESS_AUD,
        issuer: this.emissor,
        requiredClaims: ['sub', 'email', 'exp', 'iat'],
        currentDate: new Date(this.relogio.agora()),
      });
      if (
        typeof payload.sub !== 'string' ||
        payload.sub.length === 0 ||
        typeof payload.email !== 'string' ||
        payload.email.length === 0
      )
        return null;
      return {
        provedor: 'access',
        sujeito: payload.sub,
        email: payload.email,
        nome: 'Jogador',
      };
    } catch {
      return null;
    }
  }
}
