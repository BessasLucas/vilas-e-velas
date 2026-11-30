import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { criarArmazem } from '../armazem';
import { Mesa } from './Mesa';
import { FormularioAcao, formularioValido } from './Acoes';
import { criarCenario, nomesCenarios, TransporteCenario } from '../../test/cenarios';

describe('projeção de todas as fases na mesa', () => {
  for (const nome of nomesCenarios.filter((n) => n !== 'espera'))
    it(`renderiza ${nome} sem consultar regras`, () => {
      const transporte = new TransporteCenario(nome),
        armazem = criarArmazem(transporte);
      armazem.conectar();
      const html = renderToStaticMarkup(createElement(Mesa, { armazem, aoSair: () => {} }));
      expect(html).toContain('class="mesa"');
      expect(html).not.toContain('data:image');
      expect(html).not.toContain('undefined');
      if (nome === 'fim') expect(html).toContain('aria-modal="true"');
      armazem.fechar();
    });
  it('a recusa única de troca continua visível e confirmável', () => {
    const c = criarCenario('troca'),
      acao = { tipo: 'responderTroca', alvos: { aceita: [false] } };
    const html = renderToStaticMarkup(
      createElement(FormularioAcao, {
        acao,
        params: { aceita: false },
        visao: c.mensagem.visao!,
        assento: 0,
        nomes: { 0: 'Ana', 1: 'Bento' },
        alterar: () => {},
        enviar: () => {},
        mostrarLugares: false,
      }),
    );
    expect(html).toContain('Recusar troca');
    expect(formularioValido(acao, { aceita: false })).toBe(true);
  });
  it('o formulário interpreta limites enviados de descarte e oferta', () => {
    expect(
      formularioValido(
        { tipo: 'descartar', limites: { quantidade: 3, maximos: { pedra: 2, barro: 2 } } },
        { recursos: { pedra: 2, barro: 1 } },
      ),
    ).toBe(true);
    expect(
      formularioValido(
        { tipo: 'descartar', limites: { quantidade: 3, maximos: { pedra: 2, barro: 2 } } },
        { recursos: { pedra: 3 } },
      ),
    ).toBe(false);
    const troca = {
      tipo: 'proporTroca',
      limites: {
        minimoPorMao: 1,
        ofertaMaxima: { pedra: 2 },
        pedidoMaximo: 5,
        semSobreposicao: true,
      },
    };
    expect(formularioValido(troca, { oferta: { pedra: 1 }, pedido: { barro: 1 } })).toBe(true);
    expect(formularioValido(troca, { oferta: { pedra: 1 }, pedido: { pedra: 1 } })).toBe(false);
  });
});
