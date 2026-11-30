import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AccessCloudflare } from '../src/identidade.js';
import { atender } from '../src/worker.js';

const agora = 1_800_000_000;
const emissor = 'https://vivelas-testes.cloudflareaccess.com';
let privada: CryptoKey;
let impostora: CryptoKey;
let identidade: AccessCloudflare;

beforeAll(async () => {
  const chaves = await generateKeyPair('RS256', { extractable: true });
  privada = chaves.privateKey;
  impostora = (await generateKeyPair('RS256')).privateKey;
  const jwk = {
    ...(await exportJWK(chaves.publicKey)),
    kid: 'chave-do-teste',
    alg: 'RS256',
    use: 'sig',
  };
  const buscar: typeof fetch = async (entrada) => {
    expect(String(entrada)).toBe(`${emissor}/cdn-cgi/access/certs`);
    return Response.json({ keys: [jwk] });
  };
  identidade = new AccessCloudflare(
    {
      ACCESS_TEAM_DOMAIN: 'vivelas-testes.cloudflareaccess.com',
      ACCESS_AUD: 'audiencia-da-mesa',
    },
    { agora: () => agora * 1000 },
    buscar,
  );
});

async function token(alteracoes: Record<string, unknown> = {}, chave?: CryptoKey): Promise<string> {
  return new SignJWT({
    sub: 'usuario-google',
    email: 'privado@example.test',
    iss: emissor,
    aud: ['audiencia-da-mesa'],
    iat: agora - 60,
    exp: agora + 300,
    ...alteracoes,
  })
    .setProtectedHeader({ alg: 'RS256', kid: 'chave-do-teste' })
    .sign(chave ?? privada);
}
const pedido = (jwt?: string) =>
  new Request('https://mesa.test/api/eu', {
    headers: jwt ? { 'Cf-Access-Jwt-Assertion': jwt } : {},
  });

describe('8. identidade Access com assinatura e claims reais', () => {
  it('aceita assinatura, audiência e emissor corretos e devolve a credencial', async () => {
    expect(await identidade.identificar(pedido(await token()))).toEqual({
      provedor: 'access',
      sujeito: 'usuario-google',
      email: 'privado@example.test',
      nome: 'Jogador',
    });
  });
  it('recusa JWT ausente', async () => {
    expect(await identidade.identificar(pedido())).toBeNull();
  });
  it.each([
    ['expirado', { exp: agora - 1 }],
    ['audiencia errada', { aud: ['outra-aplicacao'] }],
    ['emissor errado', { iss: 'https://outro.cloudflareaccess.com' }],
    ['ainda nao valido', { nbf: agora + 300 }],
    ['sem validade', { exp: undefined }],
    ['sem sujeito', { sub: '' }],
  ])('recusa token %s', async (_nome, claims) => {
    expect(await identidade.identificar(pedido(await token(claims)))).toBeNull();
  });
  it('recusa uma assinatura feita com outra chave', async () => {
    expect(await identidade.identificar(pedido(await token({}, impostora)))).toBeNull();
  });
  it('produção devolve 401 e ignora ambas as identidades de desenvolvimento', async () => {
    const resposta = await atender(
      new Request('https://mesa.test/api/eu?dev_usuario=intruso', {
        headers: { 'X-Dev-Usuario': 'intruso' },
      }),
      { ...env, AMBIENTE: 'prod' },
    );
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({ codigo: 'naoAutenticado' });
  });
  it.each([
    ['HTTP', 'https://mesa.example.com/api/eu', {}],
    [
      'upgrade de WebSocket',
      'https://mesa.example.com/api/partidas/00000000000000000000000000/ws',
      { Upgrade: 'websocket' },
    ],
  ])('host público em dev devolve 401 para %s', async (_nome, url, headers) => {
    const resposta = await atender(
      new Request(url, {
        headers: { ...headers, 'X-Dev-Usuario': 'intruso' },
      }),
      { ...env, AMBIENTE: 'dev' },
    );
    expect(resposta.status).toBe(401);
    expect(await resposta.json()).toEqual({ codigo: 'naoAutenticado' });
  });
});
