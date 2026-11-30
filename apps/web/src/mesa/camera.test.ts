import { describe, expect, it } from 'vitest';
import { criarPartida, visao } from '@vivelas/motor';
import { separarVisao } from '@vivelas/protocolo';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import {
  ampliarCamera,
  aproximarAlvos,
  cameraArquipelago,
  cameraRegiaoUtil,
  centroRegiaoUtil,
  larguraHexagono,
  projetarPonto,
  revelarAlvo,
  descontarSobreposicoes,
} from './camera';
import { combinacoesNumero } from './medalhoes';

const area = { x: 0, y: 0, largura: 375, altura: 574 };
function fotografia(formato: string) {
  return separarVisao(
    visao(
      criarPartida(
        {
          regras: { id: 'classico', versao: resolverRegrasAtuais('classico').versao, modulos: [] },
          mapa: { id: formato },
          jogadores: [{ id: 0 }, { id: 1 }],
        },
        { mapa: 17, jogo: 29 },
      ),
      0,
    ),
  );
}

describe('câmera do mapa em 375 × 812', () => {
  it.each(['pequeno', 'medio', 'grande'])(
    '%s abre na maior ilha com hexágonos de 100 pixels',
    (formato) => {
      const { geografia, visao } = fotografia(formato);
      const camera = cameraRegiaoUtil(geografia, visao, 0, area);
      expect(larguraHexagono(geografia) * camera.escala).toBeCloseTo(100);
      const ilhas = [...new Set(geografia.terrenos.filter((t) => !t.ilhota).map((t) => t.ilha))]
        .map((ilha) => geografia.terrenos.filter((t) => t.ilha === ilha))
        .sort((a, b) => b.length - a.length);
      const maior = ilhas[0]!;
      const centro = {
        x: maior.reduce((s, t) => s + t.x, 0) / maior.length,
        y: maior.reduce((s, t) => s + t.y * 0.72, 0) / maior.length,
      };
      expect(projetarPonto(centro, camera).x).toBeCloseTo(area.largura / 2);
      expect(projetarPonto(centro, camera).y).toBeCloseTo(area.altura / 2);
      expect(cameraArquipelago(geografia, area).escala).toBeLessThan(camera.escala);
    },
  );

  it('volta ao território do jogador durante a partida', () => {
    const { geografia, visao } = fotografia('grande');
    const a = Object.values(geografia.vertices)[4]!,
      b = Object.values(geografia.vertices)[5]!;
    visao.fase = 'acoes';
    visao.construcoes = { [a.id]: { dono: 0, nivel: 1 }, [b.id]: { dono: 1, nivel: 1 } };
    expect(centroRegiaoUtil(geografia, visao, 0)).toEqual({ x: a.x, y: a.y * 0.72 });
  });

  it('mantém uma Casa visível com construções próprias em ilhas distantes', () => {
    const { geografia, visao } = fotografia('pequeno');
    visao.fase = 'acoes';
    visao.construcoes = { '-9_1': { dono: 0, nivel: 1 }, '9_1': { dono: 0, nivel: 1 } };
    const camera = cameraRegiaoUtil(geografia, visao, 0, area);
    const casasVisiveis = Object.keys(visao.construcoes).filter((id) => {
      const vertice = geografia.vertices[id]!;
      const ponto = projetarPonto({ x: vertice.x, y: vertice.y * 0.72 }, camera);
      return (
        ponto.x >= 24 &&
        ponto.x <= area.largura - 24 &&
        ponto.y >= 40 &&
        ponto.y <= area.altura - 24
      );
    });
    expect(casasVisiveis.length).toBeGreaterThan(0);
    expect(larguraHexagono(geografia) * camera.escala).toBeCloseTo(100);
  });

  it('a aproximação conserva o ponto sob o dedo', () => {
    const camera = { x: 20, y: 30, escala: 0.3 },
      toque = { x: 180, y: 240 };
    const mundo = {
      x: (toque.x - camera.x) / camera.escala,
      y: (toque.y - camera.y) / camera.escala,
    };
    const aproximada = ampliarCamera(camera, 1.4, toque);
    expect(projetarPonto(mundo, aproximada).x).toBeCloseTo(toque.x);
    expect(projetarPonto(mundo, aproximada).y).toBeCloseTo(toque.y);
  });

  it('uma ambiguidade com pontos separados por 17 pixels aproxima de fato até 44 pixels mais respiro', () => {
    const alvos = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 25, y: 36 },
    ];
    const camera = { x: 130, y: 180, escala: 0.34 };
    const nova = aproximarAlvos(camera, { x: 138.5, y: 180 }, alvos, 1);
    expect(nova.escala).toBeGreaterThan(camera.escala);
    const projetados = alvos.map((a) => projetarPonto(a, nova));
    for (const [i, a] of projetados.entries())
      for (const b of projetados.slice(i + 1))
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(52 - 1e-8);
  });

  it('mostra a peça acima da folha mesmo que a escolha pela lista estivesse fora da tela', () => {
    const livre = { x: 0, y: 0, largura: 375, altura: 360 };
    const camera = { x: 187, y: 270, escala: 1 };
    const ponto = { x: 700, y: 900 };
    const nova = revelarAlvo(camera, ponto, livre),
      tela = projetarPonto(ponto, nova);
    expect(tela.x).toBeGreaterThanOrEqual(44);
    expect(tela.x).toBeLessThanOrEqual(livre.largura - 44);
    expect(tela.y).toBeGreaterThanOrEqual(100);
    expect(tela.y + 34).toBeLessThan(livre.altura);
    expect(nova.escala).toBe(camera.escala);
  });
});

describe('pontos de probabilidade dos medalhões', () => {
  const dados = resolverRegrasAtuais('classico').definicoes.base.dados;
  it.each([
    [2, 1],
    [3, 2],
    [4, 3],
    [5, 4],
    [6, 5],
    [8, 5],
    [9, 4],
    [10, 3],
    [11, 2],
    [12, 1],
    [null, 0],
  ] as const)('%s mostra %s combinações dos dados publicados', (numero, quantidade) => {
    expect(combinacoesNumero(numero, dados)).toBe(quantidade);
  });
  it('deriva as combinações da configuração, sem fixar uma tabela de probabilidades na tela', () => {
    expect(combinacoesNumero(4, { quantidade: 1, faces: 4 })).toBe(1);
    expect(combinacoesNumero(5, { quantidade: 1, faces: 4 })).toBe(0);
    expect(combinacoesNumero(3, { quantidade: 3, faces: 2 })).toBe(1);
  });
});

describe('área livre do mapa', () => {
  it('desconta os controles e a narração medidos sem reservar título ausente no celular', () => {
    expect(
      descontarSobreposicoes(
        { x: 0, y: 0, largura: 375, altura: 640 },
        {
          controles: { x: 319, y: 16, largura: 44, altura: 148 },
          narracao: { x: 16, y: 580, largura: 270, altura: 44 },
        },
      ),
    ).toEqual({ x: 0, y: 0, largura: 307, altura: 568 });
  });
  it('não desconta novamente a narração já coberta pela folha', () => {
    expect(
      descontarSobreposicoes(
        { x: 0, y: 0, largura: 375, altura: 320 },
        {
          narracao: { x: 16, y: 580, largura: 270, altura: 44 },
        },
      ),
    ).toEqual({ x: 0, y: 0, largura: 375, altura: 320 });
  });
  it('centraliza o território na área restante do computador, entre título e narração', () => {
    const { geografia, visao } = fotografia('pequeno');
    const livre = descontarSobreposicoes(
      { x: 0, y: 0, largura: 897, altura: 744 },
      {
        titulo: { x: 26, y: 24, largura: 280, altura: 50 },
        controles: { x: 829, y: 24, largura: 44, altura: 148 },
        narracao: { x: 24, y: 678, largura: 350, altura: 44 },
      },
    );
    const centro = projetarPonto(
      centroRegiaoUtil(geografia, visao, 0),
      cameraRegiaoUtil(geografia, visao, 0, livre),
    );
    expect(centro.x).toBeCloseTo(408.5);
    expect(centro.y).toBeCloseTo(376);
  });
});
