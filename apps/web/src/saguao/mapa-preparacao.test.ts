import { describe, expect, it } from 'vitest';
import { CORES_ASSENTOS } from '@vivelas/conteudo';
import { criarPartida, visao } from '@vivelas/motor';
import { CONFIG_SALA_PADRAO } from '@vivelas/protocolo';
import { codigoDoMapa, contrasteDoBrasao, sementeDoCodigo } from './codigo-mapa.js';
import { gerarPrevia } from './previa-geracao.js';

describe('código compartilhável do mapa', () => {
  it('representa todos os limites uint32 sem colisão nem truncamento', () => {
    for (const semente of [0, 1, 35, 36, 0x80000000, 0xffffffff]) {
      expect(sementeDoCodigo(codigoDoMapa(semente))).toBe(semente);
    }
    expect(sementeDoCodigo('  1z141z3 ')).toBe(0xffffffff);
    for (const invalido of ['', '1Z141Z4', 'ZZZZZZZ', '-1', '1.5', 'Á', '12345678']) {
      expect(sementeDoCodigo(invalido)).toBeNull();
    }
  });
  it('duas sessões mostram a mesma geografia que a partida, independente do sorteio privado', () => {
    const pedido = {
      mapa: 'pequeno',
      estilo: 'sorteado' as const,
      sementeMapa: sementeDoCodigo('TELMO')!,
    };
    const primeira = gerarPrevia(pedido),
      segunda = gerarPrevia({ ...pedido });
    const partida = criarPartida(
      {
        regras: CONFIG_SALA_PADRAO.regras,
        mapa: { id: pedido.mapa, opcoes: { estilo: pedido.estilo } },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: pedido.sementeMapa, jogo: 983257 },
    );
    expect(primeira).toEqual(segunda);
    expect(primeira).toEqual(visao(partida, null).geografia);
    expect(Object.keys(primeira)).not.toContain('rng');
    expect(Object.keys(primeira)).not.toContain('jogo');
  });
  it('conserva estilo explícito no mapa grande', () => {
    const mapa = gerarPrevia({ mapa: 'grande', estilo: 'sertao', sementeMapa: 818 });
    expect(mapa.formato).toBe('grande');
    expect(mapa.estilo).toBe('sertao');
    expect(mapa.terrenos.length).toBeGreaterThan(0);
  });
});
describe('contraste dos brasões da sala', () => {
  it('atinge AA sobre a cor real de todos os jogadores', () => {
    const luminancia = (cor: string) =>
      [1, 3, 5]
        .map((inicio) => {
          const valor = Number.parseInt(cor.slice(inicio, inicio + 2), 16) / 255;
          return valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
        })
        .reduce((soma, canal, indice) => soma + canal * [0.2126, 0.7152, 0.0722][indice]!, 0);
    for (const cor of CORES_ASSENTOS) {
      const fundo = luminancia(cor),
        frente = luminancia(contrasteDoBrasao(cor));
      expect(
        (Math.max(fundo, frente) + 0.05) / (Math.min(fundo, frente) + 0.05),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
