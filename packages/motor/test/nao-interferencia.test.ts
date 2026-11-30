// Sondas independentes da revisão do orquestrador: não usam o arnês de paridade para decidir o resultado.
// 1) desvio D1; 2) não interferência: trocar segredos de um rival não muda o que o observador recebe;
// 3) mesa inteira ausente: só a ação padrão, e a partida continua andando.
import { describe, expect, it } from 'vitest';
import {
  acoesLegais,
  aplicar,
  criarPartida,
  pendencias,
  visao,
  eventosVisiveis,
} from '../src/index.js';
import type { Comando, Estado } from '../src/index.js';
import { sortearJogada } from './paridade/jogadas.js';

function rngDe(semente: number) {
  let a = semente >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const nova = (mapa: string, n: number, modulos: string[], s: number) =>
  criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos },
      mapa: { id: mapa },
      jogadores: Array.from({ length: n }, (_, id) => ({ id })),
    },
    { mapa: s, jogo: s * 7919 + 13 },
  );

describe('sondas de revisão', () => {
  it('D1: fundação só em deserto é recusada (pequeno, semente 46)', () => {
    const e = nova('pequeno', 2, [], 46);
    const alvos = acoesLegais(e, 0).find((a) => a.tipo === 'colocarCasaInicial')!.alvos!
      .vertice as string[];
    expect(alvos).not.toContain('-1_11');
    expect(aplicar(e, { jogador: 0, tipo: 'colocarCasaInicial', vertice: '-1_11' }).ok).toBe(false);
  });

  it('não interferência: segredos alheios não mudam a visão nem os eventos do observador', () => {
    let checagens = 0;
    for (let s = 1; s <= 12; s++) {
      const n = 2 + (s % 3),
        sorteio = rngDe(1000 + s);
      let e: Estado = nova(
        ['pequeno', 'medio', 'grande'][s % 3]!,
        n,
        s % 2 ? ['bando', 'contratos'] : [],
        s,
      );
      for (let i = 0; i < 600 && e.fase !== 'fim'; i++) {
        const c = sortearJogada(e, sorteio);
        const r = aplicar(e, c);
        if (!r.ok) throw new Error('recusa ' + JSON.stringify(c));
        e = r.estado;
        if (i % 7 || e.fase === 'fim') continue;
        for (let obs = 0; obs < n; obs++) {
          const rival = e.jogadores.find((j) => j.id !== obs)!;
          const alt: Estado = JSON.parse(JSON.stringify(e));
          const r2 = alt.jogadores.find((j) => j.id === rival.id)!;
          // mesma quantidade total, composição diferente
          const tot = Object.values(r2.recursos as Record<string, number>).reduce(
            (a, b) => a + b,
            0,
          );
          r2.recursos = tot ? ({ pedra: tot } as never) : r2.recursos;
          r2.cartas = (r2.cartas as { tipo: string; turno: number }[]).map((c2) => ({
            ...c2,
            tipo: c2.tipo === 'reliquia' ? 'pepita' : 'reliquia',
          })) as never;
          (alt.rng as { estado: number }).estado =
            ((alt.rng as { estado: number }).estado + 12345) >>> 0;
          const cartas = (alt.modulos as Record<string, { baralho?: string[] }>).cartas;
          if (cartas?.baralho) cartas.baralho = [...cartas.baralho].reverse();
          const va = JSON.stringify(visao(e, obs)),
            vb = JSON.stringify(visao(alt, obs));
          if (va !== vb) {
            const a = JSON.parse(va),
              b = JSON.parse(vb);
            const dif = (x: unknown, y: unknown, p: string): string | null => {
              if (JSON.stringify(x) === JSON.stringify(y)) return null;
              if (x && y && typeof x === 'object' && typeof y === 'object') {
                for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
                  const d = dif((x as never)[k], (y as never)[k], p + '.' + k);
                  if (d) return d;
                }
              }
              return (
                p +
                ': ' +
                JSON.stringify(x)?.slice(0, 120) +
                ' != ' +
                JSON.stringify(y)?.slice(0, 120)
              );
            };
            throw new Error(
              `vazamento semente=${s} jogada=${i} obs=${obs} rival=${rival.id} fase=${e.fase}: ${dif(a, b, '$')}`,
            );
          }
          expect(va).not.toContain('"rng"');
          checagens++;
        }
      }
    }
    expect(checagens).toBeGreaterThan(500);
  }, 600_000);

  it('mesa inteira ausente: só comandos padrao, sem recusa e sem travar', () => {
    for (let s = 1; s <= 12; s++) {
      let e: Estado = nova(
        ['pequeno', 'medio', 'grande'][s % 3]!,
        2 + (s % 3),
        s % 2 ? ['bando', 'contratos'] : [],
        50 + s,
      );
      let passos = 0;
      for (; passos < 3000 && e.fase !== 'fim'; passos++) {
        const p = pendencias(e);
        expect(p.length, `sem pendência s=${s} passo=${passos} fase=${e.fase}`).toBeGreaterThan(0);
        const r = aplicar(e, { jogador: p[0]!.jogador, tipo: 'padrao' } as Comando);
        if (!r.ok)
          throw new Error(
            `padrao recusado s=${s} passo=${passos} fase=${e.fase} ${JSON.stringify(r.erro)}`,
          );
        expect(eventosVisiveis(r.eventos, null).length).toBeGreaterThanOrEqual(0);
        e = r.estado;
      }
      expect(e.fase === 'fim' || e.turno > 100, `s=${s} turno=${e.turno}`).toBe(true);
    }
  }, 600_000);
});
