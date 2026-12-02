// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarArmazem } from '../armazem';
import { TransporteCenario } from '../../test/cenarios';
import {
  EstatisticaDados,
  GraficoPontos,
  OrdemSorteada,
  PlacarDados,
  ResumoJogadores,
  UltimosDados,
  seriePontos,
} from './Resumos';
import { Placar } from './Paineis';
import { DesenhoPorto } from './Icones';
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

describe('últimos dados no topo da mesa', () => {
  it('mostra os dados do turno em curso', () => {
    const estado = estadoMesa();
    estado.eventos = [];
    estado.visao!.modulos.producao = { dados: [3, 4], ultimaProducao: null };
    const { container } = render(createElement(UltimosDados, { estado }));
    const selo = container.querySelector('.ultimos-dados')!;
    expect(selo.textContent).toBe('⚂⚃7');
    expect(selo.getAttribute('data-soma')).toBe('7');
    expect(selo.hasAttribute('data-anterior')).toBe(false);
  });
  it('continua mostrando a última rolagem depois que o turno acaba', () => {
    const estado = estadoMesa();
    estado.visao!.modulos.producao = { dados: null, ultimaProducao: null };
    estado.eventos = [
      {
        n: 1,
        tipo: 'dadosRolados',
        turno: 4,
        autor: 1,
        dados: { jogador: 1, dados: [6, 6], soma: 12 },
      },
      { n: 2, tipo: 'turnoEncerrado', turno: 4, autor: 1, dados: { jogador: 1, proximo: 2 } },
    ];
    const { container } = render(createElement(UltimosDados, { estado }));
    expect(container.querySelector('.ultimos-dados')!.textContent).toBe('⚅⚅12');
    expect(container.querySelector('.ultimos-dados[data-anterior]')).not.toBeNull();
    expect(container.querySelector('.ultimos-dados')!.getAttribute('aria-label')).toMatch(
      /rolou 6 e 6, soma 12$/,
    );
  });
  it('não mostra nada antes da primeira rolagem', () => {
    const estado = estadoMesa();
    estado.eventos = [];
    estado.visao!.modulos.producao = { dados: null, ultimaProducao: null };
    const { container } = render(createElement(UltimosDados, { estado }));
    expect(container.querySelector('.ultimos-dados')).toBeNull();
  });
});

describe('ordem sorteada à vista na fundação', () => {
  it('mostra a posição, os dados e o desempate até a fundação acabar', () => {
    const estado = estadoMesa();
    const visao = estado.visao!;
    const nomes = Object.fromEntries((estado.sala?.assentos ?? []).map((a) => [a.assento, a.nome]));
    visao.fase = 'preparacao';
    visao.modulos.preparacao = {
      etapa: 'casa',
      indice: 0,
      ultimaCasa: null,
      ordem: [1, 2, 0, 0, 2, 1],
      sorteio: {
        primeiro: 1,
        rodadas: [
          [
            { jogador: 0, dados: [3, 6] },
            { jogador: 1, dados: [5, 4] },
            { jogador: 2, dados: [3, 1] },
          ],
          [
            { jogador: 0, dados: [2, 1] },
            { jogador: 1, dados: [4, 6] },
          ],
        ],
      },
    };
    const { container, rerender } = render(createElement(OrdemSorteada, { estado }));
    const itens = [...container.querySelectorAll('.ordem-sorteada li')];
    expect(itens.map((li) => li.getAttribute('data-jogador'))).toEqual(['1', '2', '0']);
    expect(itens[0]!.getAttribute('aria-label')).toBe(
      `1º a jogar: ${estado.assento === 1 ? 'Você' : nomes[1]}`,
    );
    expect(container.querySelector('.ordem-vencedor')!.textContent).toBe(
      `${nomes[1]} tirou mais (10) e começa. Depois, a vez segue a ordem da mesa.`,
    );
    expect(itens[2]!.classList.contains('eu')).toBe(estado.assento === 0);
    const linhas = [...container.querySelectorAll('.ordem-sorteada p')].map((p) => p.textContent);
    const eu = (id: number) => (id === estado.assento ? 'Você' : nomes[id]);
    expect(linhas[1]).toBe(`Dados: ${eu(0)} 9, ${eu(1)} 9, ${eu(2)} 4.`);
    expect(linhas[2]).toBe(
      `${eu(0)} e ${eu(1)} empataram no topo e rolaram de novo: ${eu(0)} 3, ${eu(1)} 10.`,
    );
    visao.fase = 'rolar';
    rerender(createElement(OrdemSorteada, { estado: { ...estado, visao: { ...visao } } }));
    expect(container.querySelector('.ordem-sorteada')).toBeNull();
  });

  it('não aparece em partidas de edições sem sorteio', () => {
    const estado = estadoMesa();
    estado.visao!.fase = 'preparacao';
    estado.visao!.modulos.preparacao = {
      etapa: 'casa',
      indice: 0,
      ultimaCasa: null,
      ordem: [0, 1, 1, 0],
      sorteio: null,
    };
    const { container } = render(createElement(OrdemSorteada, { estado }));
    expect(container.querySelector('.ordem-sorteada')).toBeNull();
  });
});

describe('placar dos dados de cada rodada', () => {
  it('mostra a rolagem atual grande e as anteriores em fila, mais recente primeiro', () => {
    const estado = estadoMesa();
    const visao = estado.visao!;
    visao.turno = 6;
    visao.modulos.producao = { dados: [3, 4], ultimaProducao: null };
    const rolagem = (n: number, turno: number, jogador: number, dados: number[]) => ({
      n,
      tipo: 'dadosRolados' as const,
      turno,
      autor: jogador,
      dados: { jogador, dados, soma: dados[0]! + dados[1]! },
    });
    estado.eventos = [
      rolagem(10, 3, 0, [1, 1]),
      rolagem(20, 4, 1, [6, 6]),
      rolagem(30, 5, 2, [2, 5]),
      rolagem(40, 6, 0, [3, 4]),
    ];
    const { container } = render(createElement(PlacarDados, { estado }));
    expect(container.querySelector('.placar-dados-faces')!.textContent).toBe('⚂⚃');
    expect(container.querySelector('.placar-atual b')!.textContent).toBe('7');
    const historico = [...container.querySelectorAll('.placar-historico li')];
    expect(historico.map((li) => li.textContent)).toEqual(['7', '12', '2']);
    expect(historico[0]!.getAttribute('aria-label')).toMatch(/^Turno 5: .* tirou 7$/);
  });

  it('não aparece antes da primeira rolagem', () => {
    const estado = estadoMesa();
    estado.eventos = [];
    estado.visao!.modulos.producao = { dados: null, ultimaProducao: null };
    const { container } = render(createElement(PlacarDados, { estado }));
    expect(container.querySelector('.placar-dados')).toBeNull();
  });
});

describe('porto com a miniatura do recurso', () => {
  it('cada recurso tem a sua boia, com o ícone dele e a taxa', () => {
    for (const recurso of ['pedra', 'barro', 'feno', 'madeira', 'ovelha']) {
      const { container, unmount } = render(
        createElement('svg', null, createElement(DesenhoPorto, { recurso, taxa: 2 })),
      );
      expect(container.querySelector('.desenho-porto')!.getAttribute('data-recurso')).toBe(recurso);
      expect(container.querySelector('.desenho-porto [data-recurso]')).not.toBeNull();
      expect(container.querySelector('.porto-taxa-texto')!.textContent).toBe('2:1');
      unmount();
    }
  });
});
