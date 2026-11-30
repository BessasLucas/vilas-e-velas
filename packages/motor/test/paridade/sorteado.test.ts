import { describe, expect, it } from 'vitest';
import { aplicar, criarPartida } from '../../src/index.js';
import {
  aplicarOraculo,
  criarOraculo,
  estilosLegado,
  normalizarNovo,
  normalizarOraculo,
  primeiraDiferenca,
  Tabuleiro,
} from './oraculo.js';
import { sortearJogada } from './jogadas.js';

describe('partidas com pedido de estilo sorteado', () => {
  for (const formato of ['pequeno', 'medio', 'grande']) {
    it(`${formato}: joga os seis resultados possíveis do sorteio até o fim`, () => {
      let indice = 0;
      for (const [estilo, legado] of Object.entries(estilosLegado)) {
        let sementeMapa = 1;
        while (Tabuleiro.sortearEstilo(sementeMapa) !== legado) sementeMapa++;
        const sementes = { mapa: sementeMapa, jogo: (0xc2b2ae35 + indice * 7919) >>> 0 };
        const modulos = [...(indice & 1 ? ['bando'] : []), ...(indice & 2 ? ['contratos'] : [])];
        let estado = criarPartida(
          {
            regras: { id: 'classico', versao: 2, modulos },
            mapa: { id: formato, opcoes: { estilo: 'sorteado' } },
            jogadores: Array.from({ length: 2 + (indice % 3) }, (_, id) => ({ id })),
          },
          sementes,
        );
        expect(estado.mapa.opcoes?.estilo).toBe(estilo);
        const oraculo = criarOraculo(estado, sementes.jogo);
        const sorteio = Tabuleiro.criarRng(0x12345678 + indice * 997) as () => number;
        for (let passo = 0; estado.fase !== 'fim' && passo < 20_000; passo++) {
          const comando = sortearJogada(estado, sorteio);
          const resultado = aplicar(estado, comando);
          if (!resultado.ok || !aplicarOraculo(oraculo, comando))
            throw new Error(`${formato}/${estilo}/${passo}: ${JSON.stringify(comando)}`);
          estado = resultado.estado;
          const diferenca = primeiraDiferenca(normalizarNovo(estado), normalizarOraculo(oraculo));
          if (diferenca) throw new Error(`${formato}/${estilo}/${passo}: ${diferenca}`);
        }
        expect(estado.fase, `${formato}/${estilo}`).toBe('fim');
        indice++;
      }
    }, 600_000);
  }
});
