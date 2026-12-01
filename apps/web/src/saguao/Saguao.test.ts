// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_SALA_PADRAO } from '@vivelas/protocolo';
import { Saguao } from './Saguao.js';
import { fraseErro, textos } from '../textos/index.js';

const id = '01K00000000000000000000000';
const reserva = { id, codigo: 'ABCD234' };

beforeEach(() => {
  vi.stubEnv('DEV', false);
  location.href = 'https://mesa.test/';
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function montar(nome = 'Jogador') {
  const fetch = vi.fn(async (caminho: string, opcoes: RequestInit) => {
    if (caminho === '/api/eu' && opcoes.method === 'GET')
      return Response.json({ usuario: { id, nome }, partidas: [] });
    if (caminho === '/api/eu' && opcoes.method === 'PATCH')
      return Response.json({ usuario: { id, nome: 'Ana' } });
    if (caminho === '/api/partidas') return Response.json(reserva);
    if (caminho === '/api/historico') return Response.json({ partidas: [] });
    return Response.json({
      ...reserva,
      estado: 'sala',
      anfitriao: id,
      config: CONFIG_SALA_PADRAO,
      assentos: [],
      pausada: false,
    });
  });
  vi.stubGlobal('fetch', fetch);
  const onOnline = vi.fn();
  render(createElement(Saguao, { onLocal: vi.fn(), onOnline }));
  return { fetch, onOnline };
}

describe('nome e identidade na entrada publicada', () => {
  it('explica o vínculo com o navegador sem consultar identidade na página inicial', () => {
    const { fetch } = montar();
    expect(screen.getByText(textos.avisoNavegador)).toBeDefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each(['criar', 'entrar'])('pede e salva o nome antes de %s a sala', async (acao) => {
    const { fetch, onOnline } = montar();
    fireEvent.click(screen.getByRole('button', { name: textos.online }));
    const campo = screen.getByLabelText(textos.nome) as HTMLInputElement;
    expect(campo.value).toBe('');
    fireEvent.change(campo, { target: { value: '  Ana  ' } });
    if (acao === 'criar') {
      fireEvent.click(screen.getByRole('button', { name: textos.criar }));
      fireEvent.submit(screen.getByRole('button', { name: textos.criar }).closest('form')!);
    } else {
      fireEvent.change(screen.getByLabelText(textos.convite), { target: { value: 'ABCD234' } });
      fireEvent.submit(screen.getByRole('button', { name: textos.entrar }).closest('form')!);
    }
    await waitFor(() => expect(onOnline).toHaveBeenCalledTimes(1));
    expect(fetch.mock.calls.map(([caminho, opcoes]) => [caminho, opcoes.method])).toEqual([
      ['/api/eu', 'GET'],
      ['/api/eu', 'PATCH'],
      [
        acao === 'criar' ? '/api/partidas' : '/api/partidas/ABCD234',
        acao === 'criar' ? 'POST' : 'GET',
      ],
    ]);
    expect(fetch.mock.calls[1]![1].body).toBe(JSON.stringify({ nome: 'Ana' }));
    for (const [, opcoes] of fetch.mock.calls) {
      expect(opcoes.credentials).toBe('same-origin');
      expect(opcoes.headers).not.toHaveProperty('X-Dev-Usuario');
    }
    expect(onOnline.mock.calls[0]![0]).toMatchObject({ usuarioId: id, sala: reserva });
  });

  it('impede a criação com nome vazio antes de consultar o servidor', async () => {
    const { fetch, onOnline } = montar();
    fireEvent.click(screen.getByRole('button', { name: textos.online }));
    fireEvent.click(screen.getByRole('button', { name: textos.criar }));
    fireEvent.submit(screen.getByRole('button', { name: textos.criar }).closest('form')!);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe(fraseErro('nomeInvalido')),
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(onOnline).not.toHaveBeenCalled();
  });

  it('consulta o histórico sem exigir nome nem sobrescrever o nome salvo', async () => {
    const { fetch } = montar('Bia');
    fireEvent.click(screen.getByRole('button', { name: textos.online }));
    fireEvent.click(screen.getByRole('button', { name: textos.historico }));
    await waitFor(() => expect(screen.getByText(textos.saudar('Bia'))).toBeDefined());
    expect(fetch.mock.calls.map(([caminho, opcoes]) => [caminho, opcoes.method])).toEqual([
      ['/api/eu', 'GET'],
      ['/api/historico', 'GET'],
    ]);
  });

  it.each([
    [401, 'naoAutenticado'],
    [429, 'limiteIdentidades'],
  ])('mostra uma frase clara quando a identificação recebe %s', async (status, codigo) => {
    const { fetch, onOnline } = montar();
    fetch.mockImplementation(async () => Response.json({ codigo }, { status }));
    fireEvent.click(screen.getByRole('button', { name: textos.online }));
    fireEvent.change(screen.getByLabelText(textos.nome), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: textos.criar }));
    fireEvent.submit(screen.getByRole('button', { name: textos.criar }).closest('form')!);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(fraseErro(codigo)));
    expect(fraseErro(codigo)).not.toBe(fraseErro('erroInterno'));
    expect(onOnline).not.toHaveBeenCalled();
  });
});
