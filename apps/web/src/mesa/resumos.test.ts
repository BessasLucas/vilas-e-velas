// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarArmazem } from '../armazem';
import { TransporteCenario } from '../../test/cenarios';
import { EstatisticaDados, GraficoPontos, ResumoJogadores, seriePontos } from './Resumos';
import { Placar } from './Paineis';
import { motivoIndisponivel } from '../textos/acoes';

afterEach(cleanup);
function estadoMesa() {
  const armazem = criarArmazem(new TransporteCenario('acoes'));
  armazem.conectar();
  const estado = structuredClone(armazem.getSnapshot());
  armazem.fechar();
  return estado;
}

describe('estatística pública dos dados', () => {
  it('mostra as onze somas, contagens e total sem depender dos eventos recuperados', () => {
    const estado = estadoMesa();
    estado.eventos = [];
    estado.visao!.modulos.estatisticas = { rolagens: [1, 0, 2, 0, 0, 5, 0, 0, 0, 0, 1] };
    const { container } = render(createElement(EstatisticaDados, { estado }));
    expect(screen.getByText('9 rolagens')).toBeDefined();
    expect(screen.getAllByRole('listitem')).toHaveLength(11);
    expect(screen.getByLabelText('Soma 2: 1 vez')).toBeDefined();
    expect(screen.getByLabelText('Soma 12: 1 vez')).toBeDefined();
    expect(screen.getByLabelText('Soma 7: 5 vezes')).toBeDefined();
    const barras = container.querySelectorAll<HTMLElement>('.trilho-dados > span');
    expect(barras[5]!.style.height).toBe('100%');
    expect(barras[1]!.style.height).toBe('0%');
  });
  it('explica a contagem vazia antes do primeiro lançamento', () => {
    const estado = estadoMesa();
    estado.visao!.modulos.estatisticas = { rolagens: Array.from({ length: 11 }, () => 0) };
    const { container } = render(createElement(EstatisticaDados, { estado }));
    expect(screen.getByText('0 rolagens')).toBeDefined();
    expect(screen.getByText('Os dados ainda não foram rolados.')).toBeDefined();
    expect(container.innerHTML).not.toContain('NaN');
  });
});

describe('resumo final e pontos revelados', () => {
  it('preserva a história pública e acrescenta todos os pontos finais na ordem recebida', () => {
    const estado = estadoMesa();
    const visao = estado.visao!;
    visao.modulos.estatisticas = {
      historicoPontos: [
        [1, 2, 3],
        [4, 2, 4],
      ],
    };
    visao.jogadores.forEach((j, i) => {
      j.pontos = 5 + i;
      j.pontosTotais = 99;
      j.pontosFinais = 8 + i;
    });
    expect(seriePontos(estado)).toEqual([
      [1, 2, 3],
      [4, 2, 4],
      [5, 6, 7],
    ]);
    visao.fase = 'fim';
    expect(seriePontos(estado)).toEqual([
      [1, 2, 3],
      [4, 2, 4],
      [8, 9, 10],
    ]);
    const { container } = render(createElement(GraficoPontos, { estado }));
    expect(screen.getByRole('img', { name: /Evolução dos pontos/ })).toBeDefined();
    expect(container.querySelectorAll('.legenda-pontos .brasao')).toHaveLength(3);
    expect(
      new Set(
        [...container.querySelectorAll('[data-serie-jogador] polyline')].map((l) =>
          l.getAttribute('stroke-dasharray'),
        ),
      ).size,
    ).toBe(3);
    const ultima = screen.getByRole('rowheader', { name: 'Final' }).closest('tr')!;
    expect(
      within(ultima)
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual(['8', '9', '10']);
    expect(container.innerHTML).not.toContain('99');
    render(createElement(Placar, { estado }));
    expect(screen.getAllByText('+3 pontos revelados')).toHaveLength(3);
  });
  it('desenha o ponto final mesmo sem amostras anteriores', () => {
    const estado = estadoMesa();
    estado.visao!.fase = 'fim';
    estado.visao!.modulos.estatisticas = { historicoPontos: [] };
    const { container } = render(createElement(GraficoPontos, { estado }));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined/);
    expect(container.querySelectorAll('[data-serie-jogador] circle')).toHaveLength(3);
  });
});

describe('faixa compacta dos jogadores', () => {
  it('mantém pontos visíveis, contagens e presença; um único alvo abre o placar', () => {
    const estado = estadoMesa();
    estado.visao!.atual = 1;
    estado.visao!.jogadores[0]!.pontos = 3;
    estado.visao!.jogadores[0]!.pontosTotais = 8;
    estado.visao!.jogadores[0]!.totalRecursos = 12;
    estado.visao!.jogadores[0]!.totalCartas = 2;
    estado.sala!.assentos[1]!.bot = false;
    estado.presenca = [
      { assento: 1, conectado: false, bot: true },
      { assento: 2, conectado: false, bot: true },
    ];
    const aoAbrir = vi.fn();
    const { container } = render(
      createElement(ResumoJogadores, { estado, aoAbrir, bloqueado: false }),
    );
    const botao = screen.getByRole('button', { name: /Resumo dos jogadores/ });
    expect(botao.getAttribute('aria-label')).toContain(
      'Ana: 3 pontos visíveis, 12 recursos e 2 cartas',
    );
    expect(botao.getAttribute('aria-label')).toContain('Na vez. Desconectado');
    expect(container.querySelectorAll('button')).toHaveLength(1);
    expect(container.querySelectorAll('.resumo-jogador.ausente')).toHaveLength(1);
    expect(container.querySelector('.resumo-jogador.da-vez')?.getAttribute('data-jogador')).toBe(
      '1',
    );
    fireEvent.click(botao);
    expect(aoAbrir).toHaveBeenCalledOnce();
  });
});

describe('motivos de ações recebidas', () => {
  it('descreve faltas em português e traduz motivos sem recalcular permissão', () => {
    expect(
      motivoIndisponivel(
        { tipo: 'construirCasa', pagavel: false, custo: { barro: 1, madeira: 2 } },
        { madeira: 1 },
      ),
    ).toBe('Faltam 1 Barro e 1 Madeira');
    expect(motivoIndisponivel({ tipo: 'construirCasa', motivo: 'semLugarLivre' }, {})).toBe(
      'Sem lugar livre para Casa',
    );
    expect(motivoIndisponivel({ tipo: 'construirCasa', motivo: 'dadosNaoRolados' }, {})).toBe(
      'Só depois de rolar os dados',
    );
  });
});
