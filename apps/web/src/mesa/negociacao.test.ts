// @vitest-environment happy-dom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { criarArmazem } from '../armazem';
import { Mesa } from './Mesa';
import { TransporteCenario } from '../../test/cenarios';
import type { NomeCenario } from '../../test/cenarios';

afterEach(cleanup);

function montar(nome: NomeCenario) {
  const transporte = new TransporteCenario(nome);
  const enviar = vi.spyOn(transporte, 'enviar');
  const armazem = criarArmazem(transporte);
  armazem.conectar();
  const tela = render(createElement(Mesa, { armazem, aoSair: vi.fn() }));
  return { ...tela, transporte, enviar, armazem };
}

describe('negociação do proponente pelos controles da mesa', () => {
  it('todos recusaram: abre a oferta com as respostas e permite encerrar sem esperar o prazo', async () => {
    const { container, enviar, armazem } = montar('negociacaoRecusada');
    try {
      expect(screen.getByTestId('acao-principal').textContent).toBe('Encerrar negociação');
      expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
      const negociacao = container.querySelector('.negociacao-troca')!;
      expect(negociacao).not.toBeNull();
      expect(within(negociacao as HTMLElement).getByText('2 Madeira')).toBeDefined();
      expect(within(negociacao as HTMLElement).getByText('1 Pedra')).toBeDefined();
      expect(negociacao.textContent).toMatch(/todos recusaram/i);
      const respostas = [...negociacao.querySelectorAll('.resposta-rival')];
      expect(respostas).toHaveLength(2);
      for (const [indice, nome] of ['Bento', 'Clara'].entries()) {
        expect(respostas[indice]?.textContent).toContain(nome);
        expect(respostas[indice]?.textContent).toMatch(/recusou/i);
        expect(respostas[indice]?.querySelector('.brasao')).not.toBeNull();
      }
      expect(container.querySelector('.vez')?.textContent).toMatch(/todos recusaram/i);
      await act(async () => fireEvent.click(screen.getByTestId('acao-principal')));
      expect(enviar).toHaveBeenCalledExactlyOnceWith({ tipo: 'cancelarTroca', jogador: 0 });
      expect(armazem.getSnapshot().erro).toBeNull();
      expect(container.querySelector('.mesa')?.getAttribute('data-fase')).toBe('acoes');
      expect(screen.getByTestId('acao-principal').textContent).toBe('Encerrar turno');
    } finally {
      armazem.fechar();
    }
  });

  it('um aceitou e outro recusou: a ação principal fecha com o aceitante publicado', async () => {
    const { container, enviar, armazem } = montar('negociacaoAceita');
    try {
      expect(screen.getByTestId('acao-principal').textContent).toBe('Fechar troca com Bento');
      const respostas = [...container.querySelectorAll('.resposta-rival')];
      expect(respostas[0]?.textContent).toContain('Bento');
      expect(respostas[0]?.textContent).toMatch(/aceitou/i);
      expect(respostas[1]?.textContent).toContain('Clara');
      expect(respostas[1]?.textContent).toMatch(/recusou/i);
      const folha = container.querySelector('.folha-mesa') as HTMLElement;
      expect(within(folha).getByRole('button', { name: 'Fechar troca com Bento' })).toBeDefined();
      expect(within(folha).queryByRole('button', { name: 'Fechar troca com Clara' })).toBeNull();
      await act(async () => fireEvent.click(screen.getByTestId('acao-principal')));
      expect(enviar).toHaveBeenCalledExactlyOnceWith({
        tipo: 'fecharTroca',
        jogador: 0,
        parceiro: 1,
      });
      expect(armazem.getSnapshot().erro).toBeNull();
      expect(container.querySelector('.mesa')?.getAttribute('data-fase')).toBe('acoes');
    } finally {
      armazem.fechar();
    }
  });

  it('dois aceitaram: cada parceiro tem seu próprio botão de fechar', async () => {
    const { container, transporte, enviar, armazem } = montar('negociacaoAceita');
    try {
      // O rival revisa a resposta pela autoridade; a tela recebe apenas a fotografia pública.
      await act(async () =>
        transporte.enviar({ tipo: 'responderTroca', jogador: 2, aceita: true }),
      );
      enviar.mockClear();
      const folha = container.querySelector('.folha-mesa') as HTMLElement;
      expect(within(folha).getByRole('button', { name: 'Fechar troca com Bento' })).toBeDefined();
      const fecharClara = within(folha).getByRole('button', { name: 'Fechar troca com Clara' });
      expect(screen.getByTestId('acao-principal').textContent).not.toBe('Explorar e planejar');
      await act(async () => fireEvent.click(fecharClara));
      expect(enviar).toHaveBeenCalledExactlyOnceWith({
        tipo: 'fecharTroca',
        jogador: 0,
        parceiro: 2,
      });
      expect(armazem.getSnapshot().erro).toBeNull();
      expect(container.querySelector('.mesa')?.getAttribute('data-fase')).toBe('acoes');
    } finally {
      armazem.fechar();
    }
  });

  it('uma resposta atualiza a barra sem reabrir a folha recolhida nem perder a negociação', async () => {
    const { container, transporte, enviar, armazem } = montar('negociacaoRecusada');
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Fechar painel' }));
      await act(async () =>
        transporte.enviar({ tipo: 'responderTroca', jogador: 1, aceita: true }),
      );
      expect(enviar).toHaveBeenCalledExactlyOnceWith({
        tipo: 'responderTroca',
        jogador: 1,
        aceita: true,
      });
      enviar.mockClear();
      expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(false);
      expect(screen.getByTestId('acao-principal').textContent).toBe('Retomar negociação');
      expect(container.querySelector('.vez')?.textContent).toContain('Fechar troca com Bento');
      expect(container.querySelector('.vez')?.textContent).not.toMatch(/todos recusaram/i);
      fireEvent.click(screen.getByTestId('acao-principal'));
      expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
      expect(screen.getByTestId('acao-principal').textContent).toBe('Fechar troca com Bento');
      expect(container.querySelector('.resposta-rival')?.textContent).toMatch(/Bento.*aceitou/i);
      expect(enviar).not.toHaveBeenCalled();
    } finally {
      armazem.fechar();
    }
  });

  it('uma resposta aceita na visão não autoriza fechar se a ação não foi recebida', () => {
    const transporte = new TransporteCenario('negociacaoAceita');
    const enviar = vi.spyOn(transporte, 'enviar');
    const armazem = criarArmazem(transporte);
    armazem.conectar();
    const recebida = armazem.getSnapshot();
    // O contrato de apresentação não pode reconstruir permissões a partir das respostas.
    const fotografia = {
      ...recebida,
      acoes: recebida.acoes.filter((acao) => acao.tipo !== 'fecharTroca'),
    };
    vi.spyOn(armazem, 'getSnapshot').mockReturnValue(fotografia);
    try {
      const { container } = render(createElement(Mesa, { armazem, aoSair: vi.fn() }));
      expect(container.querySelector('.resposta-rival')?.textContent).toMatch(/Bento.*aceitou/i);
      expect(screen.queryByRole('button', { name: /^Fechar troca com/ })).toBeNull();
      expect(screen.getByTestId('acao-principal').textContent).toBe('Encerrar negociação');
      expect(enviar).not.toHaveBeenCalled();
    } finally {
      armazem.fechar();
    }
  });

  for (const gesto of ['fechar', 'arrastar'] as const) {
    it(`${gesto} a folha conserva a pendência e permite voltar pela ação principal e pela barra`, () => {
      const { container, enviar, armazem } = montar('negociacaoRecusada');
      try {
        const recolher = () => {
          if (gesto === 'fechar')
            fireEvent.click(screen.getByRole('button', { name: 'Fechar painel' }));
          else {
            const puxador = container.querySelector('.puxador')!;
            fireEvent.pointerDown(puxador, { clientY: 300, pointerId: 1 });
            fireEvent.pointerUp(puxador, { clientY: 400, pointerId: 1 });
          }
        };
        recolher();
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(false);
        expect(screen.getByTestId('acao-principal').textContent).toBe('Retomar negociação');
        expect(container.querySelector('.vez')?.textContent).toMatch(/todos recusaram/i);
        expect(armazem.getSnapshot().obrigatoria?.tipo).toBe('cancelarTroca');
        fireEvent.click(screen.getByTestId('acao-principal'));
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
        recolher();
        const barra = container.querySelector('.barra-mesa') as HTMLElement;
        fireEvent.click(within(barra).getByRole('button', { name: 'Retomar negociação' }));
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
        expect(enviar).not.toHaveBeenCalled();
      } finally {
        armazem.fechar();
      }
    });
  }

  it('abre a negociação antes das respostas e substitui uma construção selecionada', async () => {
    const { container, transporte, enviar, armazem } = montar('acoes');
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Abrir ações' }));
      fireEvent.click(
        container.querySelector('.acao[data-acao="construirLigacao"]:not(:disabled)')!,
      );
      expect(armazem.getSnapshot().escolha?.tipo).toBe('construirLigacao');
      await act(async () =>
        transporte.enviar({
          tipo: 'proporTroca',
          jogador: 0,
          oferta: { madeira: 2 },
          pedido: { pedra: 1 },
        }),
      );
      enviar.mockClear();
      expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
      expect(container.querySelectorAll('[data-alvo]')).toHaveLength(0);
      const respostas = [...container.querySelectorAll('.resposta-rival')];
      expect(respostas).toHaveLength(2);
      expect(respostas.every((resposta) => /aguardando/i.test(resposta.textContent ?? ''))).toBe(
        true,
      );
      expect(screen.getByTestId('acao-principal').textContent).toBe('Encerrar negociação');
      await act(async () => fireEvent.click(screen.getByTestId('acao-principal')));
      expect(enviar).toHaveBeenCalledExactlyOnceWith({ tipo: 'cancelarTroca', jogador: 0 });
      expect(armazem.getSnapshot().visao?.fase).toBe('acoes');
    } finally {
      armazem.fechar();
    }
  });
});

describe('resposta à troca e espera pelo proponente', () => {
  it('fechar e retomar pelos dois acessos preserva as opções de resposta sem enviar decisão', () => {
    const { container, enviar, armazem } = montar('troca');
    try {
      for (const acesso of ['principal', 'barra']) {
        fireEvent.click(screen.getByRole('button', { name: 'Fechar painel' }));
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(false);
        expect(screen.getByTestId('acao-principal').textContent).toBe('Retomar negociação');
        expect(container.querySelector('.vez')?.textContent).toContain('Proposta de Bento');
        expect(armazem.getSnapshot().obrigatoria?.tipo).toBe('responderTroca');
        const controle =
          acesso === 'principal'
            ? screen.getByTestId('acao-principal')
            : within(container.querySelector('.barra-mesa') as HTMLElement).getByRole('button', {
                name: 'Retomar negociação',
              });
        fireEvent.click(controle);
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
        expect(screen.getByRole('button', { name: 'Aceitar' }).hasAttribute('disabled')).toBe(
          false,
        );
        expect(screen.getByRole('button', { name: 'Recusar' }).hasAttribute('disabled')).toBe(
          false,
        );
        expect(enviar).not.toHaveBeenCalled();
      }
    } finally {
      armazem.fechar();
    }
  });

  for (const aceita of [true, false]) {
    it(`${aceita ? 'aceita' : 'recusa'} pela folha automática e explica de quem é a decisão seguinte`, async () => {
      const { container, enviar, armazem } = montar('troca');
      try {
        expect(container.querySelector('.folha-mesa')?.classList.contains('aberta')).toBe(true);
        expect(container.querySelector('.vez')?.textContent).toContain('Proposta de Bento');
        await act(async () =>
          fireEvent.click(screen.getByRole('button', { name: aceita ? 'Aceitar' : 'Recusar' })),
        );
        expect(enviar).toHaveBeenCalledExactlyOnceWith({
          tipo: 'responderTroca',
          jogador: 0,
          aceita,
        });
        expect(armazem.getSnapshot().erro).toBeNull();
        expect(armazem.getSnapshot().obrigatoria).toBeNull();
        expect(screen.getByTestId('acao-principal').textContent).toBe('Aguardando Bento decidir');
        expect(container.querySelector('.vez')?.textContent).toMatch(/Bento.*decidir/);
      } finally {
        armazem.fechar();
      }
    });
  }
});
