import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, criarPartida } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { recursoPorTerreno } from '@vivelas/conteudo';
import { jogar, partida } from './base-cenarios.js';

describe('preparação em cobra', () => {
  it('funda na ordem 0,1,2,2,1,0 e só a segunda Casa recebe os terrenos vizinhos', () => {
    let estado = partida();
    const ordem: number[] = [];
    while (estado.fase === 'preparacao') {
      const acao = acoesLegais(estado, estado.atual).find((a) => a.tipo !== 'padrao')!;
      const dados = Object.fromEntries(
        Object.entries(acao.alvos!).map(([k, valores]) => [k, valores[0]]),
      );
      const antes = estado;
      estado = jogar(estado, acao.tipo, dados);
      if (acao.tipo === 'colocarCasaInicial') {
        ordem.push(antes.atual);
        if (ordem.length <= 3)
          expect(Object.values(estado.jogadores[antes.atual]!.recursos).every((n) => n === 0)).toBe(
            true,
          );
        else {
          const geo = criarContexto(antes).geografia,
            esperado = { ...antes.jogadores[antes.atual]!.recursos };
          for (const t of geo.vertices[dados.vertice as string]!.terrenos) {
            const r = recursoPorTerreno[geo.terrenos[t]!.tipo];
            if (r) esperado[r] = (esperado[r] ?? 0) + 1;
          }
          expect(estado.jogadores[antes.atual]!.recursos).toEqual(esperado);
        }
      }
    }
    expect(ordem).toEqual([0, 1, 2, 2, 1, 0]);
    expect(estado.fase).toBe('rolar');
    expect(estado.turno).toBe(1);
    expect(estado.atual).toBe(0);
  });
  it('D1 recusa fundação sem produção na semente 46 e D2 recusa ilhota', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: [] },
        mapa: { id: 'pequeno' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 46, jogo: 1 },
    );
    const geo = criarContexto(estado).geografia;
    const improdutivos = ['-1_11', '-2_14', '2_4', '0_4'];
    const ilhota = Object.values(geo.vertices).find(
      (v) => v.terrenos.length && geo.terrenos[v.terrenos[0]!]!.ilhota,
    )!;
    const legais = acoesLegais(estado, 0).flatMap((a) => a.alvos?.vertice ?? []);
    for (const vertice of [...improdutivos, ilhota.id]) {
      expect(legais).not.toContain(vertice);
      expect(aplicar(estado, { jogador: 0, tipo: 'colocarCasaInicial', vertice }).ok).toBe(false);
    }
  });
});
