import { env } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { RespostaCriarSala, RespostaEu } from '@vivelas/protocolo';
import type { Env, Relogio } from '../src/tipos.js';
import { atender } from '../src/worker.js';
import { Cliente } from './cliente.js';
import { escolherJogada, sorteador } from './jogadas.js';

const origem = 'https://mesa.example.com';
const nomeCookie = '__Host-vivelas-aparelho';
const v = VERSAO_PROTOCOLO;
const abertos: Cliente[] = [];
let proximoIp = 1;

function configuracao(alteracoes: Partial<Env> = {}): Env {
  return { ...env, AMBIENTE: 'prod', IDENTIDADE: 'aparelho', ...alteracoes };
}

async function totalUsuarios(): Promise<number> {
  return (await env.DB.prepare('SELECT COUNT(*) AS total FROM usuarios').first<number>('total'))!;
}

/** Simula apenas o armazenamento HttpOnly do navegador; nunca envia a credencial no JSON. */
class Navegador {
  cookie = '';
  readonly segredos = new Set<string>();
  readonly ip = `192.0.2.${proximoIp++}`;
  vazouNoWebSocket = false;

  constructor(
    readonly ambiente = configuracao(),
    readonly relogio?: Relogio,
  ) {}

  async pedir(caminho: string, opcoes: RequestInit = {}): Promise<Response> {
    const headers = new Headers({ 'CF-Connecting-IP': this.ip, Cookie: this.cookie });
    new Headers(opcoes.headers).forEach((valor, nome) => headers.set(nome, valor));
    const resposta = await atender(
      new Request(`${origem}${caminho}`, { ...opcoes, headers }),
      this.ambiente,
      this.relogio,
    );
    const recebido = resposta.headers.get('Set-Cookie');
    if (recebido) {
      this.cookie = recebido.split(';')[0]!;
      this.segredos.add(this.cookie.slice(this.cookie.indexOf('=') + 1));
    }
    const corpo = resposta.status === 101 ? '' : await resposta.clone().text();
    for (const segredo of this.segredos) {
      expect(corpo).not.toContain(segredo);
      expect(resposta.url).not.toContain(segredo);
      resposta.headers.forEach((valor, nome) => {
        if (nome !== 'set-cookie') expect(valor).not.toContain(segredo);
      });
    }
    return resposta;
  }

  async eu(): Promise<RespostaEu> {
    const resposta = await this.pedir('/api/eu');
    expect(resposta.status).toBe(200);
    return resposta.json<RespostaEu>();
  }

  async alterar(caminho: string, metodo: string, corpo: unknown): Promise<Response> {
    return this.pedir(caminho, {
      method: metodo,
      headers: { Origin: origem, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  }

  async criarSala(): Promise<RespostaCriarSala> {
    const resposta = await this.alterar('/api/partidas', 'POST', { vagas: 2 });
    expect(resposta.status, await resposta.clone().text()).toBe(201);
    return resposta.json<RespostaCriarSala>();
  }

  async conectar(id: string, desde = -1): Promise<Cliente> {
    const resposta = await this.pedir(`/api/partidas/${id}/ws`, {
      headers: { Origin: origem, Upgrade: 'websocket' },
    });
    expect(resposta.status, resposta.status === 101 ? '' : await resposta.text()).toBe(101);
    const socket = resposta.webSocket!;
    socket.accept();
    socket.addEventListener('message', (evento) => {
      for (const segredo of this.segredos)
        if (String(evento.data).includes(segredo)) this.vazouNoWebSocket = true;
    });
    const cliente = new Cliente(socket);
    abertos.push(cliente);
    await cliente.sincronizar(desde);
    return cliente;
  }
}

afterEach(() => {
  for (const cliente of abertos.splice(0)) {
    try {
      cliente.fechar();
    } catch {
      // A reconexão pode já ter fechado a ponta anterior.
    }
  }
  vi.restoreAllMocks();
});

describe('identidade por aparelho no runtime Workers e D1 reais', () => {
  it('emite cookie seguro de 180 dias, persiste só SHA-256 e reconhece cada navegador', async () => {
    let agora = 1_800_000_000_000;
    const navegador = new Navegador(configuracao(), { agora: () => agora });
    const antes = await totalUsuarios();
    const primeira = await navegador.pedir('/api/eu');
    expect(primeira.status).toBe(200);
    const cookie = primeira.headers.get('Set-Cookie')!;
    expect(cookie).toMatch(new RegExp(`^${nomeCookie}=[a-f0-9]{64};`));
    for (const atributo of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/', 'Max-Age=15552000'])
      expect(cookie.split(';').map((parte) => parte.trim())).toContain(atributo);
    expect(cookie).not.toMatch(/domain=/i);
    const eu = await primeira.json<RespostaEu>();
    expect(eu.usuario.nome).toBe('Jogador');
    const segredo = [...navegador.segredos][0]!;
    const resumo = [
      ...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(segredo))),
    ]
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    expect(
      await env.DB.prepare('SELECT provedor, sujeito, email FROM usuarios WHERE id = ?')
        .bind(eu.usuario.id)
        .first(),
    ).toEqual({ provedor: 'aparelho', sujeito: resumo, email: '' });

    agora += 86_400_000;
    const segunda = await navegador.pedir('/api/eu');
    expect((await segunda.json<RespostaEu>()).usuario).toEqual(eu.usuario);
    expect(segunda.headers.get('Set-Cookie')).toContain(`${nomeCookie}=${segredo};`);
    expect(segunda.headers.get('Set-Cookie')).toContain('Max-Age=15552000');
    expect(
      await env.DB.prepare('SELECT visto_em FROM usuarios WHERE id = ?')
        .bind(eu.usuario.id)
        .first('visto_em'),
    ).toBe(agora);
    const outro = await new Navegador().eu();
    expect(outro.usuario.id).not.toBe(eu.usuario.id);
    expect(await totalUsuarios()).toBe(antes + 2);
  });

  it.each(['adulterado', 'truncado', 'gigante', 'desconhecido', 'duplicado'] as const)(
    'cookie %s cria um visitante diferente sem exceção',
    async (caso) => {
      const original = new Navegador();
      const eu = await original.eu();
      const visitante = new Navegador();
      const segredo = [...original.segredos][0]!;
      const adulterado = `${segredo[0] === 'a' ? 'b' : 'a'}${segredo.slice(1)}`;
      const valores = {
        adulterado,
        truncado: segredo.slice(0, -1),
        gigante: 'a'.repeat(32_768),
        desconhecido: 'f'.repeat(64),
        duplicado: `${segredo}; ${nomeCookie}=${'e'.repeat(64)}`,
      };
      visitante.cookie = `${nomeCookie}=${valores[caso]}`;
      const novo = await visitante.eu();
      expect(novo.usuario.id).not.toBe(eu.usuario.id);
      expect([...visitante.segredos][0]).not.toBe(valores[caso]);
      expect((await original.eu()).usuario.id).toBe(eu.usuario.id);
    },
  );

  it('cookie cuja linha não existe mais não restaura nem recria a identidade antiga', async () => {
    const navegador = new Navegador();
    const antigo = await navegador.eu();
    const cookieAntigo = navegador.cookie;
    await env.DB.prepare('DELETE FROM usuarios WHERE id = ?').bind(antigo.usuario.id).run();
    const novo = await navegador.eu();
    expect(novo.usuario.id).not.toBe(antigo.usuario.id);
    expect(navegador.cookie).not.toBe(cookieAntigo);
  });

  it('recusa credencial sem uso há 180 dias mesmo se o cliente reenviar o cookie expirado', async () => {
    let agora = 1_800_000_000_000;
    const navegador = new Navegador(configuracao(), { agora: () => agora });
    const antigo = await navegador.eu();
    const cookieAntigo = navegador.cookie;
    agora += 180 * 86_400_000;
    expect((await navegador.eu()).usuario.id).not.toBe(antigo.usuario.id);
    expect(navegador.cookie).not.toBe(cookieAntigo);
  });

  it('primeiro upgrade cria a identidade e o cookie permanece utilizável no HTTP', async () => {
    const anfitriao = new Navegador();
    const sala = await anfitriao.criarSala();
    const visitante = new Navegador();
    const antes = await totalUsuarios();
    const cliente = await visitante.conectar(sala.id);
    expect(cliente.assento).toBeNull();
    expect(visitante.cookie).toMatch(new RegExp(`^${nomeCookie}=[a-f0-9]{64}$`));
    expect(await totalUsuarios()).toBe(antes + 1);
    await visitante.eu();
    expect(await totalUsuarios()).toBe(antes + 1);
  });

  it('entrega o cookie criado mesmo se a validação do pedido devolver 400', async () => {
    const navegador = new Navegador();
    const antes = await totalUsuarios();
    const resposta = await navegador.alterar('/api/eu', 'PATCH', { nome: '' });
    expect(resposta.status).toBe(400);
    expect(resposta.headers.get('Set-Cookie')).toContain(`${nomeCookie}=`);
    expect(await totalUsuarios()).toBe(antes + 1);
    await navegador.eu();
    expect(await totalUsuarios()).toBe(antes + 1);
  });

  it('falhas internas não refletem credenciais em respostas nem logs', async () => {
    const navegador = new Navegador();
    await navegador.eu();
    const antes = await totalUsuarios();
    const segredo = [...navegador.segredos][0]!;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const namespace = {
      getByName: () => ({
        fetch: async () => {
          throw new Error(`falhaSimulada:${segredo}`);
        },
      }),
    } as unknown as Env['PARTIDA'];
    const comFalha = new Navegador(configuracao({ PARTIDA: namespace }));
    comFalha.cookie = navegador.cookie;
    comFalha.segredos.add(segredo);
    const resposta = await comFalha.alterar('/api/partidas', 'POST', { vagas: 2 });
    expect(resposta.status).toBe(503);
    const pendente = await resposta.json<{ params: RespostaCriarSala }>();
    const resumo = await comFalha.pedir(`/api/partidas/${pendente.params.codigo}`);
    expect(resumo.status).toBe(500);
    expect(await resumo.json()).toEqual({ codigo: 'erroInterno' });
    expect(resumo.headers.has('Set-Cookie')).toBe(false);
    expect(log).toHaveBeenCalled();
    expect(log).toHaveBeenCalledWith('falhaPedido');
    for (const argumentos of log.mock.calls)
      for (const argumento of argumentos) expect(String(argumento)).not.toContain(segredo);
    expect(await totalUsuarios()).toBe(antes);
  });

  it('serve página, estático e resumo público sem criar usuário nem emitir cookie', async () => {
    const anfitriao = new Navegador();
    const sala = await anfitriao.criarSala();
    const assets = {
      fetch: vi.fn(async () => new Response('arquivo publico')),
    } as unknown as Fetcher;
    const visitante = new Navegador(configuracao({ ASSETS: assets }));
    const antes = await totalUsuarios();
    for (const caminho of [
      '/',
      '/assets/entrada.js',
      `/api/partidas/${sala.codigo}`,
      '/api/partidas/AAAAAAA',
    ]) {
      const resposta = await visitante.pedir(caminho);
      expect(resposta.status).toBe(caminho.endsWith('AAAAAAA') ? 404 : 200);
      expect(resposta.headers.has('Set-Cookie')).toBe(false);
    }
    expect(assets.fetch).toHaveBeenCalledTimes(2);
    expect(await totalUsuarios()).toBe(antes);
  });

  it.each([undefined, 'https://outro.example.com', 'null'])(
    'recusa mutações e WebSocket com Origin %s antes de criar usuário',
    async (origin) => {
      const anfitriao = new Navegador();
      const sala = await anfitriao.criarSala();
      const visitante = new Navegador();
      const antes = await totalUsuarios();
      const headers = origin === undefined ? {} : { Origin: origin };
      for (const [caminho, method, adicionais] of [
        ['/api/eu', 'PATCH', {}],
        ['/api/partidas', 'POST', {}],
        [`/api/partidas/${sala.id}/ws`, 'GET', { Upgrade: 'websocket' }],
      ] as const) {
        for (const cookie of ['', anfitriao.cookie]) {
          const resposta = await visitante.pedir(caminho, {
            method,
            headers: { ...headers, ...adicionais, Cookie: cookie },
          });
          expect(resposta.status).toBe(403);
          expect(await resposta.json()).toEqual({ codigo: 'origemInvalida' });
          expect(resposta.headers.has('Set-Cookie')).toBe(false);
        }
      }
      expect(await totalUsuarios()).toBe(antes);
      const valido = await anfitriao.conectar(sala.id);
      expect(valido.assento).toBe(0);
    },
  );

  it('limita novas identidades por IP em concorrência sem bloquear cookies existentes', async () => {
    const ambiente = configuracao({
      LIMITE_IDENTIDADES_POR_IP: '2',
      JANELA_IDENTIDADES_SEGUNDOS: '60',
    });
    let agora = 1_800_000_000_000;
    const navegador = new Navegador(ambiente, { agora: () => agora });
    const ip = navegador.ip;
    const antes = await totalUsuarios();
    const respostas = await Promise.all(
      Array.from({ length: 5 }, () =>
        navegador.pedir('/api/eu', { headers: { Cookie: '', 'CF-Connecting-IP': ip } }),
      ),
    );
    expect(respostas.map((resposta) => resposta.status).sort()).toEqual([200, 200, 429, 429, 429]);
    expect(await totalUsuarios()).toBe(antes + 2);
    for (const resposta of respostas.filter((r) => r.status === 429)) {
      expect(await resposta.json()).toEqual({ codigo: 'limiteIdentidades' });
      expect(resposta.headers.has('Set-Cookie')).toBe(false);
    }
    expect((await navegador.pedir('/api/eu')).status).toBe(200);
    expect(await totalUsuarios()).toBe(antes + 2);
    agora += 60_000;
    expect((await navegador.pedir('/api/eu', { headers: { Cookie: '' } })).status).toBe(200);
    expect(await totalUsuarios()).toBe(antes + 3);
  });

  it.each([undefined, '', 'invalida', 'APARELHO', 'access'])(
    'IDENTIDADE=%s mantém Access fechado inclusive para arquivos e convite',
    async (modo) => {
      const ambiente = configuracao();
      if (modo === undefined) delete ambiente.IDENTIDADE;
      else ambiente.IDENTIDADE = modo;
      const navegador = new Navegador(ambiente);
      const antes = await totalUsuarios();
      for (const caminho of ['/api/eu', '/', '/assets/entrada.js', '/api/partidas/AAAAAAA']) {
        const resposta = await navegador.pedir(caminho, {
          headers: { 'X-Dev-Usuario': 'ignorado' },
        });
        expect(resposta.status).toBe(401);
        expect(await resposta.json()).toEqual({ codigo: 'naoAutenticado' });
        expect(resposta.headers.has('Set-Cookie')).toBe(false);
      }
      expect(await totalUsuarios()).toBe(antes);
    },
  );

  it('preserva identidade local somente em ambiente dev e host local', async () => {
    const ambiente = configuracao({ AMBIENTE: 'dev' });
    const resposta = await atender(
      new Request('https://mesa.test/api/eu', {
        headers: { 'X-Dev-Usuario': `local-${crypto.randomUUID()}` },
      }),
      ambiente,
    );
    expect(resposta.status).toBe(200);
    expect(resposta.headers.has('Set-Cookie')).toBe(false);
    expect((await atender(new Request('https://mesa.test/api/eu'), ambiente)).status).toBe(401);
    const publica = await new Navegador(ambiente).pedir('/api/eu');
    expect(publica.status).toBe(200);
    expect(publica.headers.has('Set-Cookie')).toBe(true);
  });

  it('joga até o arquivo D1 com dois aparelhos, reconecta o mesmo assento e preserva os segredos', async () => {
    const logs = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    const navegadores = [new Navegador(), new Navegador()];
    const usuarios = await Promise.all(navegadores.map((n) => n.eu()));
    const segredos = navegadores.flatMap((n) => [...n.segredos]);
    for (const navegador of navegadores)
      for (const segredo of segredos) navegador.segredos.add(segredo);
    for (const [indice, navegador] of navegadores.entries()) {
      const resposta = await navegador.alterar('/api/eu', 'PATCH', {
        nome: `Pessoa ${indice + 1}`,
      });
      expect(resposta.status).toBe(200);
    }
    const sala = await navegadores[0]!.criarSala();
    const stub = env.PARTIDA.getByName(sala.id);
    let agora = Date.now() + 3_600_000;
    await runInDurableObject(stub, (instancia) => {
      instancia.relogio = { agora: () => agora };
    });
    const clientes = await Promise.all(navegadores.map((n) => n.conectar(sala.id)));
    expect(clientes[0]!.assento).toBe(0);
    expect(clientes[1]!.assento).toBeNull();
    clientes[1]!.enviar({ v, tipo: 'sala', acao: 'entrar' });
    await clientes[1]!.receber('bemVindo', (m) => m.assento === 1);
    clientes[0]!.enviar({ v, tipo: 'sala', acao: 'iniciar' });
    await Promise.all(clientes.map((c) => c.receber('bemVindo', (m) => m.visao !== null)));
    const sorteio = sorteador(0x51f15e);
    let comandos = 0;
    while (clientes[0]!.visao!.fase !== 'fim' && comandos < 6000) {
      if (comandos === 2) {
        const anterior = clientes[0]!;
        anterior.fechar();
        agora += 1001;
        clientes[0] = await navegadores[0]!.conectar(sala.id, anterior.n);
        expect(clientes[0]!.assento).toBe(anterior.assento);
        expect(clientes[0]!.n).toBe(anterior.n);
        expect((await navegadores[0]!.eu()).usuario.id).toBe(usuarios[0]!.usuario.id);
      }
      const disponiveis = clientes.filter((c) =>
        c.acoes.some((a) => a.pagavel !== false && !a.motivo),
      );
      const ator = disponiveis[Math.floor(sorteio() * disponiveis.length)]!;
      expect(ator).toBeDefined();
      const comando = escolherJogada(
        { ...ator.visao!, geografia: ator.geografia! },
        ator.assento!,
        ator.acoes,
        sorteio,
      );
      const anterior = ator.n;
      agora += 1001;
      ator.enviar({ v, tipo: 'comando', id: `aparelho-${comandos++}`, comando });
      await Promise.all(clientes.map((c) => c.receber('avanco', (m) => m.n > anterior)));
    }
    expect(comandos).toBeGreaterThan(2);
    expect(clientes[0]!.visao!.fase).toBe('fim');
    expect((await clientes[0]!.receber('fim')).resultado.vencedor).not.toBeNull();
    await expect
      .poll(async () =>
        env.DB.prepare('SELECT partida FROM partida_arquivo WHERE partida = ?')
          .bind(sala.id)
          .first('partida'),
      )
      .toBe(sala.id);
    const jogadores = await env.DB.prepare(
      'SELECT usuario, assento, resultado FROM partida_jogadores WHERE partida = ? ORDER BY assento',
    )
      .bind(sala.id)
      .all();
    expect(jogadores.results.map((j) => j.usuario)).toEqual(usuarios.map((eu) => eu.usuario.id));
    expect(jogadores.results.filter((j) => j.resultado === 'vitoria')).toHaveLength(1);
    for (const navegador of navegadores) {
      expect(navegador.vazouNoWebSocket).toBe(false);
      const historico = await navegador.pedir('/api/historico');
      expect(historico.status).toBe(200);
      for (const segredo of navegador.segredos) {
        expect(JSON.stringify(logs.flatMap((log) => log.mock.calls))).not.toContain(segredo);
        expect(JSON.stringify(jogadores.results)).not.toContain(segredo);
      }
    }
  });
});
