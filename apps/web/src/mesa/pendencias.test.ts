// @vitest-environment happy-dom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aplicar } from '@vivelas/motor';
import { criarArmazem } from '../armazem';
import type { EstadoConexao, Receber, Transporte } from '../transporte/tipos';
import { Mesa } from './Mesa';
import {
  criarCenario,
  mensagemCenario,
  primeiroComando,
  TransporteCenario,
} from '../../test/cenarios';
import type { BemVindo, NomeCenario } from '../../test/cenarios';

afterEach(cleanup);

function montarFotografia(mensagem: BemVindo) {
  let receber: Receber = () => {};
  let conexao: (estado: EstadoConexao) => void = () => {};
  const transporte: Transporte = {
    conectar() {
      conexao('conectado');
      receber(mensagem);
    },
    enviar: vi.fn(() => 'comando-1'),
    enviarSala: vi.fn(),
    desistir: vi.fn(),
    aoReceber(ouvinte) {
      receber = ouvinte;
      return () => {};
    },
    aoConexao(ouvinte) {
      conexao = ouvinte;
      return () => {};
    },
    fechar: vi.fn(),
  };
  const armazem = criarArmazem(transporte);
  armazem.conectar();
  const tela = render(createElement(Mesa, { armazem, aoSair: vi.fn() }));
  return { armazem, ...tela };
}

type Caso = {
  cenario: NomeCenario | 'ligacaoInicial' | 'rolar';
  tipo: string;
  barra: RegExp;
};
const casos: Caso[] = [
  { cenario: 'fundacao', tipo: 'colocarCasaInicial', barra: /Casa/i },
  { cenario: 'ligacaoInicial', tipo: 'colocarLigacaoInicial', barra: /ligação/i },
  { cenario: 'rolar', tipo: 'rolar', barra: /dados/i },
  { cenario: 'acoes', tipo: 'encerrarTurno', barra: /construindo e negociando/i },
  { cenario: 'descarte', tipo: 'descartar', barra: /descarte/i },
  { cenario: 'cavalaria', tipo: 'moverCavalaria', barra: /cavalaria/i },
  { cenario: 'vitima', tipo: 'roubar', barra: /vítima|quem roubar/i },
  { cenario: 'recurso', tipo: 'escolherRecurso', barra: /recurso/i },
  { cenario: 'safra', tipo: 'ativarTerreno', barra: /Safra Extra/i },
  { cenario: 'troca', tipo: 'responderTroca', barra: /Proposta de Bento/i },
  { cenario: 'negociacaoRecusada', tipo: 'cancelarTroca', barra: /recus|negocia|troca/i },
  { cenario: 'negociacaoAceita', tipo: 'fecharTroca', barra: /aceit|negocia|troca/i },
];

function fotografia(caso: Caso): BemVindo {
  if (caso.cenario === 'ligacaoInicial') {
    const cenario = criarCenario('fundacao');
    const resultado = aplicar(cenario.estado, primeiroComando(cenario, 'colocarCasaInicial'));
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    return mensagemCenario(resultado.estado, cenario.assento, resultado.eventos);
  }
  if (caso.cenario === 'rolar') {
    const cenario = criarCenario('acoes');
    // Bancada na fronteira entre fundação e lançamento; ações vêm novamente do motor.
    cenario.estado.fase = 'rolar';
    return mensagemCenario(cenario.estado, cenario.assento);
  }
  return criarCenario(caso.cenario).mensagem;
}

describe('cada pendência do motor tem ação principal e explicação na barra', () => {
  for (const comPrazo of [false, true]) {
    it.each(casos)(`$cenario identifica $tipo ${comPrazo ? 'com' : 'sem'} prazo`, (caso) => {
      const mensagem = fotografia(caso);
      if (!comPrazo) mensagem.prazos = [];
      expect(mensagem.acoes.some((acao) => acao.tipo === caso.tipo)).toBe(true);
      const { armazem, container } = montarFotografia(mensagem);
      try {
        const principal = screen.getByTestId('acao-principal').textContent;
        expect(principal).not.toBe('Explorar e planejar');
        expect(principal).not.toMatch(/^Vez de /);
        expect(container.querySelector('.vez')?.textContent).toMatch(caso.barra);
        expect(container.querySelector('.vez')?.textContent).not.toContain(
          'decidindo a próxima jogada',
        );
      } finally {
        armazem.fechar();
      }
    });
  }

  it('após descartar localmente espera o rival pendente mesmo mantendo a vez de quem já respondeu', () => {
    const cenario = criarCenario('descarte');
    // O padrão só prepara a fotografia posterior ao descarte do observador.
    const resultado = aplicar(cenario.estado, { tipo: 'padrao', jogador: 0 });
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    const mensagem = mensagemCenario(resultado.estado, cenario.assento, resultado.eventos);
    mensagem.prazos = [];
    expect(mensagem.visao?.fase).toBe('descartar');
    expect(mensagem.visao?.atual).toBe(0);
    const { armazem, container } = montarFotografia(mensagem);
    try {
      expect(armazem.getSnapshot().obrigatoria).toBeNull();
      expect(container.querySelector('.vez')?.textContent).toContain('Bento');
      expect(container.querySelector('.vez')?.textContent).toMatch(/descarte/i);
      expect(screen.getByTestId('acao-principal').textContent).toBe('Vez de Bento');
    } finally {
      armazem.fechar();
    }
  });

  it.each([true, false])(
    'depois de responder %s explica que está esperando o proponente decidir',
    async (aceita) => {
      const transporte = new TransporteCenario('troca');
      const armazem = criarArmazem(transporte);
      armazem.conectar();
      const { container } = render(createElement(Mesa, { armazem, aoSair: vi.fn() }));
      try {
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
        expect(container.querySelector('.vez')?.textContent).toContain('Proposta de Bento');
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: aceita ? 'Aceitar' : 'Recusar' }));
        });
        expect(armazem.getSnapshot().obrigatoria).toBeNull();
        expect(container.querySelector('.vez')?.textContent).toContain('Aguardando Bento decidir');
        expect(screen.getByTestId('acao-principal').textContent).toContain(
          'Aguardando Bento decidir',
        );
        expect(screen.getByTestId('acao-principal').textContent).not.toBe('Explorar e planejar');
      } finally {
        armazem.fechar();
      }
    },
  );
});
