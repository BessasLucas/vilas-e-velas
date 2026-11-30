import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { env } from 'cloudflare:workers';
import { SELF, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it, vi } from 'vitest';
import { codigoConvite, ulid } from '../src/identificadores.js';
import type { RespostaCriarSala, RespostaEu, SalaPublica } from '@vivelas/protocolo';
import { atender } from '../src/worker.js';
import type { Env } from '../src/tipos.js';
import { Cliente } from './cliente.js';

const usuario = () => `http-${crypto.randomUUID()}`;
const headers = (id: string) => ({ 'X-Dev-Usuario': id, 'Content-Type': 'application/json' });

describe('HTTP autenticado e proteção do catálogo', () => {
  it('recusa Origin de outro site ou null em mutações e WebSocket, aceitando a própria origem', async () => {
    const id = usuario();
    for (const origem of ['https://outro.test', 'null']) {
      const criacao = await SELF.fetch('https://mesa.test/api/partidas', {
        method: 'POST',
        headers: { ...headers(id), Origin: origem },
        body: JSON.stringify({ vagas: 2 }),
      });
      expect(criacao.status).toBe(403);
      expect(await criacao.json()).toEqual({ codigo: 'origemInvalida' });
      const nome = await SELF.fetch('https://mesa.test/api/eu', {
        method: 'PATCH',
        headers: { ...headers(id), Origin: origem },
        body: JSON.stringify({ nome: 'Intruso' }),
      });
      expect(nome.status).toBe(403);
      expect(await nome.json()).toEqual({ codigo: 'origemInvalida' });
    }
    const eu = await SELF.fetch('https://mesa.test/api/eu', { headers: headers(id) });
    expect((await eu.json<RespostaEu>()).partidas).toEqual([]);
    const resposta = await SELF.fetch('https://mesa.test/api/partidas', {
      method: 'POST',
      headers: { ...headers(id), Origin: 'https://mesa.test' },
      body: JSON.stringify({ vagas: 2 }),
    });
    expect(resposta.status).toBe(201);
    const sala = await resposta.json<RespostaCriarSala>();
    for (const origem of ['https://outro.test', 'null']) {
      const ws = await SELF.fetch(`https://mesa.test/api/partidas/${sala.id}/ws`, {
        headers: { ...headers(id), Origin: origem, Upgrade: 'websocket' },
      });
      expect(ws.status).toBe(403);
      expect(await ws.json()).toEqual({ codigo: 'origemInvalida' });
    }
    const propria = await SELF.fetch(`https://mesa.test/api/partidas/${sala.id}/ws`, {
      headers: { ...headers(id), Origin: 'https://mesa.test', Upgrade: 'websocket' },
    });
    expect(propria.status).toBe(101);
    propria.webSocket!.accept();
    propria.webSocket!.close(1000, 'fim');
  });

  it.each(['convite', 'websocket'] as const)(
    'recupera pelo %s uma reserva D1 cuja inicialização falhou',
    async (entrada) => {
      const id = usuario();
      const falha = new Error('indisponibilidadeSimulada');
      const namespace = {
        getByName: () => ({
          fetch: async () => {
            throw falha;
          },
        }),
      } as unknown as Env['PARTIDA'];
      const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      let resposta: Response;
      try {
        resposta = await atender(
          new Request('https://mesa.test/api/partidas', {
            method: 'POST',
            headers: headers(id),
            body: JSON.stringify({ vagas: 2, mapa: { id: 'medio' } }),
          }),
          { ...env, PARTIDA: namespace },
        );
        expect(log).toHaveBeenCalledWith('falhaInicializacao', falha);
      } finally {
        log.mockRestore();
      }
      expect(resposta.status).toBe(503);
      const pendente = await resposta.json<{ codigo: string; params: RespostaCriarSala }>();
      expect(pendente.codigo).toBe('inicializacaoPendente');
      expect(pendente.params.id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
      expect(pendente.params.codigo).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/);
      const sala = pendente.params;
      expect(
        await env.DB.prepare('SELECT COUNT(*) AS total FROM partida_jogadores WHERE partida = ?')
          .bind(sala.id)
          .first('total'),
      ).toBe(0);
      const eu = await (
        await SELF.fetch('https://mesa.test/api/eu', { headers: headers(id) })
      ).json<RespostaEu>();
      expect(eu.partidas).toHaveLength(1);
      expect(eu.partidas[0]).toMatchObject({ id: sala.id, codigo: sala.codigo, estado: 'sala' });

      if (entrada === 'convite') {
        const resumo = await SELF.fetch(`https://mesa.test/api/partidas/${sala.codigo}`, {
          headers: headers(id),
        });
        expect(resumo.status).toBe(200);
        expect(await resumo.json<SalaPublica>()).toMatchObject({
          id: sala.id,
          config: { vagas: 2, mapa: { id: 'medio' } },
          assentos: [{ assento: 0, usuario: eu.usuario.id }],
        });
      } else {
        const ws = await SELF.fetch(`https://mesa.test/api/partidas/${sala.id}/ws`, {
          headers: { ...headers(id), Upgrade: 'websocket' },
        });
        expect(ws.status).toBe(101);
        ws.webSocket!.accept();
        const cliente = new Cliente(ws.webSocket!);
        try {
          const boasVindas = await cliente.sincronizar();
          expect(boasVindas).toMatchObject({
            assento: 0,
            sala: { id: sala.id, codigo: sala.codigo },
          });
        } finally {
          cliente.fechar();
        }
      }
      await expect
        .poll(async () =>
          env.DB.prepare('SELECT COUNT(*) AS total FROM partida_jogadores WHERE partida = ?')
            .bind(sala.id)
            .first('total'),
        )
        .toBe(1);
      const stub = env.PARTIDA.getByName(sala.id);
      const sementes = await runInDurableObject(
        stub,
        (instancia) => instancia.carregarMeta()!.sementes,
      );
      await SELF.fetch(`https://mesa.test/api/partidas/${sala.codigo}`, { headers: headers(id) });
      expect(
        await runInDurableObject(stub, (instancia) => instancia.carregarMeta()!.sementes),
      ).toEqual(sementes);
      const final = await (
        await SELF.fetch('https://mesa.test/api/eu', { headers: headers(id) })
      ).json<RespostaEu>();
      expect(final.partidas).toHaveLength(1);
      expect(final.partidas[0]!.id).toBe(sala.id);
    },
  );

  it('gera ULID com timestamp correto, unicidade e convite no alfabeto herdado', () => {
    const agora = 1_800_123_456_789;
    const alfabeto = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    const ids = Array.from({ length: 1000 }, () => ulid(agora));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
      expect(
        [...id.slice(0, 10)].reduce(
          (tempo, caractere) => tempo * 32 + alfabeto.indexOf(caractere),
          0,
        ),
      ).toBe(agora);
      expect(codigoConvite()).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/);
    }
    expect(() => ulid(-1)).toThrow('relogioInvalido');
  });

  it('recusa JSON malformado e limita corpo em fluxo sem confiar em Content-Length', async () => {
    const id = usuario();
    const malformado = await SELF.fetch('https://mesa.test/api/partidas', {
      method: 'POST',
      headers: headers(id),
      body: '{',
    });
    expect(malformado.status).toBe(400);
    expect(await malformado.json()).toEqual({ codigo: 'mensagemInvalida' });
    const corpo = new ReadableStream<Uint8Array>({
      start(controlador) {
        controlador.enqueue(new Uint8Array(4096).fill(32));
        controlador.enqueue(new Uint8Array(4096).fill(32));
        controlador.enqueue(new Uint8Array(1).fill(32));
        controlador.close();
      },
    });
    const grande = await SELF.fetch('https://mesa.test/api/partidas', {
      method: 'POST',
      headers: headers(id),
      body: corpo,
    });
    expect(grande.status).toBe(413);
    expect(await grande.json()).toEqual({ codigo: 'mensagemGrande' });
    const inteiro = await SELF.fetch('https://mesa.test/api/eu', { headers: headers(id) });
    expect(inteiro.status).toBe(200);
  });

  it('limita três salas abertas mesmo com cinco criações concorrentes', async () => {
    const id = usuario();
    const respostas = await Promise.all(
      Array.from({ length: 5 }, () =>
        SELF.fetch('https://mesa.test/api/partidas', {
          method: 'POST',
          headers: headers(id),
          body: JSON.stringify({ vagas: 2 }),
        }),
      ),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 201, 201, 429, 429]);
    for (const resposta of respostas) {
      const conteudo = await resposta.json();
      if (resposta.status === 429) expect(conteudo).toEqual({ codigo: 'limiteSalas' });
    }
  });

  it('valida nomes do contrato e nunca inclui e-mail na resposta pública', async () => {
    const id = usuario();
    const valido = await SELF.fetch('https://mesa.test/api/eu', {
      method: 'PATCH',
      headers: headers(id),
      body: JSON.stringify({ nome: "Joao D'Avila" }),
    });
    expect(valido.status).toBe(200);
    expect(await valido.json()).toMatchObject({ usuario: { nome: "Joao D'Avila" } });
    for (const nome of ['', '123456789012345', 'teste😀', 'linha\nquebrada', 'a@b']) {
      const resposta = await SELF.fetch('https://mesa.test/api/eu', {
        method: 'PATCH',
        headers: headers(id),
        body: JSON.stringify({ nome }),
      });
      expect(resposta.status).toBe(400);
      expect(await resposta.json()).toHaveProperty('codigo');
    }
    const eu = await SELF.fetch('https://mesa.test/api/eu', { headers: headers(id) });
    expect(await eu.text()).not.toContain('email');
  });

  it('aceita identidade local por query apenas na abertura de WebSocket', async () => {
    const id = usuario();
    const resposta = await SELF.fetch('https://mesa.test/api/partidas', {
      method: 'POST',
      headers: headers(id),
      body: JSON.stringify({ vagas: 2 }),
    });
    const sala = await resposta.json<RespostaCriarSala>();
    const http = await SELF.fetch(`https://mesa.test/api/eu?dev_usuario=${id}`);
    expect(http.status).toBe(401);
    const ws = await SELF.fetch(`https://mesa.test/api/partidas/${sala.id}/ws?dev_usuario=${id}`, {
      headers: { Upgrade: 'websocket' },
    });
    expect(ws.status).toBe(101);
    ws.webSocket!.accept();
    ws.webSocket!.close(1000, 'fim');
  });
});

it('recusa estilo desconhecido sem reservar sala e preserva estilo válido no catálogo', async () => {
  const id = usuario();
  const criar = (estilo: unknown) =>
    SELF.fetch('https://mesa.test/api/partidas', {
      method: 'POST',
      headers: headers(id),
      body: JSON.stringify({ vagas: 2, mapa: { id: 'pequeno', opcoes: { estilo } } }),
    });
  for (const estilo of ['inexistente', null, 1]) {
    const resposta = await criar(estilo);
    expect(resposta.status).toBe(400);
    expect(await resposta.json()).toEqual({ codigo: 'configuracaoInvalida' });
  }
  const resposta = await criar('ilhasIrmas');
  expect(resposta.status).toBe(201);
  const sala = await resposta.json<RespostaCriarSala>();
  const resumo = await (
    await SELF.fetch(`https://mesa.test/api/partidas/${sala.codigo}`, { headers: headers(id) })
  ).json<SalaPublica>();
  expect(resumo.config.mapa.opcoes?.estilo).toBe('ilhasIrmas');
  expect(resumo.config.regras.versao).toBe(resolverRegrasAtuais('classico').versao);
});
