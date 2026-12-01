import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarApi, identidadeDesenvolvimento, lerConvite } from './api.js';

describe('convites da sala', () => {
  it('codifica a identidade local sem confundir nomes com acentos ou espaços', () => {
    const identidade = identidadeDesenvolvimento('Ana D’Ávila');
    expect(identidade).toMatch(/^[a-zA-Z0-9._-]{1,80}$/);
    expect(identidade).not.toBe(identidadeDesenvolvimento('Ana DAvila'));
    expect(identidadeDesenvolvimento('Ana')).toBe(identidadeDesenvolvimento(' Ana '));
    expect(identidadeDesenvolvimento('Ana Silva')).toBe(identidadeDesenvolvimento(' Ana  Silva '));
  });
  it('aceita código simples, link compartilhado e link de partida', () => {
    expect(lerConvite(' abcd234 ')).toBe('ABCD234');
    expect(lerConvite('https://exemplo.test/?sala=ABCD234')).toBe('ABCD234');
    expect(lerConvite('https://exemplo.test/partidas/ABCD234')).toBe('ABCD234');
  });
  it('recusa código truncado, caracteres ambíguos e endereços sem convite', () => {
    expect(lerConvite('ABCD23')).toBeNull();
    expect(lerConvite('ABCD01O')).toBeNull();
    expect(lerConvite('https://exemplo.test/')).toBeNull();
  });
});

describe('identificação HTTP do saguão', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  function servidor() {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json({ usuario: { id: '01K00000000000000000000000', nome: 'Ana' }, partidas: [] }),
      );
    vi.stubGlobal('fetch', fetch);
    return fetch;
  }
  it('envia identidade explícita somente no ambiente de desenvolvimento', async () => {
    vi.stubEnv('DEV', true);
    const fetch = servidor();
    await criarApi('Ana').eu();
    expect(fetch).toHaveBeenCalledWith(
      '/api/eu',
      expect.objectContaining({ headers: { 'X-Dev-Usuario': 'Ana' }, credentials: 'same-origin' }),
    );
  });
  it('consulta /api/eu sem identidade forjada em produção', async () => {
    vi.stubEnv('DEV', false);
    const fetch = servidor();
    await criarApi('Ana').eu();
    expect(fetch).toHaveBeenCalledExactlyOnceWith('/api/eu', {
      method: 'GET',
      headers: {},
      credentials: 'same-origin',
    });
  });
  it.each([
    [401, 'naoAutenticado'],
    [429, 'limitePedidos'],
  ])('reconhece HTTP %s mesmo quando o intermediário não devolve JSON', async (status, codigo) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status })));
    await expect(criarApi().eu()).rejects.toMatchObject({ codigo });
  });
  it('preserva o código de uma reserva recuperável sem repetir a criação', async () => {
    const fetch = vi.fn().mockResolvedValue(
      Response.json(
        {
          codigo: 'inicializacaoPendente',
          params: { id: '01K00000000000000000000001', codigo: 'ABCD234' },
        },
        { status: 503 },
      ),
    );
    vi.stubGlobal('fetch', fetch);
    await expect(criarApi().criar({ vagas: 2 })).rejects.toMatchObject({
      codigo: 'inicializacaoPendente',
      params: { id: '01K00000000000000000000001', codigo: 'ABCD234' },
    });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
