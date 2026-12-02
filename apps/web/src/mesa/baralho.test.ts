// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Json } from '@vivelas/motor';
import { criarArmazem } from '../armazem';
import { TransporteCenario } from '../../test/cenarios';
import { ColecaoCartas, MaoIlustrada } from './Baralho';

afterEach(cleanup);

function criarEstado(cartas: Json[] = []) {
  const armazem = criarArmazem(new TransporteCenario('acoes'));
  armazem.conectar();
  const estado = structuredClone(armazem.getSnapshot());
  armazem.fechar();
  const eu = estado.visao!.jogadores.find((jogador) => jogador.id === estado.assento)!;
  eu.cartas = cartas;
  return { estado, eu };
}

describe('baralho ilustrado', () => {
  it('apresenta seis recursos com a contagem visível e abre a consulta sem enviar ação', () => {
    const { estado, eu } = criarEstado();
    eu.recursos = { ouro: 13 };
    const aoConsultar = vi.fn();
    render(createElement(MaoIlustrada, { estado, aoConsultar }));
    expect(screen.getAllByRole('button')).toHaveLength(6);
    const ouro = screen.getByRole('button', { name: /Ouro.*13/ });
    expect(ouro.querySelector('img')?.getAttribute('src')).toBe('/arte/cartas/ouro.webp');
    fireEvent.click(ouro);
    expect(aoConsultar).toHaveBeenCalledWith('ouro');
  });

  it('permite consultar carta ausente em cores e Relíquia sem ativação', () => {
    const { estado } = criarEstado([{ tipo: 'reliquia', turno: 0 }]);
    const aoEscolher = vi.fn();
    render(
      createElement(ColecaoCartas, {
        estado,
        tipo: 'develops',
        recurso: null,
        aoFechar: vi.fn(),
        aoEscolher,
      }),
    );
    expect(
      screen
        .getByRole('button', { name: /Pepita, 0 na mão/ })
        .classList.contains('baralho-ausente'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /Pepita, 0 na mão/ }));
    expect(screen.getByRole('heading', { name: 'Pepita' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /jogar/i })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /voltar aos develops/i }));
    fireEvent.click(screen.getByRole('button', { name: /Relíquia, 1 na mão/ }));
    expect(screen.getByRole('heading', { name: 'Relíquia' })).toBeDefined();
    expect(screen.queryByRole('button', { name: /jogar/i })).toBeNull();
    expect(aoEscolher).not.toHaveBeenCalled();
  });

  it('confirma o índice jogável do snapshot atual e mantém Detalhes abertos', () => {
    const { estado, eu } = criarEstado();
    const turno = estado.visao!.turno;
    eu.cartas = [
      { tipo: 'pepita', turno },
      { tipo: 'pepita', turno: turno - 1 },
    ];
    estado.acoes = [{ tipo: 'jogarCarta', alvos: { carta: [1] } }];
    const aoEscolher = vi.fn();
    const aoFechar = vi.fn();
    const montar = (atual: typeof estado) =>
      createElement(ColecaoCartas, {
        estado: atual,
        tipo: 'develops',
        recurso: null,
        aoFechar,
        aoEscolher,
      });
    const tela = render(montar(estado));
    fireEvent.click(screen.getByRole('button', { name: /Pepita, 2 na mão/ }));
    const detalhes = screen.getByText('Detalhes');
    detalhes.closest('details')!.open = true;
    detalhes.focus();
    const novo = structuredClone(estado);
    novo.visao!.jogadores.find((jogador) => jogador.id === estado.assento)!.cartas = [
      { tipo: 'safraExtra', turno: turno - 1 },
      ...(eu.cartas as Json[]),
    ];
    novo.acoes = [{ tipo: 'jogarCarta', alvos: { carta: [0, 2] } }];
    tela.rerender(montar(novo));
    expect(document.activeElement).toBe(detalhes);
    expect(detalhes.closest('details')!.open).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /jogar pepita/i }));
    expect(aoEscolher).toHaveBeenCalledExactlyOnceWith(novo.acoes[0], { carta: 2 });
    expect(aoFechar).toHaveBeenCalledOnce();
  });

  it('usa custo e disponibilidade do motor e mantém tecnologia adquirida apenas para consulta', () => {
    const { estado, eu } = criarEstado();
    const engenharia = {
      tipo: 'pesquisar',
      alvos: { tecnologia: ['engenharia'] },
      custo: { pedra: 2, barro: 3 },
      pagavel: false,
    };
    estado.acoes = [engenharia];
    const aoFechar = vi.fn();
    const aoEscolher = vi.fn();
    const montar = (atual: typeof estado) =>
      createElement(ColecaoCartas, {
        estado: atual,
        tipo: 'pesquisas',
        recurso: null,
        aoFechar,
        aoEscolher,
      });
    const tela = render(montar(estado));
    fireEvent.click(screen.getByRole('button', { name: /Engenharia/ }));
    expect(screen.getByText(/2 Pedra, 3 Barro/, { selector: 'p' })).toBeDefined();
    expect(
      (screen.getByRole('button', { name: /pesquisar engenharia/i }) as HTMLButtonElement).disabled,
    ).toBe(true);
    const pago = { ...engenharia, pagavel: true };
    tela.rerender(montar({ ...estado, acoes: [pago] }));
    fireEvent.click(screen.getByRole('button', { name: /pesquisar engenharia/i }));
    expect(aoEscolher).toHaveBeenCalledExactlyOnceWith(pago, { tecnologia: 'engenharia' });
    eu.tecnologias = ['engenharia'];
    tela.unmount();
    render(montar({ ...estado, acoes: [] }));
    fireEvent.click(screen.getByRole('button', { name: /Engenharia/ }));
    expect(screen.queryByRole('button', { name: /pesquisar engenharia/i })).toBeNull();
  });

  it('preserva a consulta sem confirmar enquanto a conexão está interrompida', () => {
    const { estado, eu } = criarEstado();
    eu.cartas = [{ tipo: 'pepita', turno: estado.visao!.turno - 1 }];
    estado.acoes = [{ tipo: 'jogarCarta', alvos: { carta: [0] } }];
    estado.conexao = 'desconectado';
    const aoFechar = vi.fn();
    const aoEscolher = vi.fn();
    render(
      createElement(ColecaoCartas, {
        estado,
        tipo: 'develops',
        recurso: null,
        aoFechar,
        aoEscolher,
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /Pepita, 1 na mão/ }));
    const ativar = screen.getByRole('button', { name: /jogar pepita/i }) as HTMLButtonElement;
    expect(ativar.disabled).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Pepita' })).toBeDefined();
    expect(aoEscolher).not.toHaveBeenCalled();
    expect(aoFechar).not.toHaveBeenCalled();
  });

  it('fecha e limpa a consulta ao trocar de assento', () => {
    const { estado } = criarEstado([{ tipo: 'pepita', turno: 0 }]);
    const aoFechar = vi.fn();
    const montar = (atual: typeof estado) =>
      createElement(ColecaoCartas, {
        estado: atual,
        tipo: 'develops',
        recurso: null,
        aoFechar,
        aoEscolher: vi.fn(),
      });
    const tela = render(montar(estado));
    fireEvent.click(screen.getByRole('button', { name: /Pepita, 1 na mão/ }));
    tela.rerender(montar({ ...estado, assento: estado.assento === 1 ? 0 : 1 }));
    expect(aoFechar).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Pepita' })).toBeNull();
  });
});
