import { appendFileSync } from 'node:fs';
import { conferirFrases } from './eventos.js';
import { describe, expect, it } from 'vitest';
import { aplicar, criarPartida } from '../../src/index.js';
import {
  aplicarOraculo,
  criarOraculo,
  normalizarNovo,
  normalizarOraculo,
  primeiraDiferenca,
  Tabuleiro,
} from './oraculo.js';
import { sortearJogada } from './jogadas.js';
import type { Comando } from '../../src/index.js';
import { estilosMapaV1 } from '@vivelas/conteudo';

const quantidade = Number(process.env.PARIDADE_PARTIDAS ?? 300);
if (!Number.isSafeInteger(quantidade) || quantidade < 1)
  throw new Error('PARIDADE_PARTIDAS precisa ser um inteiro positivo.');
const lotes = 6;
export function testarLote(lote: number): void {
  const indices = Array.from({ length: quantidade }, (_, i) => i).filter(
    (i) => ((i % lotes) + Math.floor(i / lotes)) % lotes === lote,
  );
  describe('paridade de partidas completas', () => {
    it(
      `lote ${lote + 1}/${lotes}: ${quantidade} partidas v2; 6 estilos × 3 formatos × 2–4 jogadores × 4 combinações de módulos`,
      () => {
        let jogadas = 0,
          recusas = 0,
          concluidas = 0,
          tempoAplicarGrande4 = 0,
          comandosGrande4 = 0;
        const inicio = performance.now();
        for (const partida of indices) {
          const inicioPartida = performance.now(),
            jogadasAntes = jogadas;
          const formato = ['pequeno', 'medio', 'grande'][partida % 3]!;
          const estilo = Object.keys(estilosMapaV1)[Math.floor(partida / 3) % 6]!;
          const jogadores = 2 + (Math.floor(partida / 18) % 3);
          const combinacao = Math.floor(partida / 54) % 4;
          const modulos = [
            ...(combinacao & 1 ? ['bando'] : []),
            ...(combinacao & 2 ? ['contratos'] : []),
          ];
          const sementes = { mapa: partida + 1, jogo: (0x9e3779b9 + partida * 65537) >>> 0 };
          const sorteio = Tabuleiro.criarRng((0x12345678 + partida * 997) >>> 0) as () => number;
          let estado = criarPartida(
            {
              regras: { id: 'classico', versao: 2, modulos },
              mapa: { id: formato, opcoes: { estilo } },
              jogadores: Array.from({ length: jogadores }, (_, id) => ({ id })),
            },
            sementes,
          );
          const legado = criarOraculo(estado, sementes.jogo);
          const contextoErro = (indice: number, comando: Comando | null): string =>
            `partida=${partida} mapa=${formato} estilo=${estilo} jogadores=${jogadores} modulos=${modulos} sementes=${JSON.stringify(sementes)} jogada=${indice} comando=${JSON.stringify(comando)}`;
          const comparar = (indice: number, comando: Comando | null): void => {
            const divergencia = primeiraDiferenca(
              normalizarNovo(estado),
              normalizarOraculo(legado),
            );
            if (divergencia) throw new Error(`${contextoErro(indice, comando)}\n${divergencia}`);
          };
          comparar(-1, null);
          for (let indice = 0; indice < 20000 && estado.fase !== 'fim'; indice++) {
            const comando = sortearJogada(estado, sorteio);
            const inicioAplicar = performance.now();
            const resultado = aplicar(estado, comando);
            if (formato === 'grande' && jogadores === 4) {
              tempoAplicarGrande4 += performance.now() - inicioAplicar;
              comandosGrande4++;
            }
            const eventosAntes = legado.eventos;
            const aceito = aplicarOraculo(legado, comando);
            if (!resultado.ok || !aceito)
              throw new Error(
                `${contextoErro(indice, comando)}\naceito novo=${JSON.stringify(resultado.ok ? true : resultado.erro)} legado=${aceito}`,
              );
            if (resultado.eventos.length < legado.eventos - eventosAntes)
              throw new Error(`${contextoErro(indice, comando)}\nfrases sem eventos`);
            try {
              conferirFrases(
                legado.diario.filter(
                  (e: { n: number }) => e.n >= (indice === 0 ? 0 : eventosAntes),
                ),
                resultado.eventos,
                comando,
              );
            } catch (erro) {
              throw new Error(`${contextoErro(indice, comando)}\n$.eventos: ${String(erro)}`, {
                cause: erro,
              });
            }
            estado = resultado.estado;
            jogadas++;
            comparar(indice, comando);
            // Recusas em formatos válidos (fora da vez, alvos inexistentes), sem risco
            // de o JavaScript antigo lançar em argumentos que só seu servidor valida.
            if (indice % 11 === 0) {
              const alternativas: Comando[] = [
                { jogador: (estado.atual + 1) % jogadores, tipo: 'rolar' },
                { jogador: estado.atual, tipo: 'construirCasa', vertice: '999_999' },
                {
                  jogador: estado.atual,
                  tipo: 'construirLigacao',
                  aresta: '999_999|999_998',
                  peca: 'rota',
                },
                { jogador: estado.atual, tipo: 'moverCavalaria', terreno: 999 },
                { jogador: estado.atual, tipo: 'roubar', vitima: 999 },
                { jogador: estado.atual, tipo: 'evoluir', vertice: '999_999' },
                { jogador: estado.atual, tipo: 'pesquisar', tecnologia: 'inexistente' },
                { jogador: estado.atual, tipo: 'trocarBanco', dar: 'pedra', receber: 'pedra' },
                { jogador: estado.atual, tipo: 'responderTroca', aceita: false },
                { jogador: estado.atual, tipo: 'fecharTroca', parceiro: 999 },
                { jogador: estado.atual, tipo: 'jogarCarta', carta: 999 },
                { jogador: estado.atual, tipo: 'ativarTerreno', terreno: 999 },
                { jogador: estado.atual, tipo: 'recrutar', vertice: '999_999' },
                { jogador: estado.atual, tipo: 'ativar', vertice: '999_999' },
                { jogador: estado.atual, tipo: 'promover', vertice: '999_999' },
                {
                  jogador: estado.atual,
                  tipo: 'moverSentinela',
                  origem: '999_999',
                  destino: '999_998',
                },
                { jogador: estado.atual, tipo: 'expulsarCavalaria', vertice: '999_999' },
                { jogador: estado.atual, tipo: 'fortificar', vertice: '999_999' },
                { jogador: estado.atual, tipo: 'entregarContrato', contrato: 999999 },
                { jogador: estado.atual, tipo: 'descartar', recursos: { ouro: 999999 } },
                { jogador: estado.atual, tipo: 'proporTroca', oferta: {}, pedido: { pedra: 1 } },
              ];
              const ilegal = alternativas[Math.floor(sorteio() * alternativas.length)]!;
              const antes = JSON.stringify(estado);
              expect(aplicar(estado, ilegal).ok, contextoErro(indice, ilegal)).toBe(false);
              expect(aplicarOraculo(legado, ilegal), contextoErro(indice, ilegal)).toBe(false);
              expect(JSON.stringify(estado)).toBe(antes);
              recusas++;
            }
          }
          if (estado.fase !== 'fim')
            throw new Error(
              `${contextoErro(20000, null)}\npartida não concluída; turno=${estado.turno}`,
            );
          concluidas++;
          if (process.env.PARIDADE_DIAGNOSTICO)
            appendFileSync(
              process.env.PARIDADE_DIAGNOSTICO,
              JSON.stringify({
                partida,
                jogadas: jogadas - jogadasAntes,
                turnos: estado.turno,
                ms: Math.round(performance.now() - inicioPartida),
              }) + '\n',
            );
        }
        process.stdout.write(
          JSON.stringify({
            paridade: {
              lote,
              partidas: concluidas,
              jogadas,
              recusas,
              aplicarGrande4: { comandos: comandosGrande4, milissegundos: tempoAplicarGrande4 },
              milissegundos: Math.round(performance.now() - inicio),
            },
          }) + '\n',
        );
        expect(concluidas).toBe(indices.length);
      },
      Math.max(120_000, quantidade * 1000),
    );
  });
}
