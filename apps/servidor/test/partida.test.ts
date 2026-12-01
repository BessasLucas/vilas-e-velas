import { env } from 'cloudflare:workers';
import {
  SELF,
  evictDurableObject,
  runDurableObjectAlarm,
  runInDurableObject,
} from 'cloudflare:test';
import { afterEach, describe, expect, it } from 'vitest';
import { aplicar, criarPartida, eventosVisiveis, visao } from '@vivelas/motor';
import type { Comando, ConfigPartida, Estado, Evento, Sementes } from '@vivelas/motor';
import { separarVisao, VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { PedidoCriarSala, RespostaCriarSala } from '@vivelas/protocolo';
import { assentoZeroComeca } from './ordem.js';
import { LIMITES_PARTIDA } from '../src/partida.js';
import type { MetaPartida } from '../src/partida.js';
import { Cliente } from './cliente.js';
import { escolherJogada, sorteador } from './jogadas.js';

const abertos: Cliente[] = [];
let contador = 0;
const sorteio = sorteador();
const v = VERSAO_PROTOCOLO;

async function pedir(
  caminho: string,
  usuario: string,
  metodo = 'GET',
  corpo?: unknown,
): Promise<Response> {
  return SELF.fetch(`https://mesa.test${caminho}`, {
    method: metodo,
    headers: { 'X-Dev-Usuario': usuario, 'Content-Type': 'application/json' },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
}
async function conectar(id: string, usuario: string, desde = -1): Promise<Cliente> {
  const resposta = await SELF.fetch(`https://mesa.test/api/partidas/${id}/ws`, {
    headers: { 'X-Dev-Usuario': usuario, Upgrade: 'websocket' },
  });
  expect(resposta.status, resposta.status === 101 ? '' : await resposta.text()).toBe(101);
  const socket = resposta.webSocket!;
  socket.accept();
  const cliente = new Cliente(socket);
  abertos.push(cliente);
  await cliente.sincronizar(desde);
  return cliente;
}
async function criarMesa(quantidade = 2, iniciar = true, config: PedidoCriarSala = {}) {
  const prefixo = `mesa-${Date.now()}-${contador++}`;
  const usuarios = Array.from({ length: quantidade }, (_, i) => `${prefixo}-${i}`);
  const resposta = await pedir('/api/partidas', usuarios[0]!, 'POST', {
    vagas: quantidade,
    ...config,
  });
  expect(resposta.status, await resposta.clone().text()).toBe(201);
  const sala = await resposta.json<RespostaCriarSala>();
  const stub = env.PARTIDA.getByName(sala.id);
  let agora = Date.now() + 3_600_000;
  await runInDurableObject(stub, (instancia) => {
    instancia.relogio = { agora: () => agora };
  });
  const clientes: Cliente[] = [];
  for (const usuario of usuarios) {
    const cliente = await conectar(sala.id, usuario);
    clientes.push(cliente);
    if (cliente.assento === null) {
      cliente.enviar({ v, tipo: 'sala', acao: 'entrar' });
      await cliente.receber('bemVindo', (m) => m.assento !== null);
    }
  }
  if (iniciar) {
    await assentoZeroComeca(stub);
    clientes[0]!.enviar({ v, tipo: 'sala', acao: 'iniciar' });
    await Promise.all(clientes.map((c) => c.receber('bemVindo', (m) => m.visao !== null)));
  }
  return {
    ...sala,
    usuarios,
    clientes,
    stub,
    agora: () => agora,
    avancarRelogio: (ms = 1001) => {
      agora += ms;
    },
  };
}
type Mesa = Awaited<ReturnType<typeof criarMesa>>;
async function lerEstado(mesa: Mesa): Promise<Estado> {
  return runInDurableObject(mesa.stub, (instancia) => instancia.carregarEstado()!);
}
async function lerMeta(mesa: Mesa): Promise<MetaPartida> {
  return runInDurableObject(mesa.stub, (instancia) => instancia.carregarMeta()!);
}
async function jogada(mesa: Mesa, comando?: Comando, id?: string) {
  const disponiveis = mesa.clientes.filter((c) =>
    c.acoes.some((a) => a.pagavel !== false && !a.motivo),
  );
  const ator = comando
    ? mesa.clientes.find((c) => c.assento === comando!.jogador)!
    : disponiveis[Math.floor(sorteio() * disponiveis.length)]!;
  expect(ator).toBeDefined();
  comando ??= escolherJogada(
    { ...ator.visao!, geografia: ator.geografia! },
    ator.assento!,
    ator.acoes,
    sorteio,
  );
  const anterior = ator.n;
  id ??= `jogada-${anterior}-${comando.jogador}`;
  mesa.avancarRelogio();
  ator.enviar({ v, tipo: 'comando', id, comando });
  const mensagens = await Promise.all(
    mesa.clientes.map((c) => c.receber('avanco', (m) => m.n > anterior)),
  );
  return { comando, id, mensagens };
}

afterEach(async () => {
  for (const cliente of abertos.splice(0)) {
    try {
      cliente.fechar();
    } catch {
      /* O teste de desconexão já fechou esta ponta. */
    }
  }
});

describe('PartidaDO no runtime Workers e SQLite reais', () => {
  it('1. joga uma partida completa por WebSocket, do convite ao arquivo D1', async () => {
    const mesa = await criarMesa();
    expect(
      await (await pedir(`/api/partidas/${mesa.codigo}`, mesa.usuarios[1]!)).json(),
    ).toMatchObject({ id: mesa.id, codigo: mesa.codigo, estado: 'em_jogo' });
    let comandos = 0;
    while (mesa.clientes[0]!.visao!.fase !== 'fim' && comandos < 6000) {
      await jogada(mesa);
      comandos++;
    }
    expect(mesa.clientes[0]!.visao!.fase).toBe('fim');
    const fim = await mesa.clientes[0]!.receber('fim');
    expect(fim.resultado.vencedor).not.toBeNull();
    type Arquivo = { config: string; sementes: string; comandos: string; versao_esquema: number };
    await expect
      .poll(async () =>
        env.DB.prepare('SELECT * FROM partida_arquivo WHERE partida = ?')
          .bind(mesa.id)
          .first<Arquivo>(),
      )
      .not.toBeNull();
    const arquivo = (await env.DB.prepare('SELECT * FROM partida_arquivo WHERE partida = ?')
      .bind(mesa.id)
      .first<Arquivo>())!;
    let repetido = criarPartida(
      JSON.parse(arquivo.config) as ConfigPartida,
      JSON.parse(arquivo.sementes) as Sementes,
    );
    const registro = JSON.parse(arquivo.comandos) as Comando[];
    expect(registro).toHaveLength(comandos);
    for (const comando of registro) {
      const resultado = aplicar(repetido, comando);
      expect(resultado.ok).toBe(true);
      if (resultado.ok) repetido = resultado.estado;
    }
    expect(repetido).toEqual(await lerEstado(mesa));
    const partida = await env.DB.prepare('SELECT estado,vencedor FROM partidas WHERE id = ?')
      .bind(mesa.id)
      .first();
    expect(partida).toMatchObject({ estado: 'encerrada' });
    const jogadores = await env.DB.prepare(
      'SELECT resultado,pontos FROM partida_jogadores WHERE partida = ?',
    )
      .bind(mesa.id)
      .all();
    expect(jogadores.results).toHaveLength(2);
    expect(jogadores.results.filter((j) => j.resultado === 'vitoria')).toHaveLength(1);
    console.log(
      JSON.stringify({
        teste: 'partidaCompleta',
        comandos,
        turnos: repetido.turno,
        eventos: repetido.proximoEvento,
      }),
    );
  });

  it('2. reconecta outro aparelho e recebe exatamente os eventos que perdeu', async () => {
    const mesa = await criarMesa();
    await jogada(mesa);
    await jogada(mesa);
    const antigo = mesa.clientes[0]!;
    const desde = antigo.n;
    antigo.fechar();
    const ator = mesa.clientes[1]!;
    mesa.avancarRelogio();
    ator.enviar({
      v,
      tipo: 'comando',
      id: 'durante-ausencia',
      comando: { jogador: 1, tipo: 'padrao' },
    });
    await ator.receber('avanco', (m) => m.n > desde);
    const esperado = await runInDurableObject(mesa.stub, (_instancia, estado) => {
      const linhas = estado.storage.sql
        .exec<{ evento: string }>('SELECT evento FROM eventos WHERE n > ? ORDER BY n', desde)
        .toArray();
      return eventosVisiveis(
        linhas.map((l) => JSON.parse(l.evento) as Evento),
        0,
      );
    });
    const novo = await conectar(mesa.id, mesa.usuarios[0]!, desde);
    const recebida = [...novo.historico].reverse().find((m) => m.tipo === 'bemVindo')!;
    expect(recebida).toMatchObject({ assento: 0, eventos: esperado });
    expect(novo.n).toBe(ator.n);
    expect(esperado.length).toBeGreaterThan(0);
    expect(esperado.every((e) => e.n > desde)).toBe(true);
  });

  it('3. reenvio e repetição fora de ordem preservam o resultado e não aplicam duas vezes', async () => {
    const mesa = await criarMesa();
    const primeira = await jogada(mesa, { jogador: 0, tipo: 'padrao' }, 'pedido-original');
    const antes = await lerEstado(mesa);
    mesa.clientes[0]!.enviar({ v, tipo: 'comando', id: primeira.id, comando: primeira.comando });
    expect(await mesa.clientes[0]!.receber('avanco', (m) => m.id === primeira.id)).toEqual(
      primeira.mensagens[0],
    );
    expect(await lerEstado(mesa)).toEqual(antes);
    await jogada(mesa);
    const depois = await lerEstado(mesa);
    mesa.clientes[0]!.enviar({ v, tipo: 'comando', id: primeira.id, comando: primeira.comando });
    expect(await mesa.clientes[0]!.receber('avanco', (m) => m.id === primeira.id)).toEqual(
      primeira.mensagens[0],
    );
    expect(await lerEstado(mesa)).toEqual(depois);
    const quantidade = await runInDurableObject(
      mesa.stub,
      (_i, s) => s.storage.sql.exec<{ n: number }>('SELECT COUNT(*) AS n FROM comandos').one().n,
    );
    expect(quantidade).toBe(2);
  });

  it('4. prazo aplica padrão; três faltas ativam bot e uma ação humana reassume', async () => {
    const mesa = await criarMesa();
    let meta = await lerMeta(mesa);
    let aplicados = 0;
    while (!meta.sala.assentos.some((a) => a.faltas >= 3) && aplicados < 16) {
      const proximo = Math.min(...meta.prazos.map((p) => p.venceEm));
      mesa.avancarRelogio(proximo - mesa.agora() + 1);
      const anterior = await lerEstado(mesa);
      expect(await runDurableObjectAlarm(mesa.stub)).toBe(true);
      const atual = await lerEstado(mesa);
      expect(atual.proximoEvento).toBeGreaterThan(anterior.proximoEvento);
      aplicados++;
      meta = await lerMeta(mesa);
    }
    const substituido = meta.sala.assentos.find((a) => a.faltas >= 3)!;
    expect(substituido).toMatchObject({ bot: true, faltas: 3 });
    // Avança apenas as decisões dos demais até chegar à vez do humano substituído.
    for (
      let i = 0;
      i < 8 && !(await lerMeta(mesa)).prazos.some((p) => p.jogador === substituido.assento);
      i++
    ) {
      const estado = await lerEstado(mesa);
      const atual = mesa.clientes.find((c) => c.assento === estado.atual)!;
      await atual.sincronizar(atual.n);
      await jogada(mesa, { jogador: estado.atual, tipo: 'padrao' });
    }
    const antes = (await lerEstado(mesa)).proximoEvento - 1;
    const cliente = mesa.clientes.find((c) => c.assento === substituido.assento)!;
    cliente.enviar({
      v,
      tipo: 'comando',
      id: 'humano-retornou',
      comando: { jogador: substituido.assento, tipo: 'padrao' },
    });
    await cliente.receber('avanco', (m) => m.n > antes);
    expect(
      (await lerMeta(mesa)).sala.assentos.find((a) => a.assento === substituido.assento),
    ).toMatchObject({ bot: false, faltas: 0 });
  });

  it('5. saída libera vaga, transfere anfitrião e encerra a sala vazia', async () => {
    const mesa = await criarMesa(2, false);
    const segundo = (await lerMeta(mesa)).sala.assentos[1]!.usuario;
    mesa.clientes[0]!.enviar({ v, tipo: 'sala', acao: 'sair' });
    const sala = await mesa.clientes[1]!.receber('sala', (m) => m.sala.assentos.length === 1);
    expect(sala.sala.anfitriao).toBe(segundo);
    const terceiro = await conectar(mesa.id, `terceiro-${contador++}`);
    terceiro.enviar({ v, tipo: 'sala', acao: 'entrar' });
    expect((await terceiro.receber('bemVindo', (m) => m.assento !== null)).assento).toBe(0);
    terceiro.enviar({ v, tipo: 'sala', acao: 'sair' });
    await terceiro.receber('bemVindo', (m) => m.assento === null);
    mesa.clientes[1]!.enviar({ v, tipo: 'sala', acao: 'sair' });
    const encerrada = await mesa.clientes[1]!.receber('sala', (m) => m.sala.estado === 'encerrada');
    expect(encerrada.sala.assentos).toEqual([]);
    await expect
      .poll(
        async () =>
          (await env.DB.prepare('SELECT estado FROM partidas WHERE id = ?').bind(mesa.id).first())
            ?.estado,
      )
      .toBe('encerrada');
  });

  it('6. mensagens de cada assento são projeções exatas das consultas públicas do motor', async () => {
    const mesa = await criarMesa();
    for (let passo = 0; passo < 25; passo++) {
      const { mensagens } = await jogada(mesa);
      const estado = await lerEstado(mesa);
      for (let jogador = 0; jogador < mesa.clientes.length; jogador++) {
        const mensagem = mensagens[jogador]!;
        const { visao: dinamica } = separarVisao(visao(estado, jogador));
        expect(mensagem.visao).toEqual(dinamica);
        const eventos = await runInDurableObject(mesa.stub, (_i, s) =>
          s.storage.sql
            .exec<{ evento: string }>(
              'SELECT evento FROM eventos WHERE n >= ? AND n <= ? ORDER BY n',
              mensagem.eventos[0]?.n ?? mensagem.n,
              mensagem.n,
            )
            .toArray()
            .map((l) => JSON.parse(l.evento) as Evento),
        );
        expect(mensagem.eventos).toEqual(eventosVisiveis(eventos, jogador));
        const rival = mensagem.visao.jogadores.find((j) => j.id !== jogador)!;
        expect(rival).not.toHaveProperty('recursos');
        expect(rival).not.toHaveProperty('cartas');
        expect(mensagem).not.toHaveProperty('geografia');
      }
    }
    for (const cliente of mesa.clientes) {
      for (const mensagem of cliente.historico) {
        const serializado = JSON.stringify(mensagem);
        for (const segredo of ['"rng":', '"sementes":', '"sementeJogo":', '"baralho":', '"email":'])
          expect(serializado).not.toContain(segredo);
      }
    }
  });

  it('7. apagar instantâneo e despejar o objeto repete comandos e recupera estado e eventos', async () => {
    const mesa = await criarMesa();
    for (let i = 0; i < 12; i++) await jogada(mesa);
    const antes = await lerEstado(mesa);
    await runInDurableObject(mesa.stub, (_instancia, estado) => {
      estado.storage.sql.exec('DELETE FROM instantaneo');
    });
    await evictDurableObject(mesa.stub);
    expect(await lerEstado(mesa)).toEqual(antes);
    const reconexao = await mesa.clientes[0]!.sincronizar(-1);
    const eventos = await runInDurableObject(mesa.stub, (_i, s) =>
      s.storage.sql
        .exec<{ evento: string }>('SELECT evento FROM eventos ORDER BY n')
        .toArray()
        .map((l) => JSON.parse(l.evento) as Evento),
    );
    expect(reconexao.eventos).toEqual(eventosVisiveis(eventos, 0));
  });

  it('hiberna WebSockets e processa outro comando após despejar a instância', async () => {
    const mesa = await criarMesa();
    const primeira = await jogada(mesa, { jogador: 0, tipo: 'padrao' }, 'antes-despejo');
    await evictDurableObject(mesa.stub);
    await runInDurableObject(mesa.stub, (instancia) => {
      instancia.relogio = { agora: mesa.agora };
    });
    const segunda = await jogada(mesa);
    expect(segunda.mensagens[0]!.n).toBeGreaterThan(primeira.mensagens[0]!.n);
    mesa.clientes[0]!.enviar({ v, tipo: 'comando', id: primeira.id, comando: primeira.comando });
    expect(await mesa.clientes[0]!.receber('avanco', (m) => m.id === primeira.id)).toEqual(
      primeira.mensagens[0],
    );
    expect(await runInDurableObject(mesa.stub, (_i, s) => s.getWebSockets().length)).toBe(2);
  });

  it('recusa mensagens malformadas, gigantes, versões incompatíveis e jogadores forjados sem derrubar a mesa', async () => {
    const mesa = await criarMesa();
    const cliente = mesa.clientes[0]!;
    const antes = await lerEstado(mesa);
    for (const [texto, codigo] of [
      ['{', 'mensagemMalformada'],
      [JSON.stringify({ v, tipo: 'ping', extra: 'x'.repeat(9000) }), 'mensagemGrande'],
      [JSON.stringify({ v, tipo: 'ping', extra: 'á'.repeat(5000) }), 'mensagemGrande'],
      [JSON.stringify({ v: 999, tipo: 'ping' }), 'versaoIncompativel'],
    ]) {
      cliente.socket.send(texto!);
      expect((await cliente.receber('recusa')).erro.codigo).toBe(codigo);
    }
    cliente.enviar({ v, tipo: 'comando', id: 'fraude', comando: { jogador: 1, tipo: 'padrao' } });
    expect((await cliente.receber('recusa')).erro.codigo).toBe('jogadorIncorreto');
    expect(await lerEstado(mesa)).toEqual(antes);
    cliente.enviar({ v, tipo: 'ping' });
    await cliente.receber('pong');
    await jogada(mesa);
  });

  it('limita rajadas por conexão e três conexões por usuário, inclusive após hibernar', async () => {
    const mesa = await criarMesa();
    await conectar(mesa.id, mesa.usuarios[0]!);
    await conectar(mesa.id, mesa.usuarios[0]!);
    const excedente = await SELF.fetch(`https://mesa.test/api/partidas/${mesa.id}/ws`, {
      headers: { 'X-Dev-Usuario': mesa.usuarios[0]!, Upgrade: 'websocket' },
    });
    expect(excedente.status).toBe(429);
    expect(await excedente.json()).toEqual({ codigo: 'limiteConexoes' });
    mesa.avancarRelogio();
    for (let i = 0; i < LIMITES_PARTIDA.mensagensPorSegundo + 1; i++)
      mesa.clientes[0]!.enviar({ v, tipo: 'ping' });
    expect((await mesa.clientes[0]!.receber('recusa')).erro.codigo).toBe('limiteMensagens');
    for (let i = 0; i < LIMITES_PARTIDA.mensagensPorSegundo; i++)
      await mesa.clientes[0]!.receber('pong');
    await evictDurableObject(mesa.stub);
    await runInDurableObject(mesa.stub, (i) => {
      i.relogio = { agora: mesa.agora };
    });
    mesa.clientes[0]!.enviar({ v, tipo: 'ping' });
    expect((await mesa.clientes[0]!.receber('recusa')).erro.codigo).toBe('limiteMensagens');
    mesa.avancarRelogio();
    mesa.clientes[0]!.enviar({ v, tipo: 'ping' });
    await mesa.clientes[0]!.receber('pong');
  });

  it('pausa após 30 minutos sem humanos, retoma e arquiva abandono após sete dias', async () => {
    const mesa = await criarMesa();
    await runInDurableObject(mesa.stub, (instancia, armazenamento) => {
      const estado = instancia.carregarEstado()!;
      const indice = estado.modulos.cartas.baralho.indexOf('reliquia');
      estado.modulos.cartas.baralho.splice(indice, 1);
      estado.jogadores[0]!.cartas.push({ tipo: 'reliquia', turno: 0 });
      armazenamento.storage.sql.exec(
        'UPDATE instantaneo SET estado = ? WHERE id = 1',
        JSON.stringify(estado),
      );
    });
    const espectador = await conectar(mesa.id, `espectador-${contador++}`);
    for (const c of mesa.clientes) c.fechar();
    await expect.poll(async () => (await lerMeta(mesa)).semHumanosDesde).not.toBeNull();
    const estado = await lerEstado(mesa);
    mesa.avancarRelogio(30 * 60_000 + 1);
    await runDurableObjectAlarm(mesa.stub);
    expect((await lerMeta(mesa)).sala.pausada).toBe(true);
    expect(await lerEstado(mesa)).toEqual(estado);
    const voltou = await conectar(mesa.id, mesa.usuarios[0]!);
    expect((await lerMeta(mesa)).sala.pausada).toBe(false);
    voltou.fechar();
    await expect.poll(async () => (await lerMeta(mesa)).semHumanosDesde).not.toBeNull();
    mesa.avancarRelogio(7 * 24 * 60 * 60_000 + 1);
    await runDurableObjectAlarm(mesa.stub);
    expect((await lerMeta(mesa)).sala.estado).toBe('abandonada');
    const fim = await espectador.receber('fim');
    const publica = visao(await lerEstado(mesa), null);
    for (const resultado of fim.resultado.jogadores)
      expect(resultado.pontos).toBe(
        publica.jogadores.find((j) => j.id === resultado.assento)!.pontos,
      );
    expect(
      await env.DB.prepare('SELECT partida FROM partida_arquivo WHERE partida = ?')
        .bind(mesa.id)
        .first(),
    ).not.toBeNull();
  });
});
