// @vitest-environment happy-dom
import { createElement } from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import type { Estado } from '@vivelas/motor';
import { criarBot } from '@vivelas/bots';
import { criarArmazem } from '../armazem';
import { TransporteCenario } from '../../test/cenarios';
import { ListaAcoes } from './Acoes';
import { Placar } from './Paineis';
import { metaVitoria, origemDosPontos, pontosEmDisputa } from './pontos';
import { fichaAcao } from '../textos/fichas';
import { numero } from './dados';
import { nomeRecurso } from '../textos';

afterEach(cleanup);

function aleatorio(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Joga uma partida com bots e devolve fotografias do estado ao longo dela. */
function jogar(semente: number, modulos: string[]): Estado[] {
  const regras = resolverRegrasAtuais('classico');
  let estado = criarPartida(
    {
      regras: { id: 'classico', versao: regras.versao, modulos },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }],
    },
    { mapa: semente, jogo: semente * 7 + 3 },
  );
  const bot = criarBot();
  const sorteio = aleatorio(semente);
  const fotos: Estado[] = [];
  for (let passo = 0; passo < 4000 && estado.fase !== 'fim'; passo++) {
    const pendencia = pendencias(estado)[0];
    if (!pendencia) break;
    const comando = bot.decidir(
      visao(estado, pendencia.jogador),
      acoesLegais(estado, pendencia.jogador),
      sorteio,
    );
    const resultado = aplicar(estado, comando);
    if (!resultado.ok) throw new Error(resultado.erro.codigo);
    estado = resultado.estado;
    if (passo % 40 === 0) fotos.push(estado);
  }
  fotos.push(estado);
  return fotos;
}

const soma = (parcelas: { chave: string; total: number }[], semReliquias = false) =>
  parcelas
    .filter((p) => !semReliquias || p.chave !== 'reliquias')
    .reduce((total, p) => total + p.total, 0);

describe('de onde vêm os pontos', () => {
  for (const [semente, modulos] of [
    [5, []],
    [11, ['bando', 'contratos']],
    [23, ['bando']],
  ] as [number, string[]][]) {
    it(`as parcelas somam os pontos do motor do começo ao fim (semente ${semente}, ${modulos.join('+') || 'base'})`, () => {
      const fotos = jogar(semente, modulos);
      expect(fotos.at(-1)!.fase).toBe('fim');
      for (const estado of fotos) {
        for (const observador of [0, 1, 2]) {
          const v = visao(estado, observador);
          for (const jogador of v.jogadores) {
            const id = numero(jogador.id);
            const origem = origemDosPontos(v, id);
            // O que todos veem fecha com os pontos públicos.
            expect(soma(origem.parcelas, true)).toBe(numero(jogador.pontos));
            expect(origem.visiveis).toBe(numero(jogador.pontos));
            const total = jogador.pontosFinais ?? jogador.pontosTotais;
            if (typeof total === 'number') {
              // Quem pode ver as Relíquias (o dono, ou todos no fim) vê o total exato.
              expect(soma(origem.parcelas)).toBe(total);
              expect(origem.ocultas).toBeNull();
            } else {
              expect(id).not.toBe(observador);
              expect(origem.parcelas.some((p) => p.chave === 'reliquias')).toBe(false);
              expect(origem.ocultas).toBe(numero(jogador.totalCartas));
            }
            for (const p of origem.parcelas) expect(p.total).toBe(p.quantidade * p.porUnidade);
          }
          const disputas = pontosEmDisputa(v);
          expect(disputas.map((d) => d.chave)).toContain('maiorRede');
          expect(disputas.some((d) => d.chave === 'defensor')).toBe(modulos.includes('bando'));
        }
      }
    }, 60_000);
  }

  it('a meta vem das regras da partida', () => {
    const v = visao(jogar(5, [])[0]!, 0);
    expect(metaVitoria(v)).toBe(resolverRegrasAtuais('classico').definicoes.base.pontos.vitoria);
  });
});

function estadoMesa() {
  const armazem = criarArmazem(new TransporteCenario('acoes'));
  armazem.conectar();
  const estado = structuredClone(armazem.getSnapshot());
  armazem.fechar();
  return estado;
}

describe('placar sempre visível', () => {
  it('mostra a meta, a parcela de cada jogador e o que está em disputa', () => {
    const estado = estadoMesa();
    const meta = metaVitoria(estado.visao!);
    const { container } = render(createElement(Placar, { estado }));
    expect(screen.getByText(`Partida de ${meta} pontos`)).toBeDefined();
    const jogadores = container.querySelectorAll('.jogador-placar');
    expect(jogadores).toHaveLength(estado.visao!.jogadores.length);
    for (const j of estado.visao!.jogadores) {
      const linha = container.querySelector(`.jogador-placar[data-jogador="${j.id}"]`)!;
      const pontos = numero(j.pontosTotais ?? j.pontos);
      expect(
        within(linha as HTMLElement).getByLabelText(`${pontos} de ${meta} pontos`),
      ).toBeDefined();
    }
    expect(screen.getByRole('heading', { name: 'Pontos em disputa' })).toBeDefined();
    expect(container.querySelector('[data-disputa="maiorRede"]')).not.toBeNull();
  });
});

describe('fichas do painel de escolhas', () => {
  it('rendem os pontos das regras e explicam a regra na caixa de leitura', () => {
    const { definicoes } = resolverRegrasAtuais('classico');
    const { pontos, redeMinima } = definicoes.base;
    expect(fichaAcao('casa', definicoes).recompensa).toBe(`+${pontos.casa} pt`);
    expect(fichaAcao('cabecote', definicoes).recompensa).toBe(
      `+${pontos.cabecote - pontos.casa} pt`,
    );
    expect(fichaAcao('pesquisar', definicoes).recompensa).toBe(`+${pontos.tecnologia} pt`);
    expect(fichaAcao('rota', definicoes).dica).toContain(`${redeMinima} ligações`);
    expect(fichaAcao('rota', null).dica).not.toMatch(/\d/);
    expect(fichaAcao('inexistente', definicoes)).toEqual({ simbolo: '✦' });
  });

  it('marcam o que está pronto, o que falta pagar e ligam a caixa de leitura ao botão', () => {
    const estado = estadoMesa();
    const { container } = render(
      createElement(ListaAcoes, {
        acoes: estado.acoes,
        aoEscolher: () => undefined,
        visao: estado.visao!,
        assento: estado.assento,
      }),
    );
    const prontas = container.querySelectorAll('.ficha-acao.pronta');
    const bloqueadas = container.querySelectorAll('.ficha-acao.bloqueada');
    expect(prontas.length).toBeGreaterThan(0);
    expect(bloqueadas.length).toBeGreaterThan(0);
    for (const ficha of prontas) expect(ficha.querySelector('button')!.disabled).toBe(false);
    for (const ficha of bloqueadas) expect(ficha.querySelector('button')!.disabled).toBe(true);
    for (const botao of container.querySelectorAll<HTMLButtonElement>('.acao[aria-describedby]')) {
      const dica = document.getElementById(botao.getAttribute('aria-describedby')!);
      expect(dica?.getAttribute('role')).toBe('tooltip');
    }
    const mao = estado.visao!.jogadores.find((j) => j.id === estado.assento)!.recursos as Record<
      string,
      number
    >;
    for (const chip of container.querySelectorAll('.acao .custo > span[class]')) {
      const [nome, quantidade] = chip.getAttribute('aria-label')!.split(': ');
      const recurso = Object.keys(mao).find((r) => nomeRecurso(r) === nome)!;
      expect(chip.className).toBe(numero(mao[recurso]) >= Number(quantidade) ? 'coberto' : 'falta');
    }
    const construir = container.querySelector('[data-grupo="construir"] .grupo-contagem')!;
    expect(construir.textContent).toMatch(/disponíve/);
  });
});
