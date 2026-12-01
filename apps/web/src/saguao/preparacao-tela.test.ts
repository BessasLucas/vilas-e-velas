// @vitest-environment happy-dom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONFIG_SALA_PADRAO } from '@vivelas/protocolo';
import type { SalaPublica } from '@vivelas/protocolo';
import { Saguao } from './Saguao.js';
import { SalaEspera } from './SalaEspera.js';
import { PreviaMapa } from './PreviaMapa.js';
import { gerarPrevia } from './previa-geracao.js';
import type { PedidoPrevia } from './previa-geracao.js';

const sala: SalaPublica = {
  id: '01K00000000000000000000001',
  codigo: 'ABCD234',
  estado: 'sala',
  anfitriao: 'ana',
  config: {
    ...CONFIG_SALA_PADRAO,
    mapa: { id: 'pequeno', opcoes: { estilo: 'marAberto', sementeMapa: 123 } },
    vagas: 3,
  },
  niveisBotDisponiveis: ['facil', 'normal'],
  assentos: [
    {
      assento: 0,
      usuario: 'ana',
      nome: 'Ana',
      cor: '#C53135',
      brasao: 'ancora',
      bot: false,
      desistiu: false,
      faltas: 0,
    },
    {
      assento: 1,
      usuario: null,
      nome: 'Bento',
      cor: '#2463B4',
      brasao: 'farol',
      bot: true,
      nivelBot: 'normal',
      desistiu: false,
      faltas: 0,
    },
  ],
  pausada: false,
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('preparação pelo controle da tela', () => {
  it('envia estilo, código e níveis por assento ao iniciar local', () => {
    const onLocal = vi.fn();
    render(createElement(Saguao, { onLocal, onOnline: vi.fn() }));
    fireEvent.click(screen.getByRole('button', { name: 'Jogar neste aparelho' }));
    fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
      target: { value: 'passagem' },
    });
    fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'TELMO' } });
    fireEvent.change(screen.getByLabelText('Nível de Bento'), { target: { value: 'dificil' } });
    fireEvent.change(screen.getByLabelText('Nível de Marina'), { target: { value: 'facil' } });
    fireEvent.submit(screen.getByLabelText('Código do mapa').closest('form')!);
    expect(onLocal).toHaveBeenCalledWith(
      expect.objectContaining({
        estilo: 'passagem',
        sementeMapa: parseInt('TELMO', 36),
        niveisBots: { 1: 'dificil', 2: 'facil' },
      }),
    );
  });
  it('anfitrião altera estilo, código, preenchimento e nível individual; Difícil explica indisponibilidade', () => {
    const enviarSala = vi.fn();
    render(
      createElement(SalaEspera, {
        sala,
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala,
        sair: vi.fn(),
      }),
    );
    expect(screen.getByLabelText('Estilo do arquipélago').querySelectorAll('option')).toHaveLength(
      7,
    );
    fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
      target: { value: 'terraFirme' },
    });
    expect(enviarSala).toHaveBeenLastCalledWith({
      acao: 'configurar',
      config: expect.objectContaining({
        mapa: { id: 'pequeno', opcoes: { estilo: 'terraFirme', sementeMapa: 123 } },
      }),
    });
    fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'ABC' } });
    expect(enviarSala.mock.lastCall?.[0].config.mapa.opcoes.sementeMapa).toBe(parseInt('ABC', 36));
    fireEvent.change(screen.getByLabelText('Nível de Bento'), { target: { value: 'facil' } });
    expect(enviarSala).toHaveBeenLastCalledWith({
      acao: 'configurarBot',
      assento: 1,
      nivel: 'facil',
    });
    const nivel = screen.getByLabelText('Nível dos novos bots');
    expect(within(nivel).getByRole('option', { name: 'Difícil' }).hasAttribute('disabled')).toBe(
      true,
    );
    expect(screen.getAllByText(/Difícil está disponível só/).length).toBeGreaterThan(0);
    fireEvent.change(nivel, { target: { value: 'facil' } });
    fireEvent.click(screen.getByRole('button', { name: 'Completar lugares livres com bots' }));
    expect(enviarSala).toHaveBeenLastCalledWith({ acao: 'preencherBots', nivel: 'facil' });
  });
  it('conserva estilo e código em alterações rápidas antes e durante confirmações da sala', () => {
    const enviarSala = vi.fn();
    const props = { sala, assento: 0, presenca: [], usuarioId: 'ana', enviarSala, sair: vi.fn() };
    const tela = render(createElement(SalaEspera, props));
    fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
      target: { value: 'terraFirme' },
    });
    const primeira = enviarSala.mock.lastCall![0].config;
    fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'ABC' } });
    expect(enviarSala.mock.lastCall![0].config.mapa.opcoes).toEqual({
      estilo: 'terraFirme',
      sementeMapa: parseInt('ABC', 36),
    });
    const segunda = enviarSala.mock.lastCall![0].config;
    tela.rerender(createElement(SalaEspera, { ...props, sala: { ...sala, config: primeira } }));
    fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
      target: { value: 'sertao' },
    });
    expect(enviarSala.mock.lastCall![0].config.mapa.opcoes).toEqual({
      estilo: 'sertao',
      sementeMapa: parseInt('ABC', 36),
    });
    const terceira = enviarSala.mock.lastCall![0].config;
    tela.rerender(createElement(SalaEspera, { ...props, sala: { ...sala, config: segunda } }));
    tela.rerender(createElement(SalaEspera, { ...props, sala: { ...sala, config: terceira } }));
    expect((screen.getByLabelText('Estilo do arquipélago') as HTMLSelectElement).value).toBe(
      'sertao',
    );
    expect((screen.getByLabelText('Código do mapa') as HTMLInputElement).value).toBe('ABC');
  });
  it.each(['recusa', 'reconexao', 'outraSala'] as const)(
    'descarta configurações pendentes após %s',
    (motivo) => {
      const enviarSala = vi.fn();
      const props = { sala, assento: 0, presenca: [], usuarioId: 'ana', enviarSala, sair: vi.fn() };
      const tela = render(createElement(SalaEspera, props));
      fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'ABC' } });
      if (motivo === 'recusa')
        tela.rerender(createElement(SalaEspera, { ...props, erro: 'Configuração recusada.' }));
      else if (motivo === 'reconexao')
        tela.rerender(createElement(SalaEspera, { ...props, conexao: 'reconectando' }));
      else
        tela.rerender(
          createElement(SalaEspera, {
            ...props,
            sala: { ...sala, id: '01K00000000000000000000002' },
          }),
        );
      expect((screen.getByLabelText('Código do mapa') as HTMLInputElement).value).toBe('3F');
      tela.rerender(createElement(SalaEspera, props));
      fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
        target: { value: 'sertao' },
      });
      expect(enviarSala.mock.lastCall![0].config.mapa.opcoes).toEqual({
        estilo: 'sertao',
        sementeMapa: 123,
      });
    },
  );
  it('convidado vê a escolha pública e não altera mapa ou bots', () => {
    render(
      createElement(SalaEspera, {
        sala,
        assento: 2,
        presenca: [],
        usuarioId: 'clara',
        enviarSala: vi.fn(),
        sair: vi.fn(),
      }),
    );
    expect(screen.getByLabelText('Estilo do arquipélago').hasAttribute('disabled')).toBe(true);
    expect(screen.getByLabelText('Código do mapa').getAttribute('readonly')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Sortear outro' })).toBeNull();
    expect(screen.getByText('Nível de Bento: Normal')).toBeTruthy();
  });
  it('recusa código inválido visível e libera novamente depois de sortear', () => {
    const tela = render(
      createElement(SalaEspera, {
        sala,
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala: vi.fn(),
        sair: vi.fn(),
      }),
    );
    fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'ZZZZZZZ' } });
    expect(
      (screen.getByRole('button', { name: 'Iniciar partida' }) as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByRole('alert').textContent).toContain('Use de 1 a 7');
    tela.rerender(
      createElement(SalaEspera, {
        sala: {
          ...sala,
          config: {
            ...sala.config,
            mapa: { id: 'pequeno', opcoes: { estilo: 'marAberto', sementeMapa: 456 } },
          },
        },
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala: vi.fn(),
        sair: vi.fn(),
      }),
    );
    expect((screen.getByLabelText('Código do mapa') as HTMLInputElement).checkValidity()).toBe(
      true,
    );
    expect(
      (screen.getByRole('button', { name: 'Iniciar partida' }) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
  it('trocar tamanho na folha atualiza a prévia pendente e preserva estilo e código ao salvar', () => {
    const enviarSala = vi.fn();
    render(
      createElement(SalaEspera, {
        sala,
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala,
        sair: vi.fn(),
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Alterar configuração' }));
    const folha = screen.getByRole('dialog', { name: 'Configurar a sala' });
    const tamanho = within(folha).getByLabelText('Mapa');
    fireEvent.change(tamanho, { target: { value: 'grande' } });
    expect(within(folha).getByLabelText('Código do mapa').getAttribute('value')).toBe('3F');
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar configuração' }));
    expect(enviarSala).toHaveBeenLastCalledWith({
      acao: 'configurar',
      config: expect.objectContaining({
        mapa: { id: 'grande', opcoes: { estilo: 'marAberto', sementeMapa: 123 } },
      }),
    });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('servidor habilitado libera Difícil sem substituir o nível escolhido', () => {
    render(
      createElement(SalaEspera, {
        sala: { ...sala, niveisBotDisponiveis: ['facil', 'normal', 'dificil'] },
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala: vi.fn(),
        sair: vi.fn(),
      }),
    );
    expect(
      within(screen.getByLabelText('Nível de Bento'))
        .getByRole('option', { name: 'Difícil' })
        .hasAttribute('disabled'),
    ).toBe(false);
  });
  it('mostra brasões vetoriais sobre a cor real, inclusive cores ocupadas', () => {
    const { container } = render(
      createElement(SalaEspera, {
        sala,
        assento: 0,
        presenca: [],
        usuarioId: 'ana',
        enviarSala: vi.fn(),
        sair: vi.fn(),
      }),
    );
    const cores = container.querySelectorAll<HTMLButtonElement>('.espera-cores button');
    expect(cores).toHaveLength(6);
    expect(cores[0]!.style.getPropertyValue('--cor-jogador')).toBe('#C53135');
    expect(cores[1]!.style.getPropertyValue('--cor-jogador')).toBe('#2463B4');
    expect(cores[1]!.disabled).toBe(true);
    expect(cores[0]!.querySelector('svg path')).not.toBeNull();
  });
});

describe('geração assíncrona da prévia', () => {
  it('cada controle emite somente o campo alterado', () => {
    const alterar = vi.fn();
    render(
      createElement(PreviaMapa, {
        mapa: 'pequeno',
        estilo: 'marAberto',
        sementeMapa: 123,
        alterar,
      }),
    );
    fireEvent.change(screen.getByLabelText('Estilo do arquipélago'), {
      target: { value: 'terraFirme' },
    });
    expect(alterar).toHaveBeenLastCalledWith({ estilo: 'terraFirme' });
    fireEvent.change(screen.getByLabelText('Código do mapa'), { target: { value: 'ABC' } });
    expect(alterar).toHaveBeenLastCalledWith({ sementeMapa: parseInt('ABC', 36) });
    fireEvent.click(screen.getByRole('button', { name: 'Sortear outro' }));
    expect(Object.keys(alterar.mock.lastCall![0])).toEqual(['sementeMapa']);
  });
  it('cancela Worker antigo e ignora resposta de código ultrapassado', async () => {
    vi.useFakeTimers();
    const workers: WorkerFalso[] = [];
    class WorkerFalso {
      onmessage: ((evento: MessageEvent) => void) | null = null;
      onerror = null;
      pedido: PedidoPrevia | null = null;
      terminate = vi.fn();
      constructor() {
        workers.push(this);
      }
      postMessage(pedido: PedidoPrevia) {
        this.pedido = pedido;
      }
      responder() {
        this.onmessage?.({ data: { geografia: gerarPrevia(this.pedido!) } } as MessageEvent);
      }
    }
    vi.stubGlobal('Worker', WorkerFalso);
    const props = {
      mapa: 'grande',
      estilo: 'marAberto' as const,
      sementeMapa: 123,
      alterar: vi.fn(),
    };
    const tela = render(createElement(PreviaMapa, props));
    await act(() => vi.advanceTimersByTimeAsync(120));
    tela.rerender(createElement(PreviaMapa, { ...props, sementeMapa: 456 }));
    expect(workers[0]!.terminate).toHaveBeenCalledOnce();
    await act(() => vi.advanceTimersByTimeAsync(120));
    act(() => workers[1]!.responder());
    expect(screen.getByRole('img', { name: 'Prévia do arquipélago' })).toBeTruthy();
    const desenho = screen.getByRole('img', { name: 'Prévia do arquipélago' }).outerHTML;
    act(() => workers[0]!.responder());
    expect(screen.getByRole('img', { name: 'Prévia do arquipélago' }).outerHTML).toBe(desenho);
    expect(
      tela.container.querySelector('[data-codigo-mapa]')?.getAttribute('data-codigo-mapa'),
    ).toBe('CO');
    expect(tela.container.querySelector('[aria-busy]')?.getAttribute('aria-busy')).toBe('false');
  });
});
