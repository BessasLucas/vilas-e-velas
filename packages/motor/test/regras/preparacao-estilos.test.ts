import { describe, expect, it } from 'vitest';
import { estilosMapaV1, resolverRegras } from '@vivelas/conteudo';
import type { EstiloMapa } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, visao } from '../../src/index.js';
import type { Comando } from '../../src/index.js';

const estilos = Object.keys(estilosMapaV1) as EstiloMapa[];
const casasPorJogador = resolverRegras({ id: 'classico', versao: 2 }).definicoes.base.preparacao
  .casas;
const quantidadeJogadores = 4;

describe('preparação dos quatro jogadores em todos os estilos', () => {
  for (const estilo of estilos)
    for (const formato of ['pequeno', 'medio', 'grande']) {
      it(`${estilo}/${formato}: 20 sementes fundam Casas produtivas fora de ilhotas`, () => {
        let recusasDeserto = 0;
        let recusasIlhota = 0;
        for (let amostra = 0; amostra < 20; amostra++) {
          const semente = 46 + amostra * 7919;
          const contexto = `${estilo}/${formato}/semente=${semente}`;
          let estado = criarPartida(
            {
              regras: { id: 'classico', versao: 2, modulos: [] },
              mapa: { id: formato, opcoes: { estilo } },
              jogadores: Array.from({ length: quantidadeJogadores }, (_, id) => ({ id })),
            },
            { mapa: semente, jogo: 29 },
          );
          const geografia = visao(estado, null).geografia;
          // Os testes anteriores nomeavam apenas vértices do mapa clássico.
          // Aqui os casos são encontrados na geografia efetivamente gerada.
          for (const vertice of Object.values(geografia.vertices)) {
            const terrenos = vertice.terrenos.map((id) => geografia.terrenos[id]!);
            if (!terrenos.length) continue;
            const soDeserto = terrenos.every((t) => t.tipo === 'deserto');
            const ilhota = terrenos.some((t) => t.ilhota);
            if (!soDeserto && !ilhota) continue;
            expect(
              aplicar(estado, {
                jogador: estado.atual,
                tipo: 'colocarCasaInicial',
                vertice: vertice.id,
              }).ok,
              `${contexto}/vertice=${vertice.id}`,
            ).toBe(false);
            if (soDeserto) recusasDeserto++;
            if (ilhota) recusasIlhota++;
          }

          const ordem: number[] = [];
          const limitePassos = quantidadeJogadores * casasPorJogador * 2;
          for (let passo = 0; passo < limitePassos && estado.fase === 'preparacao'; passo++) {
            const legais = acoesLegais(estado, estado.atual).filter(
              (a) => a.tipo !== 'padrao' && a.pagavel !== false && !a.motivo,
            );
            expect(legais.length, `${contexto}/passo=${passo}`).toBeGreaterThan(0);
            for (const acao of legais.filter((a) => a.tipo === 'colocarCasaInicial')) {
              const alvos = acao.alvos!.vertice as string[];
              expect(alvos.length, contexto).toBeGreaterThan(0);
              for (const alvo of alvos) {
                const terrenos = geografia.vertices[alvo]!.terrenos.map(
                  (id) => geografia.terrenos[id]!,
                );
                expect(
                  terrenos.some((t) => t.tipo !== 'deserto') && terrenos.every((t) => !t.ilhota),
                  `${contexto}/passo=${passo}/alvo=${alvo}`,
                ).toBe(true);
              }
            }
            // Varia as escolhas entre sementes sem usar sorteio nem regras fora das ações.
            const acao = legais[(amostra + passo) % legais.length]!;
            const comando: Comando = {
              jogador: estado.atual,
              tipo: acao.tipo,
              ...Object.fromEntries(
                Object.entries(acao.alvos!).map(([chave, valores]) => [
                  chave,
                  valores[(amostra + passo) % valores.length],
                ]),
              ),
            };
            const resultado = aplicar(estado, comando);
            expect(resultado.ok, `${contexto}/comando=${JSON.stringify(comando)}`).toBe(true);
            if (!resultado.ok) throw new Error(resultado.erro.codigo);
            if (comando.tipo === 'colocarCasaInicial') ordem.push(comando.jogador);
            estado = resultado.estado;
          }
          expect(ordem, contexto).toEqual([0, 1, 2, 3, 3, 2, 1, 0]);
          expect(estado.fase, contexto).toBe('rolar');
          expect(estado.turno, contexto).toBe(1);
          for (const jogador of estado.jogadores) {
            expect(
              Object.values(estado.construcoes).filter((c) => c.dono === jogador.id),
              contexto,
            ).toHaveLength(casasPorJogador);
            expect(
              Object.values(estado.ligacoes).filter((l) => l.dono === jogador.id),
              contexto,
            ).toHaveLength(casasPorJogador);
            expect(
              Object.values(jogador.recursos).reduce((soma, quantidade) => soma + quantidade, 0),
              contexto,
            ).toBeGreaterThan(0);
          }
        }
        expect(recusasDeserto, `${estilo}/${formato}: amostra sem caso só-Deserto`).toBeGreaterThan(
          0,
        );
        expect(recusasIlhota, `${estilo}/${formato}: amostra sem ilhota`).toBeGreaterThan(0);
      }, 180_000);
    }
});
