/**
 * Compartilha consultas de estado, rede e pagamento usadas pelas regras do Bando.
 * Não possui estado nem ganchos; apenas lê a fatia de Sentinelas e serviços do barramento.
 */
import type { Recursos } from '@vivelas/conteudo';
import type { Contexto, EstadoBando, IdJogador, Sentinela } from '../tipos.js';

// Serviços de pagamento passam pelo mesmo barramento disponível a qualquer módulo.
export const jogador = (ctx: Contexto, dono: IdJogador) =>
  ctx.estado.jogadores.find((j) => j.id === dono)!;
export const podePagar = (ctx: Contexto, j: { id: IdJogador }, custo: Recursos): boolean =>
  ctx.consultar('podePagar', { jogador: j.id, custo }).some((resposta) => resposta === true);
export function pagar(ctx: Contexto, j: { id: IdJogador }, custo: Recursos): number {
  const pedido = { jogador: j.id, custo, ouro: 0 };
  ctx.disparar('pagarCusto', pedido);
  return pedido.ouro;
}

export const fatia = (ctx: Contexto): EstadoBando => ctx.estado.modulos.bando!;
export const sentinelasDe = (ctx: Contexto, dono: IdJogador): string[] =>
  Object.keys(ctx.geografia.vertices).filter((id) => fatia(ctx).sentinelas[id]?.dono === dono);
export const construcoesDe = (ctx: Contexto, dono: IdJogador, nivel: number): string[] =>
  Object.keys(ctx.geografia.vertices).filter(
    (id) =>
      ctx.estado.construcoes[id]?.dono === dono && ctx.estado.construcoes[id]?.nivel === nivel,
  );
export const cidadesDe = (ctx: Contexto, dono: IdJogador): number =>
  Object.values(ctx.estado.construcoes).filter((c) => c.dono === dono && c.nivel >= 2).length;
export const pronta = (ctx: Contexto, s: Sentinela): boolean =>
  s.ativa && s.turno !== ctx.estado.turno;
export const pontosDoTerreno = (ctx: Contexto, id: string): number =>
  ctx.geografia.vertices[id]!.terrenos.reduce((soma, terreno) => {
    const numero = ctx.geografia.terrenos[terreno]!.numero;
    return (
      soma +
      (numero
        ? ctx.definicoes.bando.facesProducao -
          Math.abs(ctx.definicoes.bando.centroProducao - numero)
        : 0)
    );
  }, 0);

/** A travessia conserva a ordem geométrica das arestas, inclusive no desempate do recuo. */
export function percorrerRede(
  ctx: Contexto,
  origem: string,
  dono: IdJogador,
  visitar: (id: string, rival: boolean) => void,
): void {
  const vistos = new Set([origem]);
  const fila = [origem];
  for (let i = 0; i < fila.length; i++) {
    const v = ctx.geografia.vertices[fila[i]!]!;
    for (const id of v.arestas) {
      if (ctx.estado.ligacoes[id]?.dono !== dono) continue;
      const a = ctx.geografia.arestas[id]!;
      const outro = a.a === v.id ? a.b : a.a;
      if (vistos.has(outro)) continue;
      vistos.add(outro);
      const construcao = ctx.estado.construcoes[outro];
      const sentinela = fatia(ctx).sentinelas[outro];
      const rival =
        (!!construcao && construcao.dono !== dono) || (!!sentinela && sentinela.dono !== dono);
      visitar(outro, rival);
      if (!rival) fila.push(outro);
    }
  }
}
