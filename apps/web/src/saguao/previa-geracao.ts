import { resolverRegrasAtuais } from '@vivelas/conteudo';
import type { EstiloMapa } from '@vivelas/conteudo';
import { criarPartida, visao } from '@vivelas/motor';
import type { Visao } from '@vivelas/motor';

export interface PedidoPrevia {
  mapa: string;
  estilo: EstiloMapa | 'sorteado';
  sementeMapa: number;
}
export type GeografiaPrevia = Visao['geografia'];
/** Executada apenas no Worker: reaproveita o gerador público do motor. */
export function gerarPrevia(pedido: PedidoPrevia): GeografiaPrevia {
  const regras = resolverRegrasAtuais('classico');
  const estado = criarPartida(
    {
      regras: { id: regras.id, versao: regras.versao, modulos: [] },
      mapa: { id: pedido.mapa, opcoes: { estilo: pedido.estilo } },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: pedido.sementeMapa, jogo: 0 },
  );
  return visao(estado, null).geografia;
}
