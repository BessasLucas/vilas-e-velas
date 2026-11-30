// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AcaoLegal } from '@vivelas/motor';
import { FormularioAcao, ListaAcoes } from './Acoes';
import { criarCenario } from '../../test/cenarios';
import { motivoIndisponivel, rotuloEscolha } from '../textos/acoes';

afterEach(cleanup);

function formularioTroca(aceita = true) {
  const cenario = criarCenario('troca');
  const responderTroca = vi.fn();
  const enviar = vi.fn();
  const alterar = vi.fn();
  const props = {
    acao: { tipo: 'responderTroca', alvos: { aceita: aceita ? [false, true] : [false] } },
    params: {},
    visao: cenario.mensagem.visao!,
    assento: 0,
    assentos: cenario.mensagem.sala.assentos,
    nomes: { 0: 'Ana', 1: 'Bento' },
    alterar,
    enviar,
    responderTroca,
    mostrarLugares: false,
  };
  const tela = render(createElement(FormularioAcao, props));
  return { ...tela, props, responderTroca, enviar, alterar };
}

describe('folhas com escolhas concretas', () => {
  for (const aceita of [true, false])
    it(`responde ${aceita ? 'aceitar' : 'recusar'} em um toque, sem seleção intermediária`, () => {
      const { container, responderTroca, enviar, alterar } = formularioTroca();
      fireEvent.click(screen.getByRole('button', { name: aceita ? 'Aceitar' : 'Recusar' }));
      expect(responderTroca).toHaveBeenCalledExactlyOnceWith(aceita);
      expect(alterar).not.toHaveBeenCalled();
      expect(enviar).not.toHaveBeenCalled();
      expect(screen.queryByText('Lugar')).toBeNull();
      expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
      expect(screen.getByText('Proposta de Bento')).toBeDefined();
      expect(
        container.querySelector('.oferta-proponente .brasao')?.getAttribute('style'),
      ).toContain('background-color');
      expect(container.querySelectorAll('.recursos-da-oferta .icone-recurso')).toHaveLength(2);
      expect(screen.getByText('2 Madeira')).toBeDefined();
      expect(screen.getByText('1 Pedra')).toBeDefined();
    });

  it('mantém Aceitar visível, desabilitado e ligado ao motivo quando o motor só permite recusa', () => {
    const { responderTroca } = formularioTroca(false);
    const aceitar = screen.getByRole('button', { name: 'Aceitar' });
    expect(aceitar.hasAttribute('disabled')).toBe(true);
    expect(aceitar.getAttribute('aria-describedby')).toBe('motivo-aceitar-troca');
    expect(screen.getByText('Sua mão não cobre os recursos pedidos.')).toBeDefined();
    fireEvent.click(aceitar);
    expect(responderTroca).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    expect(responderTroca).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('bloqueia as duas respostas enquanto a jogada é enviada', () => {
    const { rerender, props } = formularioTroca();
    rerender(createElement(FormularioAcao, { ...props, bloqueado: true }));
    expect(screen.getByRole('button', { name: 'Aceitar' }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByRole('button', { name: 'Recusar' }).hasAttribute('disabled')).toBe(true);
  });

  it('traduz cada parâmetro enumerável para uma instrução de domínio, sem o rótulo genérico Lugar', () => {
    for (const parametro of [
      'vertice',
      'aresta',
      'terreno',
      'origem',
      'destino',
      'peca',
      'recurso',
      'dar',
      'receber',
      'vitima',
      'parceiro',
      'carta',
      'tecnologia',
      'contrato',
    ]) {
      expect(rotuloEscolha(parametro)).not.toBe('Lugar');
      expect(rotuloEscolha(parametro)).not.toBe('Escolha uma opção');
    }
  });
});

describe('ações agrupadas e comércio', () => {
  function montar() {
    const cenario = criarCenario('acoes');
    const aoEscolher = vi.fn();
    const props = {
      acoes: cenario.mensagem.acoes.filter(
        (acao) => !['rolar', 'encerrarTurno'].includes(acao.tipo),
      ),
      visao: cenario.mensagem.visao!,
      assento: 0,
      aoEscolher,
    };
    return { ...render(createElement(ListaAcoes, props)), cenario, props, aoEscolher };
  }

  it('mostra as categorias, banco único e somente ações recebidas podem ser escolhidas', () => {
    const { container, aoEscolher } = montar();
    expect(screen.getAllByRole('heading').map((h) => h.textContent)).toEqual([
      'Construir',
      'Defesa',
      'Comércio',
      'Cartas',
      'Pesquisa',
    ]);
    expect(screen.getAllByRole('button', { name: /Banco e entrepostos/ })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Trocar no banco/ })).toBeNull();
    const construir = screen.getByRole('region', { name: 'Construir' });
    const botoes = within(construir).getAllByRole('button');
    const primeiroDesabilitado = botoes.findIndex((botao) => botao.hasAttribute('disabled'));
    expect(primeiroDesabilitado).toBeGreaterThan(0);
    expect(
      botoes.slice(primeiroDesabilitado).every((botao) => botao.hasAttribute('disabled')),
    ).toBe(true);
    const indisponivel = container.querySelector('button:disabled:not([data-acao])')!;
    fireEvent.click(indisponivel);
    expect(aoEscolher).not.toHaveBeenCalled();
    fireEvent.click(botoes[0]!);
    expect(aoEscolher).toHaveBeenCalledOnce();
    expect(aoEscolher.mock.calls[0]![0]).toHaveProperty('alvos');
  });

  it('esconde Defesa e Contratos sem suas expansões', () => {
    const { rerender, props } = montar();
    const visao = structuredClone(props.visao);
    delete visao.modulos.bando;
    delete visao.modulos.contratos;
    rerender(createElement(ListaAcoes, { ...props, visao }));
    expect(screen.queryByRole('heading', { name: 'Defesa' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Contratos/ })).toBeNull();
  });

  it('o seletor usa taxas e pares do motor e mantém a ação original ao escolher recebimento', () => {
    const { aoEscolher, props } = montar();
    const banco = props.acoes.find(
      (acao) => acao.tipo === 'trocarBanco' && acao.alvos?.dar?.[0] === 'pedra',
    )!;
    fireEvent.click(screen.getByRole('button', { name: /Banco e entrepostos/ }));
    const entrega = screen.getByRole('group', { name: 'Escolha o recurso que entrega' });
    expect(within(entrega).getAllByRole('button')).toHaveLength(
      props.acoes.filter((acao) => acao.tipo === 'trocarBanco').length,
    );
    fireEvent.click(
      within(entrega).getByRole('button', {
        name: new RegExp(`Pedra ${banco.limites!.taxa} por 1`),
      }),
    );
    const recebe = screen.getByRole('group', { name: 'Escolha o recurso que recebe' });
    expect(within(recebe).queryByRole('button', { name: 'Pedra' })).toBeNull();
    fireEvent.click(within(recebe).getByRole('button', { name: 'Barro' }));
    expect(aoEscolher).toHaveBeenCalledExactlyOnceWith(banco, { dar: 'pedra', receber: 'barro' });
    expect(aoEscolher.mock.calls[0]![0]).toBe(banco);
  });

  it('descreve faltas nos custos recebidos e não inventa permissão por pagamento com ouro', () => {
    const acao: AcaoLegal = {
      tipo: 'construirCasa',
      pagavel: false,
      custo: { barro: 2, madeira: 1 },
    };
    expect(motivoIndisponivel(acao, { barro: 1, madeira: 1, ouro: 0 })).toBe('Falta 1 Barro');
    expect(motivoIndisponivel(acao, { barro: 0, madeira: 0, ouro: 1 })).toBe(
      'Recursos insuficientes',
    );
    expect(motivoIndisponivel({ ...acao, pagavel: true }, {})).toBeNull();
    expect(motivoIndisponivel({ tipo: 'construirCasa', motivo: 'limitePecas' }, {})).toBe(
      'Limite de peças',
    );
  });
});
