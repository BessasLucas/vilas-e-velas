import { env } from 'cloudflare:workers';
import { SELF, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { afterEach, expect, it } from 'vitest';
import { aplicar, criarPartida, pendencias } from '@vivelas/motor';
import { CONFIG_SALA_PADRAO } from '@vivelas/protocolo';
import type { RespostaCriarSala } from '@vivelas/protocolo';
import { guardarInstantaneo, guardarMeta } from '../src/armazenamento.js';
import { executarComando } from '../src/execucao.js';
import { agendar, atualizarBot, atualizarPrazos } from '../src/relogio.js';
import { Cliente } from './cliente.js';

const conexoes: Cliente[] = [];
let sequencia = 0;
afterEach(() => conexoes.splice(0).forEach((cliente) => cliente.fechar()));

async function preparar(fase: 'troca' | 'descartar') {
  const usuario = `coletiva-${Date.now()}-${sequencia++}`;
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
  const conexao = await SELF.fetch(`https://mesa.test/api/partidas/${sala.id}/ws`, {
    headers: { 'X-Dev-Usuario': usuario, Upgrade: 'websocket' },
  });
  const socket = conexao.webSocket!;
  socket.accept();
  const cliente = new Cliente(socket);
  conexoes.push(cliente);
  await cliente.sincronizar();
  cliente.enviar({ v: 1, tipo: 'sala', acao: 'preencherBots' });
  await cliente.receber('sala', (m) => m.sala.assentos.length === 3);
  cliente.enviar({ v: 1, tipo: 'sala', acao: 'iniciar' });
  await cliente.receber('bemVindo', (m) => m.visao !== null);
  await runInDurableObject(stub, async (instancia, ctx) => {
    const meta = instancia.carregarMeta()!;
    let estado = criarPartida(meta.configMotor!, { mapa: 17, jogo: 23 });
    estado.fase = 'acoes';
    estado.atual = 1;
    for (const jogador of estado.jogadores) jogador.recursos = { pedra: 8, madeira: 8 };
    if (fase === 'troca') {
      const resultado = aplicar(estado, {
        jogador: 1,
        tipo: 'proporTroca',
        oferta: { madeira: 1 },
        pedido: { pedra: 1 },
      });
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      estado = resultado.estado;
    } else {
      estado.fase = 'descartar';
      estado.modulos.cavalaria.descartes = { 0: 8, 1: 8, 2: 8 };
    }
    meta.prazos = [];
    atualizarPrazos(instancia.relogio, meta, estado);
    atualizarBot(instancia.relogio, meta, estado, true);
    guardarInstantaneo(ctx, estado, -1);
    guardarMeta(ctx, meta);
    await agendar({ ctx, relogio: instancia.relogio }, meta);
  });
  await cliente.sincronizar();
  return {
    stub,
    cliente,
    lerEstado: () => runInDurableObject(stub, (i) => i.carregarEstado()!),
    lerMeta: () => runInDurableObject(stub, (i) => i.carregarMeta()!),
    avancar: async (ms = CONFIG_SALA_PADRAO.relogio.botMs) => {
      agora += ms;
      await runDurableObjectAlarm(stub);
    },
  };
}

it.each([true, false])(
  'aguarda a resposta humana %s antes de fechar a troca, sem impedir outro bot de responder',
  async (aceita) => {
    const mesa = await preparar('troca');
    const prazo = (await mesa.lerMeta()).prazos.find((p) => p.jogador === 0)!;
    await mesa.avancar();
    const aguardando = await mesa.lerEstado();
    expect(aguardando.fase).toBe('troca');
    expect(aguardando.modulos.comercio.proposta?.respostas[0]).toBeNull();
    expect(aguardando.modulos.comercio.proposta?.respostas[2]).not.toBeNull();
    expect((await mesa.lerMeta()).prazos.find((p) => p.jogador === 0)).toEqual(prazo);
    expect((await mesa.lerMeta()).proximoBotEm).toBeNull();
    mesa.cliente.enviar({
      v: 1,
      tipo: 'comando',
      id: 'resposta-humana',
      comando: { jogador: 0, tipo: 'responderTroca', aceita },
    });
    await mesa.cliente.receber('avanco', (m) => m.id === 'resposta-humana');
    await mesa.avancar();
    expect((await mesa.lerEstado()).modulos.comercio.proposta).toBeNull();
  },
);

it('prazo vencido do proponente espera os humanos e o alarme recusa antes de encerrar', async () => {
  const mesa = await preparar('troca');
  await runInDurableObject(mesa.stub, (instancia, ctx) => {
    const meta = instancia.carregarMeta()!;
    meta.prazos.find((p) => p.tipo === 'troca')!.venceEm = instancia.relogio.agora() + 1;
    guardarMeta(ctx, meta);
  });
  await mesa.avancar();
  expect((await mesa.lerEstado()).fase).toBe('troca');
  const meta = await mesa.lerMeta();
  const prazoHumano = meta.prazos.find((p) => p.jogador === 0)!;
  expect(await runInDurableObject(mesa.stub, (_i, ctx) => ctx.storage.getAlarm())).toBe(
    prazoHumano.venceEm,
  );
  await mesa.avancar(CONFIG_SALA_PADRAO.relogio.trocaMs - CONFIG_SALA_PADRAO.relogio.botMs);
  const estado = await mesa.lerEstado();
  expect(estado.modulos.comercio.proposta).toBeNull();
  const eventos = await runInDurableObject(mesa.stub, (_i, ctx) =>
    ctx.storage.sql
      .exec<{ evento: string }>('SELECT evento FROM eventos ORDER BY n')
      .toArray()
      .map((linha) => JSON.parse(linha.evento)),
  );
  const recusa = eventos.findIndex(
    (evento) =>
      evento.tipo === 'trocaRespondida' &&
      evento.dados.jogador === 0 &&
      evento.dados.aceita === false,
  );
  const encerramento = eventos.findIndex(
    (evento) => evento.tipo === 'trocaCancelada' || evento.tipo === 'trocaConcluida',
  );
  expect(recusa).toBeGreaterThanOrEqual(0);
  expect(encerramento).toBeGreaterThan(recusa);
});

it('a primeira resposta humana não libera o proponente enquanto outro humano ainda decide', async () => {
  const mesa = await preparar('troca');
  await runInDurableObject(mesa.stub, (instancia, ctx) => {
    const meta = instancia.carregarMeta()!;
    meta.sala.assentos[2]!.bot = false;
    atualizarBot(instancia.relogio, meta, instancia.carregarEstado()!);
    guardarMeta(ctx, meta);
  });
  mesa.cliente.enviar({
    v: 1,
    tipo: 'comando',
    id: 'primeira-resposta',
    comando: { jogador: 0, tipo: 'responderTroca', aceita: true },
  });
  await mesa.cliente.receber('avanco', (m) => m.id === 'primeira-resposta');
  await mesa.avancar();
  expect((await mesa.lerEstado()).modulos.comercio.proposta?.respostas).toMatchObject({
    0: true,
    2: null,
  });
  expect((await mesa.lerMeta()).proximoBotEm).toBeNull();
  await runInDurableObject(mesa.stub, async (instancia, ctx) => {
    const meta = instancia.carregarMeta()!;
    executarComando(
      { ctx, relogio: instancia.relogio },
      meta,
      instancia.carregarEstado()!,
      { jogador: 2, tipo: 'responderTroca', aceita: false },
      'segunda-resposta',
      null,
    );
    await agendar({ ctx, relogio: instancia.relogio }, meta);
  });
  await mesa.avancar();
  expect((await mesa.lerEstado()).modulos.comercio.proposta).toBeNull();
});

it('bots descartam as próprias mãos e só avançam a fase após o descarte humano por prazo', async () => {
  const mesa = await preparar('descartar');
  await mesa.avancar();
  await mesa.avancar();
  const estado = await mesa.lerEstado();
  expect(pendencias(estado)).toEqual([{ jogador: 0, tipo: 'descartar' }]);
  expect(estado.jogadores[0]?.recursos).toEqual({ pedra: 8, madeira: 8 });
  await mesa.avancar(CONFIG_SALA_PADRAO.relogio.descarteMs - 2 * CONFIG_SALA_PADRAO.relogio.botMs);
  expect((await mesa.lerEstado()).fase).toBe('cavalaria');
});
