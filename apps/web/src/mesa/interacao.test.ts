// @vitest-environment happy-dom
import { createElement } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Comando } from '@vivelas/motor';
import { criarArmazem } from '../armazem';
import { Mesa } from './Mesa';
import { TransporteCenario } from '../../test/cenarios';
import type { NomeCenario } from '../../test/cenarios';
import { numero, objeto } from './dados';
import { nomeRecurso } from '../textos';

afterEach(cleanup);

/** Mantém a confirmação pendente como acontece na travessia do Worker ou WebSocket. */
class TransporteComRespostaAdiada extends TransporteCenario {
  comandos: Comando[] = [];
  override enviar(comando: Comando): string {
    this.comandos.push(comando);
    return `cenario-${this.comandos.length}`;
  }
  responder() {
    super.enviar(this.comandos.at(-1)!);
  }
}

function montar(nome: NomeCenario = 'acoes') {
  const transporte = new TransporteComRespostaAdiada(nome);
  const armazem = criarArmazem(transporte);
  armazem.conectar();
  const tela = render(createElement(Mesa, { armazem, aoSair: vi.fn() }));
  return { transporte, armazem, ...tela };
}

function primeiroAlvo(container: HTMLElement) {
  const alvo = container.querySelector('[data-alvo]');
  expect(alvo, 'O mapa deve oferecer um alvo da escolha atual').not.toBeNull();
  fireEvent.keyDown(alvo!, { key: 'Enter' });
}

describe('interações da mesa com o DOM e resposta assíncrona', () => {
  it('confirma Casa, troca vértices por arestas e envia a ligação com a peça', async () => {
    const { armazem, transporte, container } = montar('fundacao');
    expect(armazem.getSnapshot().escolha?.tipo).toBe('colocarCasaInicial');
    primeiroAlvo(container);
    const vertice = armazem.getSnapshot().escolha?.parametros?.vertice;
    fireEvent.click(screen.getByTestId('acao-principal'));
    expect(transporte.comandos).toHaveLength(1);
    expect(screen.getByTestId('acao-principal').hasAttribute('disabled')).toBe(true);
    await act(async () => transporte.responder());
    expect(armazem.getSnapshot().erro).toBeNull();
    expect(armazem.getSnapshot().visao?.construcoes[String(vertice)]?.dono).toBe(0);
    expect(container.querySelector(`[data-construcao="${String(vertice)}"]`)).not.toBeNull();
    expect(container.querySelector('.vez')?.textContent).toContain('abrindo a ligação da Casa');
    expect(armazem.getSnapshot().escolha?.tipo).toBe('colocarLigacaoInicial');
    expect(container.querySelector('[data-alvo^="vertice:"]')).toBeNull();
    primeiroAlvo(container);
    fireEvent.click(screen.getByTestId('acao-principal'));
    expect(transporte.comandos.at(-1)).toMatchObject({
      tipo: 'colocarLigacaoInicial',
      jogador: 0,
      peca: expect.stringMatching(/^(rota|barco)$/),
      aresta: expect.any(String),
    });
    const aresta = String(transporte.comandos.at(-1)!.aresta);
    await act(async () => transporte.responder());
    expect(armazem.getSnapshot().erro).toBeNull();
    expect(armazem.getSnapshot().visao?.ligacoes[aresta]?.dono).toBe(0);
    expect(container.querySelector(`[data-ligacao="${aresta}"]`)).not.toBeNull();
    armazem.fechar();
  });

  const obrigatorias = [
    ['descarte', 'descartar'],
    ['cavalaria', 'moverCavalaria'],
    ['vitima', 'roubar'],
    ['recurso', 'escolherRecurso'],
    ['safra', 'ativarTerreno'],
    ['troca', 'responderTroca'],
  ] as const;
  for (const [cenario, tipo] of obrigatorias) {
    it(`${cenario} substitui construção selecionada e confirma a decisão certa`, async () => {
      const { armazem, transporte, container } = montar();
      fireEvent.click(screen.getByRole('button', { name: 'Abrir ações' }));
      fireEvent.click(
        container.querySelector('.acao[data-acao="construirLigacao"]:not(:disabled)')!,
      );
      primeiroAlvo(container);
      expect(armazem.getSnapshot().escolha?.tipo).toBe('construirLigacao');
      act(() => transporte.trocarCenario(cenario));
      expect(armazem.getSnapshot().escolha?.tipo).toBe(tipo);
      expect(screen.getByRole('button', { name: 'Abrir ações' }).hasAttribute('disabled')).toBe(
        true,
      );
      const acao = armazem.getSnapshot().escolha!.acao!;
      if (tipo === 'descartar') {
        let faltam = numero(acao.limites?.quantidade);
        for (const [recurso, maximo] of Object.entries(objeto(acao.limites?.maximos))) {
          const quantidade = Math.min(faltam, numero(maximo));
          for (let i = 0; i < quantidade; i++)
            fireEvent.click(
              screen.getByRole('button', {
                name: `Aumentar ${nomeRecurso(recurso)} Escolha o que devolver`,
              }),
            );
          faltam -= quantidade;
        }
      } else if (tipo === 'moverCavalaria' || tipo === 'ativarTerreno') {
        primeiroAlvo(container);
      } else if (tipo === 'responderTroca') {
        fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
      } else {
        for (const parametro of Object.keys(acao.alvos ?? {})) {
          const opcao = container.querySelector(`[data-parametro="${parametro}"]`);
          if (opcao) fireEvent.click(opcao);
        }
      }
      if (tipo !== 'responderTroca') {
        expect(screen.getByTestId('acao-principal').hasAttribute('disabled')).toBe(false);
        fireEvent.click(screen.getByTestId('acao-principal'));
      }
      expect(transporte.comandos.at(-1)?.tipo).toBe(tipo);
      await act(async () => transporte.responder());
      expect(armazem.getSnapshot().erro).toBeNull();
      expect(container.querySelector('.erro-mesa')).toBeNull();
      armazem.fechar();
    });
  }

  for (const aceita of [true, false]) {
    it(`mostra a troca recebida e permite ${aceita ? 'aceitar' : 'recusar'}`, async () => {
      const { armazem, transporte, container } = montar('troca');
      expect(container.querySelector('.oferta-troca')?.textContent).toContain('Bento');
      fireEvent.click(
        screen.getByRole('button', {
          name: aceita ? 'Aceitar' : 'Recusar',
        }),
      );
      expect(screen.queryByRole('button', { name: /^Confirmar/ })).toBeNull();
      expect(transporte.comandos).toHaveLength(1);
      expect(transporte.comandos.at(-1)).toMatchObject({ tipo: 'responderTroca', aceita });
      await act(async () => transporte.responder());
      expect(armazem.getSnapshot().erro).toBeNull();
      armazem.fechar();
    });
  }

  it('só habilita o descarte com a quantidade exata e respeita o máximo da mão', () => {
    const { armazem } = montar('descarte');
    const principal = screen.getByTestId('acao-principal');
    expect(principal.hasAttribute('disabled')).toBe(true);
    expect(principal.textContent).toMatch(/^Escolha \d+ de \d+ para descartar$/);
    const maximo = numero(objeto(armazem.getSnapshot().obrigatoria?.limites?.maximos).pedra);
    const mais = screen.getByRole('button', {
      name: 'Aumentar Pedra Escolha o que devolver',
    });
    for (let i = 0; i < maximo; i++) fireEvent.click(mais);
    expect(mais.hasAttribute('disabled')).toBe(true);
    expect(objeto(armazem.getSnapshot().escolha?.parametros?.recursos).pedra).toBe(maximo);
    armazem.fechar();
  });

  it('explica a escolha no mapa e permite ampliar e recolher a folha', () => {
    const { armazem } = montar('cavalaria');
    expect(screen.getByTestId('acao-principal').textContent).toBe(
      'Toque num terreno para a cavalaria',
    );
    armazem.fechar();
    cleanup();
    const acoes = montar();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir ações' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ampliar painel de ações' }));
    expect(acoes.container.querySelector('.folha-mesa')?.classList.contains('ampliada')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Recolher painel de ações' }));
    expect(acoes.container.querySelector('.folha-mesa')?.classList.contains('ampliada')).toBe(
      false,
    );
    const puxador = screen.getByRole('button', { name: 'Ampliar painel de ações' });
    fireEvent.pointerDown(puxador, { clientY: 400, pointerId: 1 });
    fireEvent.pointerUp(puxador, { clientY: 300, pointerId: 1 });
    expect(acoes.container.querySelector('.folha-mesa')?.classList.contains('ampliada')).toBe(true);
    // Sem clique de compatibilidade após arraste, Enter ainda deve recolher.
    fireEvent.click(puxador, { detail: 0 });
    expect(acoes.container.querySelector('.folha-mesa')?.classList.contains('ampliada')).toBe(
      false,
    );
    acoes.armazem.fechar();
  });

  it('mostra nome, brasão e decisão do rival e um estado de espera na barra', async () => {
    const { armazem, transporte, container } = montar('troca');
    fireEvent.click(screen.getByRole('button', { name: 'Recusar' }));
    await act(async () => transporte.responder());
    expect(container.querySelector('.vez')?.textContent).toContain('Bento');
    expect(container.querySelector('.vez')?.textContent).toContain('Aguardando Bento decidir');
    expect(container.querySelector('.barra-mesa .brasao')?.getAttribute('style')).toContain(
      armazem.getSnapshot().sala!.assentos[1]!.cor,
    );
    expect(screen.getByTestId('acao-principal').textContent).toBe('Aguardando Bento decidir');
    expect(screen.getByTestId('acao-principal').tagName).toBe('DIV');
    armazem.fechar();
  });
});
