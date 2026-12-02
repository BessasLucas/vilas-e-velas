// @vitest-environment happy-dom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { criarCenario } from '../../test/cenarios';
import { Mapa } from './Mapa';
import { escolherAlvo } from './dados';
import { lugaresDisponiveis } from './escolhas';
import { centroRegiaoUtil, projetarPonto } from './camera';

const observadores = new Set<ObservadorTeste>();
class ObservadorTeste {
  alvos = new Set<Element>();
  constructor(private aoRedimensionar: ResizeObserverCallback) {}
  observe(alvo: Element) {
    this.alvos.add(alvo);
    observadores.add(this);
    this.redimensionar(375, 540);
  }
  disconnect() {
    observadores.delete(this);
  }
  redimensionar(width: number, height: number) {
    this.aoRedimensionar(
      [...this.alvos].map(
        (target) => ({ target, contentRect: { width, height } }) as ResizeObserverEntry,
      ),
      this as unknown as ResizeObserver,
    );
  }
}
beforeEach(() => vi.stubGlobal('ResizeObserver', ObservadorTeste));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  observadores.clear();
});

function propriedades() {
  const { mensagem } = criarCenario('fundacao');
  return {
    geografia: mensagem.geografia!,
    visao: mensagem.visao!,
    sala: mensagem.sala,
    assento: 0,
    acao: mensagem.acoes[0]!,
    acoes: mensagem.acoes,
    selecionado: {},
    eventos: [],
    aoSelecionar: vi.fn(),
    aoInformar: vi.fn(),
    aoCancelar: vi.fn(),
  };
}
function camera(container: HTMLElement) {
  const mapa = container.querySelector<HTMLElement>('.mapa')!;
  return {
    x: Number(mapa.dataset.cameraX),
    y: Number(mapa.dataset.cameraY),
    escala: Number(mapa.dataset.cameraEscala),
  };
}
function tocar(container: HTMLElement, x: number, y: number) {
  const svg = container.querySelector('.mapa-svg')!;
  Object.defineProperty(svg, 'setPointerCapture', { configurable: true, value: vi.fn() });
  fireEvent.pointerDown(svg, { clientX: x, clientY: y, pointerId: 1 });
  fireEvent.pointerUp(svg, { clientX: x, clientY: y, pointerId: 1 });
}

describe('gestos e fotografia do mapa no DOM', () => {
  it('centraliza a fundação na área livre desde a primeira medição e acompanha a folha', () => {
    const props = propriedades();
    const areaLivre = { x: 16, y: 20, largura: 290, altura: 380 };
    const tela = render(createElement(Mapa, { ...props, areaLivre }));
    const centro = centroRegiaoUtil(props.geografia, props.visao, props.assento);
    expect(projetarPonto(centro, camera(tela.container)).x).toBeCloseTo(161);
    expect(projetarPonto(centro, camera(tela.container)).y).toBeCloseTo(210);
    tela.rerender(createElement(Mapa, { ...props, areaLivre: { ...areaLivre, altura: 280 } }));
    expect(projetarPonto(centro, camera(tela.container)).x).toBeCloseTo(161);
    expect(projetarPonto(centro, camera(tela.container)).y).toBeCloseTo(160);
  });

  it('desenha a estrada ao longo da aresta, barco no mar e brasões apenas nas construções', () => {
    const props = propriedades();
    const arestas = Object.values(props.geografia.arestas);
    const rota = arestas.find((a) => !a.agua)!;
    const barco = arestas.find((a) => a.agua)!;
    props.visao.ligacoes = {
      [rota.id]: { dono: 0, peca: 'rota' },
      [barco.id]: { dono: 1, peca: 'barco' },
    };
    const tela = render(createElement(Mapa, props));
    const estrada = tela.container.querySelector(`[data-ligacao="${rota.id}"]`)!;
    const embarcacao = tela.container.querySelector(`[data-ligacao="${barco.id}"]`)!;
    expect(estrada.querySelector('.arte-rota')?.getAttribute('href')).toContain('rota-0');
    expect(estrada.querySelector('.arte-rota')?.getAttribute('preserveAspectRatio')).toBe('none');
    expect(estrada.querySelector('.filete-jogador')).not.toBeNull();
    expect(embarcacao.querySelector('.arte-barco')?.getAttribute('href')).toContain('barco-1');
    expect(estrada.querySelector('.brasao-ligacao')).toBeNull();
    expect(estrada.querySelector('circle')).toBeNull();
    expect(embarcacao.querySelector('circle')).toBeNull();
    const alturaRota = () => Number(estrada.querySelector('.arte-rota')?.getAttribute('height'));
    const alturaBarco = () =>
      Number(embarcacao.querySelector('.arte-barco')?.getAttribute('height'));
    // As duas peças escalam no mesmo mundo; a rota fica estreita em todos os níveis.
    expect(alturaRota() / alturaBarco()).toBeLessThan(0.2);
    for (const nome of ['Aproximar mapa', 'Afastar mapa']) {
      fireEvent.click(screen.getByRole('button', { name: nome }));
      expect(alturaRota() / alturaBarco()).toBeLessThan(0.2);
    }
    fireEvent.keyDown(tela.container.querySelector('.mapa-svg')!, { key: '0' });
    expect(alturaRota() / alturaBarco()).toBeLessThan(0.2);
  });

  it('o número consultado no Guia enquadra as construções próprias e devolve foco ao mapa', () => {
    const props = propriedades();
    const terreno = props.geografia.terrenos.find((t) => t.numero !== null)!;
    props.visao.construcoes = { [terreno.vertices[0]!]: { dono: 0, nivel: 1 } };
    const tela = render(
      createElement(Mapa, { ...props, focoNumero: { numero: terreno.numero!, pedido: 1 } }),
    );
    const ponto = projetarPonto({ x: terreno.x, y: terreno.y * 0.72 }, camera(tela.container));
    expect(ponto.x).toBeGreaterThan(0);
    expect(ponto.x).toBeLessThan(375);
    expect(ponto.y).toBeGreaterThan(0);
    expect(ponto.y).toBeLessThan(540);
    expect(tela.container.querySelector('.numero-consultado')).not.toBeNull();
    expect(document.activeElement).toBe(tela.container.querySelector('.mapa-svg'));
  });

  it('destaca toda a aresta legal e mantém uma faixa de toque de 44 pixels', () => {
    const props = propriedades();
    const aresta = Object.values(props.geografia.arestas).find((a) => !a.agua)!;
    const acao = { tipo: 'construirLigacao', alvos: { aresta: [aresta.id], peca: ['rota'] } };
    const tela = render(createElement(Mapa, { ...props, acao, acoes: [acao] }));
    const destaque = tela.container.querySelector('[data-aresta-alvo]')!;
    expect(destaque).not.toBeNull();
    const toque = tela.container.querySelector('[data-alvo]')!;
    expect(toque.tagName.toLowerCase()).toBe('rect');
    expect(Number(toque.getAttribute('width'))).toBeGreaterThanOrEqual(44);
    expect(Number(toque.getAttribute('height'))).toBeGreaterThanOrEqual(44);
    fireEvent.keyDown(toque, { key: 'Enter' });
    expect(props.aoSelecionar).toHaveBeenCalledWith(expect.objectContaining({ valor: aresta.id }));
  });

  it('Ver tudo recolhe os alvos, encolhe medalhões e tocar na região só aproxima', () => {
    const props = propriedades(),
      tela = render(createElement(Mapa, props));
    const antes = camera(tela.container);
    const medalhaoAntes = tela.container.querySelector('.medalhao')!.getAttribute('transform');
    expect(tela.container.querySelectorAll('[data-alvo]').length).toBeGreaterThan(0);
    fireEvent.keyDown(tela.container.querySelector('.mapa-svg')!, { key: '0' });
    expect(camera(tela.container).escala).toBeLessThan(antes.escala);
    expect(tela.container.querySelectorAll('[data-alvo]')).toHaveLength(0);
    expect(tela.container.querySelector('.medalhao')!.getAttribute('transform')).not.toBe(
      medalhaoAntes,
    );
    tocar(tela.container, 187, 270);
    expect(camera(tela.container).escala).toBeGreaterThanOrEqual(antes.escala);
    expect(tela.container.querySelectorAll('[data-alvo]').length).toBeGreaterThan(0);
    expect(props.aoSelecionar).not.toHaveBeenCalled();
  });

  it('o zoom não é desfeito por fotografia equivalente nem por ResizeObserver', () => {
    const props = propriedades(),
      tela = render(createElement(Mapa, props));
    fireEvent.click(screen.getByRole('button', { name: 'Aproximar mapa' }));
    const antes = camera(tela.container);
    tela.rerender(createElement(Mapa, { ...props, geografia: structuredClone(props.geografia) }));
    expect(camera(tela.container)).toEqual(antes);
    act(() => {
      for (const observador of observadores) observador.redimensionar(375, 620);
    });
    expect(camera(tela.container).escala).toBe(antes.escala);
  });

  it('um toque ambíguo amplia a câmera e o aviso desaparece sozinho', () => {
    vi.useFakeTimers();
    try {
      const props = propriedades(),
        tela = render(createElement(Mapa, props));
      fireEvent.click(screen.getByRole('button', { name: 'Afastar mapa' }));
      const antes = camera(tela.container);
      const alvos = lugaresDisponiveis(props.geografia, props.acoes, props.acao).map((a) => ({
        ...a,
        ...projetarPonto(a, antes),
      }));
      let toque: { x: number; y: number } | undefined;
      for (const [i, a] of alvos.entries()) {
        for (const b of alvos.slice(i + 1)) {
          const p = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          if (escolherAlvo(alvos, p.x, p.y)?.tipo === 'aproximar') {
            toque = p;
            break;
          }
        }
        if (toque) break;
      }
      expect(toque).toBeDefined();
      tocar(tela.container, toque!.x, toque!.y);
      expect(camera(tela.container).escala).toBeGreaterThan(antes.escala);
      expect(tela.container.querySelector('.mapa-aviso')).not.toBeNull();
      expect(props.aoSelecionar).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(2500));
      expect(tela.container.querySelector('.mapa-aviso')).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('mantém a prévia acima da folha após aumentar a altura do palco', () => {
    const props = propriedades();
    const vertice = String(props.acao.alvos!.vertice!.at(-1));
    const livre = { x: 0, y: 0, largura: 375, altura: 340 };
    const tela = render(
      createElement(Mapa, { ...props, selecionado: { vertice }, areaLivre: livre }),
    );
    act(() => {
      for (const observador of observadores) observador.redimensionar(375, 650);
    });
    const v = props.geografia.vertices[vertice]!,
      p = projetarPonto({ x: v.x, y: v.y * 0.72 }, camera(tela.container));
    expect(p.y + 34).toBeLessThan(livre.altura);
    expect(
      tela.container.querySelector('[data-previa="casa"] image')?.getAttribute('href'),
    ).toContain('casa-0');
    expect(tela.container.querySelector('[data-previa="casa"] .anel-selecao')).not.toBeNull();
  });

  it('desenha um único mar, números com recurso/probabilidade e desertos sem número', () => {
    const tela = render(createElement(Mapa, propriedades()));
    expect(tela.container.querySelectorAll('.mar-continuo')).toHaveLength(1);
    expect(tela.container.querySelector('[fill="url(#textura-mar)"]')).toBeNull();
    const seis = tela.container.querySelector('.medalhao[data-numero="6"]')!;
    expect(seis.classList.contains('frequente')).toBe(true);
    expect(seis.querySelectorAll('.probabilidade circle')).toHaveLength(5);
    expect(seis.querySelector('[data-recurso] path')).not.toBeNull();
    for (const deserto of tela.container.querySelectorAll('.medalhao.deserto')) {
      expect(deserto.querySelector('text')).toBeNull();
      expect(deserto.querySelector('.simbolo-deserto')).not.toBeNull();
    }
  });

  it('destaca a grade navegável somente enquanto escolhe Barco', () => {
    const props = propriedades();
    const tela = render(createElement(Mapa, props));
    expect(tela.container.querySelector('.grade-navegavel.escolhendo-barco')).toBeNull();
    const acao = { tipo: 'construirLigacao', alvos: { peca: ['rota', 'barco'] } };
    tela.rerender(createElement(Mapa, { ...props, acao, selecionado: { peca: 'barco' } }));
    expect(tela.container.querySelector('.grade-navegavel.escolhendo-barco')).not.toBeNull();
    tela.rerender(createElement(Mapa, { ...props, acao, selecionado: { peca: 'rota' } }));
    expect(tela.container.querySelector('.grade-navegavel.escolhendo-barco')).toBeNull();
  });

  it.each(['evoluir', 'fortificar'])('%s antecipa a mesma peça da construção recebida', (tipo) => {
    const props = propriedades();
    const vertice = String(props.acao.alvos!.vertice![0]);
    const acao = { tipo, alvos: { vertice: [vertice] } };
    const tela = render(createElement(Mapa, { ...props, acao, selecionado: { vertice } }));
    const previa = tela.container.querySelector('.previa-mapa');
    expect(previa?.querySelector('image')?.getAttribute('href')).toContain('cabecote-0');
    expect(previa?.querySelector('.marca-jogador')?.textContent ?? '').toBe(
      tipo === 'fortificar' ? '♜' : '',
    );
  });
});
