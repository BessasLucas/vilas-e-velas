// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resolverRegras } from '@vivelas/conteudo';
import { criarArmazem } from '../armazem';
import { TransporteCenario } from '../../test/cenarios';
import { MaoDetalhada } from './Paineis';
import { cartasDaMao } from './Cartas';
import { textoCarta, textoTecnologia } from '../textos/cartas';

afterEach(cleanup);
function estadoMesa() {
  const armazem = criarArmazem(new TransporteCenario('acoes'));
  armazem.conectar();
  const estado = structuredClone(armazem.getSnapshot());
  armazem.fechar();
  return estado;
}

describe('cartas mostram o poder', () => {
  it('cada carta e tecnologia tem símbolo, nome e poder, com os números da edição', () => {
    const base = resolverRegras({ id: 'classico', versao: 2 }).definicoes.base;
    for (const tipo of Object.keys(base.cartas)) {
      const carta = textoCarta(tipo, base);
      expect(carta.nome).not.toBe('Carta');
      expect(carta.poder.length).toBeGreaterThan(20);
    }
    for (const tecnologia of Object.keys(base.tecnologias))
      expect(textoTecnologia(tecnologia, base).poder).toMatch(/Vale 1 ponto/);
    expect(textoCarta('pepita', base).poder).toBe(
      'Receba 4 Ouro. Cada 2 Ouro cobrem 1 recurso que faltar numa compra (2 recursos).',
    );
    expect(textoTecnologia('mercado', base).poder).toMatch(
      /^Troque com o banco a 3 por 1, em vez de 4 por 1\./,
    );
    expect(textoTecnologia('engenharia', base).poder).toMatch(
      /^Rota custa 1 Barro e Barco custa 1 Madeira\./,
    );
  });

  it('a mão mostra o poder de cada carta e diz quando ela pode ser jogada', () => {
    const estado = estadoMesa();
    const visao = estado.visao!;
    const eu = visao.jogadores.find((j) => j.id === estado.assento)!;
    eu.cartas = [
      { tipo: 'pepita', turno: visao.turno - 1 },
      { tipo: 'ventoForte', turno: visao.turno },
      { tipo: 'reliquia', turno: 0 },
    ];
    eu.tecnologias = ['abrigos'];
    estado.acoes = [
      ...estado.acoes.filter((a) => a.tipo !== 'jogarCarta'),
      { tipo: 'jogarCarta', alvos: { carta: [0] } },
    ];
    const cartas = cartasDaMao(estado);
    expect(cartas.map((c) => [c.texto.nome, c.situacao, c.pronta])).toEqual([
      ['Pepita', 'Pode jogar agora', true],
      ['Vento Forte', 'Comprada neste turno: jogue a partir do próximo', false],
      ['Relíquia', 'Conta sozinha no fim da partida', false],
    ]);
    const { container } = render(createElement(MaoDetalhada, { estado }));
    expect(screen.getByText('Cartas na mão')).toBeDefined();
    expect(screen.getByText(/Leve a cavalaria real para qualquer terreno/)).toBeDefined();
    expect(screen.getByText(/ninguém rouba de você/)).toBeDefined();
    expect(container.querySelectorAll('.carta-visual')).toHaveLength(4);
    expect(container.querySelectorAll('.carta-visual.pronta')).toHaveLength(1);
  });
});
