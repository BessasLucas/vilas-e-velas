import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, it } from 'vitest';
import { criarPartida, visao } from '@vivelas/motor';
import type {
  ConfigSala,
  MensagemCliente,
  RespostaCriarSala,
  SalaPublica,
} from '@vivelas/protocolo';
import { PartidaDO } from '../src/partida.js';
import { Cliente } from './cliente.js';

const clientes: Cliente[] = [];

async function conectar(id: string, usuario: string) {
  const resposta = await SELF.fetch(`https://mesa.test/api/partidas/${id}/ws`, {
    headers: { 'X-Dev-Usuario': usuario, Upgrade: 'websocket' },
  });
  expect(resposta.status).toBe(101);
  resposta.webSocket!.accept();
  const cliente = new Cliente(resposta.webSocket!);
  clientes.push(cliente);
  await cliente.sincronizar();
  return cliente;
}

async function criar(
  mapa: ConfigSala['mapa'] = { id: 'pequeno', opcoes: { estilo: 'ilhasIrmas', sementeMapa: 123 } },
) {
  const usuario = `recursos-${crypto.randomUUID()}`;
  const resposta = await SELF.fetch('https://mesa.test/api/partidas', {
    method: 'POST',
    headers: { 'X-Dev-Usuario': usuario, 'Content-Type': 'application/json' },
    body: JSON.stringify({ vagas: 2, mapa }),
  });
  expect(resposta.status).toBe(201);
  const sala = await resposta.json<RespostaCriarSala>();
  const cliente = await conectar(sala.id, usuario);
  return { ...sala, usuario, cliente, stub: env.PARTIDA.getByName(sala.id) };
}

afterEach(() => {
  for (const cliente of clientes.splice(0)) cliente.fechar();
});

it.each([undefined, 'desligado', 'true', 'Ligado'])(
  'sem BOT_DIFICIL exatamente ligado (%s), informa níveis e recusa preencher/configurar sem alterar bots',
  async (valor) => {
    const mesa = await criar();
    // A configuração geral habilita o caso explícito. Esta instância recebe o ambiente
    // desligado usando o mesmo SQLite e os mesmos sockets, sem simular ações ou respostas.
    const enviarDesligado = async (mensagem: MensagemCliente) =>
      runInDurableObject(mesa.stub, async (_instancia, ctx) => {
        const ambiente = { ...env };
        delete ambiente.BOT_DIFICIL;
        if (valor !== undefined) ambiente.BOT_DIFICIL = valor;
        const servidor = new PartidaDO(ctx, ambiente);
        await servidor.webSocketMessage(ctx.getWebSockets()[0]!, JSON.stringify(mensagem));
      });
    await enviarDesligado({ v: 1, tipo: 'ola', desde: -1 });
    const disponibilidade = await mesa.cliente.receber(
      'bemVindo',
      (m) => m.sala.niveisBotDisponiveis?.length === 2,
    );
    expect(disponibilidade.sala.niveisBotDisponiveis).toEqual(['facil', 'normal']);
    await enviarDesligado({ v: 1, tipo: 'sala', acao: 'preencherBots', nivel: 'dificil' });
    expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('botDificilIndisponivel');
    expect(
      (await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!)).sala.assentos,
    ).toHaveLength(1);
    await enviarDesligado({ v: 1, tipo: 'sala', acao: 'preencherBots' });
    await mesa.cliente.receber('sala', (m) => m.sala.assentos.length === 2);
    await enviarDesligado({
      v: 1,
      tipo: 'sala',
      acao: 'configurarBot',
      assento: 1,
      nivel: 'dificil',
    });
    expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('botDificilIndisponivel');
    const meta = await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!);
    expect(meta.sala.assentos[1]?.nivelBot).toBe('normal');
    expect(meta.sala.estado).toBe('sala');
  },
);

it('BOT_DIFICIL ligado admite preencher e configurar difícil; desligar depois exige corrigir a sala', async () => {
  const mesa = await criar();
  expect((await mesa.cliente.sincronizar()).sala.niveisBotDisponiveis).toEqual([
    'facil',
    'normal',
    'dificil',
  ]);
  mesa.cliente.enviar({ v: 1, tipo: 'sala', acao: 'preencherBots', nivel: 'dificil' });
  expect(
    (await mesa.cliente.receber('sala', (m) => m.sala.assentos.length === 2)).sala.assentos[1]
      ?.nivelBot,
  ).toBe('dificil');
  mesa.cliente.enviar({ v: 1, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel: 'facil' });
  await mesa.cliente.receber('sala', (m) => m.sala.assentos[1]?.nivelBot === 'facil');
  mesa.cliente.enviar({ v: 1, tipo: 'sala', acao: 'configurarBot', assento: 1, nivel: 'dificil' });
  await mesa.cliente.receber('sala', (m) => m.sala.assentos[1]?.nivelBot === 'dificil');
  await runInDurableObject(mesa.stub, async (_instancia, ctx) => {
    const servidor = new PartidaDO(ctx, { ...env, BOT_DIFICIL: 'desligado' });
    await servidor.webSocketMessage(
      ctx.getWebSockets()[0]!,
      JSON.stringify({ v: 1, tipo: 'sala', acao: 'iniciar' }),
    );
  });
  expect((await mesa.cliente.receber('recusa')).erro.codigo).toBe('botDificilIndisponivel');
  const meta = await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!);
  expect(meta.sala.estado).toBe('sala');
  expect(meta.sala.assentos[1]?.nivelBot).toBe('dificil');
});

it('só anfitrião altera semente pública; todos recebem a mesma prévia, retomada e geografia jogada sem a semente do jogo', async () => {
  const mesa = await criar();
  const convidado = await conectar(mesa.id, `convidado-${crypto.randomUUID()}`);
  convidado.enviar({ v: 1, tipo: 'sala', acao: 'entrar' });
  await convidado.receber('bemVindo', (m) => m.assento === 1);
  const inicial = await mesa.cliente.sincronizar();
  const sementesAntes = await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!.sementes);
  expect(sementesAntes.mapa).toBe(123);
  const config: ConfigSala = {
    ...inicial.sala.config,
    mapa: { id: 'grande', opcoes: { estilo: 'terraFirme', sementeMapa: 987654321 } },
  };
  convidado.enviar({ v: 1, tipo: 'sala', acao: 'configurar', config });
  expect((await convidado.receber('recusa')).erro.codigo).toBe('somenteAnfitriao');
  expect(await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!.sementes)).toEqual(
    sementesAntes,
  );
  mesa.cliente.enviar({ v: 1, tipo: 'sala', acao: 'configurar', config });
  for (const cliente of [mesa.cliente, convidado]) {
    const atualizada = await cliente.receber(
      'sala',
      (m) => m.sala.config.mapa.opcoes?.sementeMapa === 987654321,
    );
    expect(atualizada.sala.config).toEqual(config);
  }
  expect(await runInDurableObject(mesa.stub, (i) => i.carregarMeta()!.sementes)).toEqual({
    mapa: 987654321,
    jogo: sementesAntes.jogo,
  });
  const resposta = await SELF.fetch(`https://mesa.test/api/partidas/${mesa.codigo}`, {
    headers: { 'X-Dev-Usuario': mesa.usuario },
  });
  const publica = await resposta.json<SalaPublica>();
  expect(publica.config).toEqual(config);
  expect(JSON.stringify(publica)).not.toMatch(/"(?:jogo|sementeJogo|sementes|rng|baralho)":/);
  const segunda = await criar(config.mapa);
  segunda.cliente.enviar({ v: 1, tipo: 'sala', acao: 'preencherBots' });
  await segunda.cliente.receber('sala', (m) => m.sala.assentos.length === 2);
  for (const cliente of [mesa.cliente, segunda.cliente]) {
    cliente.enviar({ v: 1, tipo: 'sala', acao: 'iniciar' });
    await cliente.receber('bemVindo', (m) => m.visao !== null);
  }
  await convidado.receber('bemVindo', (m) => m.visao !== null);
  const previa = visao(
    criarPartida(
      { regras: config.regras, mapa: config.mapa, jogadores: [{ id: 0 }, { id: 1 }] },
      { mapa: 987654321, jogo: 0 },
    ),
    null,
  ).geografia;
  expect(mesa.cliente.geografia).toEqual(previa);
  expect(convidado.geografia).toEqual(previa);
  expect(segunda.cliente.geografia).toEqual(previa);
  // Quem começa é sorteado: funda quem estiver na vez, e o outro recebe o avanço.
  const [fundador, outro] = mesa.cliente.acoes.length
    ? [mesa.cliente, convidado]
    : [convidado, mesa.cliente];
  fundador.enviar({
    v: 1,
    tipo: 'comando',
    id: 'fundacao-publica',
    comando: { jogador: fundador.assento!, tipo: 'padrao' },
  });
  await fundador.receber('avanco', (m) => m.id === 'fundacao-publica');
  await outro.receber('avanco');
  const retomada = await convidado.sincronizar();
  expect(retomada.sala.config.mapa.opcoes?.sementeMapa).toBe(987654321);
  for (const cliente of [mesa.cliente, convidado, segunda.cliente]) {
    for (const mensagem of cliente.historico)
      expect(JSON.stringify(mensagem)).not.toMatch(/"(?:jogo|sementeJogo|sementes|rng|baralho)":/);
  }
});

it('mantém a semente pública ao reconfigurar só estilo/tamanho e ao ler uma sala antiga', async () => {
  const mesa = await criar();
  const inicial = await mesa.cliente.sincronizar();
  const config = { ...inicial.sala.config, mapa: { id: 'medio', opcoes: { estilo: 'sertao' } } };
  mesa.cliente.enviar({ v: 1, tipo: 'sala', acao: 'configurar', config });
  const atualizada = await mesa.cliente.receber('sala', (m) => m.sala.config.mapa.id === 'medio');
  expect(atualizada.sala.config.mapa.opcoes).toEqual({ estilo: 'sertao', sementeMapa: 123 });
  await runInDurableObject(mesa.stub, (i, ctx) => {
    const meta = i.carregarMeta()!;
    delete meta.sala.config.mapa.opcoes!.sementeMapa;
    delete meta.sala.niveisBotDisponiveis;
    ctx.storage.sql.exec("UPDATE meta SET valor = ? WHERE chave = 'sala'", JSON.stringify(meta));
  });
  expect((await mesa.cliente.sincronizar()).sala).toMatchObject({
    config: { mapa: { opcoes: { estilo: 'sertao', sementeMapa: 123 } } },
    niveisBotDisponiveis: ['facil', 'normal', 'dificil'],
  });
});
