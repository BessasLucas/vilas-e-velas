import { env } from 'cloudflare:workers';
import { SELF, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, it } from 'vitest';
import { BRASOES_ASSENTOS, CORES_ASSENTOS } from '@vivelas/conteudo';
import { CONFIG_SALA_PADRAO, VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { AcaoSala, RespostaCriarSala, SalaPublica } from '@vivelas/protocolo';
import { Cliente } from './cliente.js';
import { assentoZeroComeca } from './ordem.js';

const v = VERSAO_PROTOCOLO;
const conexoes: Cliente[] = [];
let sequencia = 0;

async function conectar(id: string, usuario: string): Promise<Cliente> {
  const resposta = await SELF.fetch(`https://mesa.test/api/partidas/${id}/ws`, {
    headers: { 'X-Dev-Usuario': usuario, Upgrade: 'websocket' },
  });
  expect(resposta.status).toBe(101);
  const socket = resposta.webSocket!;
  socket.accept();
  const cliente = new Cliente(socket);
  conexoes.push(cliente);
  await cliente.sincronizar();
  return cliente;
}

async function criar() {
  const usuario = `adicional-${Date.now()}-${sequencia++}`;
  const resposta = await SELF.fetch('https://mesa.test/api/partidas', {
    method: 'POST',
    headers: { 'X-Dev-Usuario': usuario, 'Content-Type': 'application/json' },
    body: JSON.stringify({ vagas: 3 }),
  });
  expect(resposta.status).toBe(201);
  const sala = await resposta.json<RespostaCriarSala>();
  const stub = env.PARTIDA.getByName(sala.id);
  let agora = Date.now() + 3_600_000;
  await runInDurableObject(stub, (instancia) => {
    instancia.relogio = { agora: () => agora };
  });
  const cliente = await conectar(sala.id, usuario);
  return {
    ...sala,
    stub,
    cliente,
    avancar(ms = 1001) {
      agora += ms;
    },
  };
}

async function mudar(cliente: Cliente, acao: AcaoSala, aceitar: (sala: SalaPublica) => boolean) {
  cliente.enviar({ v, tipo: 'sala', ...acao });
  return (await cliente.receber('sala', (mensagem) => aceitar(mensagem.sala))).sala;
}

afterEach(() => {
  for (const cliente of conexoes.splice(0)) cliente.fechar();
});

it('configura mapa, módulos e relógio, atribui aparências, expulsa e troca assento e cor', async () => {
  const mesa = await criar();
  const salaBots = await mudar(
    mesa.cliente,
    { acao: 'preencherBots' },
    (s) => s.assentos.length === 3,
  );
  expect(salaBots.assentos.map((a) => a.cor)).toEqual(CORES_ASSENTOS.slice(0, 3));
  expect(salaBots.assentos.map((a) => a.brasao)).toEqual(BRASOES_ASSENTOS.slice(0, 3));
  expect(salaBots.assentos.filter((a) => a.bot)).toHaveLength(2);
  expect(salaBots.assentos.filter((a) => a.bot).map((a) => a.nivelBot)).toEqual([
    'normal',
    'normal',
  ]);
  await mudar(mesa.cliente, { acao: 'expulsar', assento: 2 }, (s) => s.assentos.length === 2);
  const config = {
    ...structuredClone(CONFIG_SALA_PADRAO),
    vagas: 2,
    mapa: { id: 'medio', opcoes: { sementeMapa: salaBots.config.mapa.opcoes!.sementeMapa! } },
    regras: { ...CONFIG_SALA_PADRAO.regras, modulos: ['contratos'] },
    relogio: { ...CONFIG_SALA_PADRAO.relogio, decisaoMs: 12_345 },
  };
  expect(
    (await mudar(mesa.cliente, { acao: 'configurar', config }, (s) => s.config.mapa.id === 'medio'))
      .config,
  ).toEqual(config);
  mesa.cliente.enviar({ v, tipo: 'sala', acao: 'trocarAssento', assento: 1 });
  expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('assentoOcupado');
  await mudar(mesa.cliente, { acao: 'expulsar', assento: 1 }, (s) => s.assentos.length === 1);
  await mudar(
    mesa.cliente,
    { acao: 'trocarAssento', assento: 1 },
    (s) => s.assentos[0]?.assento === 1,
  );
  const cor = CORES_ASSENTOS[3];
  const colorida = await mudar(
    mesa.cliente,
    { acao: 'trocarCor', cor },
    (s) => s.assentos[0]?.cor === cor,
  );
  expect(colorida.assentos[0]).toMatchObject({ assento: 1, brasao: BRASOES_ASSENTOS[1], cor });
  const convidado = await conectar(mesa.id, `convidado-${Date.now()}`);
  await mudar(convidado, { acao: 'entrar' }, (s) => s.assentos.length === 2);
  convidado.enviar({ v, tipo: 'sala', acao: 'iniciar' });
  expect((await convidado.receber('recusa')).erro.codigo).toBe('somenteAnfitriao');
  mesa.cliente.enviar({
    v,
    tipo: 'sala',
    acao: 'configurar',
    config: { ...config, regras: { ...config.regras, modulos: ['inexistente'] } },
  });
  expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('configuracaoInvalida');
  expect((await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!)).sala.config).toEqual(
    config,
  );
});

it('o bot nativo decide pelo adaptador, e desistir impede retomada humana', async () => {
  const mesa = await criar();
  await mudar(mesa.cliente, { acao: 'preencherBots' }, (s) => s.assentos.length === 3);
  await assentoZeroComeca(mesa.stub);
  mesa.cliente.enviar({ v, tipo: 'sala', acao: 'iniciar' });
  await mesa.cliente.receber('bemVindo', (m) => m.visao !== null);
  for (let n = 0; n < 2; n++) {
    mesa.avancar();
    mesa.cliente.enviar({
      v,
      tipo: 'comando',
      id: `preparar-${n}`,
      comando: { jogador: 0, tipo: 'padrao' },
    });
    await mesa.cliente.receber('avanco', (m) => m.id === `preparar-${n}`);
  }
  const antes = await runInDurableObject(mesa.stub, (i) => i.carregarEstado()!);
  expect(antes.atual).toBe(1);
  mesa.avancar(CONFIG_SALA_PADRAO.relogio.botMs + 1);
  expect(await runDurableObjectAlarm(mesa.stub)).toBe(true);
  const bot = await mesa.cliente.receber('avanco', (m) => m.n >= antes.proximoEvento);
  expect(bot.eventos.some((e) => e.autor === 1)).toBe(true);
  const comandoBot = await runInDurableObject(mesa.stub, (_i, s) =>
    s.storage.sql
      .exec<{ comando: string }>('SELECT comando FROM comandos ORDER BY n DESC LIMIT 1')
      .one(),
  );
  // O bot de verdade escolhe o ponto de fundação; o bot mínimo jogaria 'padrao'.
  expect(JSON.parse(comandoBot.comando)).toMatchObject({
    jogador: 1,
    tipo: 'colocarCasaInicial',
    vertice: expect.any(String),
  });
  mesa.cliente.enviar({ v, tipo: 'desistir' });
  const desistente = await mesa.cliente.receber(
    'sala',
    (m) => m.sala.assentos[0]?.desistiu === true,
  );
  expect(desistente.sala.assentos[0]).toMatchObject({
    usuario: expect.any(String),
    bot: true,
    desistiu: true,
  });
  mesa.cliente.enviar({
    v,
    tipo: 'comando',
    id: 'desistiu-nao-volta',
    comando: { jogador: 0, tipo: 'padrao' },
  });
  expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('jogadorDesistiu');
});

it('mantém estilo e níveis por assento na sala e só envia regras e estilo ao motor', async () => {
  const mesa = await criar();
  const inicial = await mesa.cliente.sincronizar();
  expect(inicial.sala.config.regras).toEqual(CONFIG_SALA_PADRAO.regras);
  expect(inicial.sala.config.mapa.opcoes?.estilo).toBe('sorteado');
  const config = {
    ...inicial.sala.config,
    mapa: { id: 'medio', opcoes: { estilo: 'terraFirme' } },
  };
  await mudar(
    mesa.cliente,
    { acao: 'configurar', config },
    (s) => s.config.mapa.opcoes?.estilo === 'terraFirme',
  );
  const bots = await mudar(
    mesa.cliente,
    { acao: 'preencherBots', nivel: 'facil' },
    (s) => s.assentos.length === 3,
  );
  expect(bots.assentos.filter((a) => a.bot).map((a) => a.nivelBot)).toEqual(['facil', 'facil']);
  await mudar(
    mesa.cliente,
    { acao: 'configurarBot', assento: 2, nivel: 'dificil' },
    (s) => s.assentos[2]?.nivelBot === 'dificil',
  );
  const convidado = await conectar(mesa.id, `nivel-${Date.now()}`);
  convidado.enviar({ v, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel: 'normal' });
  expect((await convidado.receber('recusa')).erro.codigo).toBe('somenteAnfitriao');
  for (const assento of [0, 4]) {
    mesa.cliente.enviar({ v, tipo: 'sala', acao: 'configurarBot', assento, nivel: 'normal' });
    expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('assentoInvalido');
  }
  const reconectado = await mesa.cliente.sincronizar();
  expect(reconectado.sala.assentos.map((a) => a.nivelBot)).toEqual([undefined, 'facil', 'dificil']);
  await expect
    .poll(async () => {
      const opcoes = await env.DB.prepare('SELECT opcoes FROM partidas WHERE id = ?')
        .bind(mesa.id)
        .first<string>('opcoes');
      return opcoes ? JSON.parse(opcoes).mapa.opcoes.estilo : null;
    })
    .toBe('terraFirme');
  mesa.cliente.enviar({ v, tipo: 'sala', acao: 'iniciar' });
  const iniciado = await mesa.cliente.receber('bemVindo', (m) => m.visao !== null);
  expect(iniciado.visao?.mapa.opcoes?.estilo).toBe('terraFirme');
  const meta = await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!);
  expect(meta.configMotor?.jogadores).toEqual([
    { id: 0, bot: false },
    { id: 1, bot: true },
    { id: 2, bot: true },
  ]);
  expect(meta.sala.assentos[2]?.nivelBot).toBe('dificil');
});
