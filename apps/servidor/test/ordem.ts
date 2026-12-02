import { runInDurableObject } from 'cloudflare:test';
import { criarPartida } from '@vivelas/motor';
import { carregarMeta, guardarMeta } from '../src/armazenamento.js';

/**
 * Desde a edição 3 a ordem é sorteada nos dados com a semente privada da sala. Testes de
 * protocolo que precisam de uma ordem conhecida fixam, antes de iniciar, uma semente do
 * jogo em que o assento 0 vence o sorteio.
 */
export async function assentoZeroComeca(stub: DurableObjectStub): Promise<void> {
  await runInDurableObject(stub, (_instancia, ctx) => {
    const meta = carregarMeta(ctx)!;
    const jogadores = meta.sala.assentos.map((a) => ({ id: a.assento }));
    for (let jogo = 1; ; jogo++) {
      const estado = criarPartida(
        { regras: meta.sala.config.regras, mapa: { id: meta.sala.config.mapa.id }, jogadores },
        { mapa: meta.sementes.mapa, jogo },
      );
      if ((estado.modulos.preparacao.sorteio?.primeiro ?? 0) === 0) {
        meta.sementes.jogo = jogo;
        break;
      }
    }
    guardarMeta(ctx, meta);
  });
}
