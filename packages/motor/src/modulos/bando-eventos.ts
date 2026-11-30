/**
 * Resolve dado de evento, sinais e ataques do Bando sobre a fatia de Sentinelas.
 * É chamado pelos ganchos antes e depois da produção e dispara pontuação ao concluir sinais.
 */
import type { FaceEvento } from '@vivelas/conteudo';
import { sortear } from '../aleatorio.js';
import type { AtaqueBando, Contexto, IdJogador } from '../tipos.js';
import {
  cidadesDe,
  construcoesDe,
  fatia,
  jogador,
  pontosDoTerreno,
  sentinelasDe,
} from './bando-consultas.js';

function cartaConcedida(ctx: Contexto, dono: IdJogador): boolean {
  const tipo = ctx.estado.modulos.cartas.baralho.pop();
  if (!tipo) return false;
  jogador(ctx, dono).cartas.push({ tipo, turno: ctx.estado.turno });
  ctx.emitir(
    'cartaConcedida',
    { jogador: dono, carta: tipo, origem: 'bando' },
    [dono],
    { jogador: dono, origem: 'bando' },
    null,
  );
  return true;
}

function ataque(ctx: Contexto): void {
  const b = fatia(ctx);
  const forca = Object.values(ctx.estado.construcoes).filter((c) => c.nivel >= 2).length;
  const partes = ctx.estado.jogadores.map((j) =>
    sentinelasDe(ctx, j.id).reduce((soma, id) => {
      const s = b.sentinelas[id]!;
      return soma + (s.ativa ? s.nivel : 0);
    }, 0),
  );
  const defesa = partes.reduce((soma, parte) => soma + parte, 0);
  const resultado: AtaqueBando = {
    turno: ctx.estado.turno,
    forca,
    defesa,
    partes,
    venceu: defesa >= forca,
    defensor: null,
    premiados: [],
    perdas: [],
  };
  b.passo = 0;
  b.ultimo = resultado;
  if (!forca) {
    // Sem cidades o ataque não conta e as Sentinelas continuam ativas, como no oráculo.
    ctx.emitir('bandoRecuou', { resultado }, 'todos', undefined, null);
    return;
  }
  b.ataques++;
  if (resultado.venceu) {
    const maior = Math.max(...partes);
    const lideres = ctx.estado.jogadores.filter((_, i) => partes[i] === maior);
    if (lideres.length === 1) {
      const dono = lideres[0]!.id;
      b.defesas[dono] = (b.defesas[dono] ?? 0) + 1;
      resultado.defensor = dono;
    } else {
      for (const lider of lideres) {
        let premiado = false;
        for (let i = 0; i < ctx.definicoes.bando.cartasPorEmpate; i++)
          premiado = cartaConcedida(ctx, lider.id) || premiado;
        if (premiado) resultado.premiados.push(lider.id);
      }
    }
  } else {
    const expostos = ctx.estado.jogadores.filter((j) => construcoesDe(ctx, j.id, 2).length > 0);
    const contribuicao = (dono: IdJogador): number =>
      partes[ctx.estado.jogadores.findIndex((j) => j.id === dono)]!;
    const menor = Math.min(...expostos.map((j) => contribuicao(j.id)));
    for (const j of expostos.filter((j) => contribuicao(j.id) === menor)) {
      const alvo = construcoesDe(ctx, j.id, 2).reduce((a, b) =>
        pontosDoTerreno(ctx, b) < pontosDoTerreno(ctx, a) ? b : a,
      );
      ctx.estado.construcoes[alvo]!.nivel = 1;
      resultado.perdas.push({ jogador: j.id, vertice: alvo });
    }
  }
  const desativadas = Object.keys(ctx.geografia.vertices).filter((id) => b.sentinelas[id]?.ativa);
  for (const s of Object.values(b.sentinelas)) s.ativa = false;
  ctx.emitir('bandoAtacou', { resultado, desativadas }, 'todos', undefined, null);
}

export function rolarEvento(ctx: Contexto): void {
  const b = fatia(ctx);
  const d = ctx.definicoes.bando;
  b.dado = d.facesEvento[Math.floor(sortear(ctx.estado.rng) * d.facesEvento.length)]!;
  ctx.emitir('dadoEventoRolado', { face: b.dado }, 'todos', undefined, null);
  if (b.dado !== 'bando') return;
  b.passo++;
  ctx.emitir('bandoAvancou', { passo: b.passo, limite: d.passos }, 'todos', undefined, null);
  if (b.passo >= d.passos) ataque(ctx);
}

export function resolverSinal(ctx: Contexto): void {
  const b = fatia(ctx);
  const face = b.dado as FaceEvento | null;
  if (face && face !== 'bando') {
    const sinal = ctx.definicoes.bando.sinais[face];
    const vermelho = ctx.estado.modulos.producao.dados![0]!;
    const premiados: IdJogador[] = [];
    const sentinelasAtivadas: string[] = [];
    const atual = ctx.estado.jogadores.findIndex((j) => j.id === ctx.estado.atual);
    for (let i = 0; i < ctx.estado.jogadores.length; i++) {
      const j = ctx.estado.jogadores[(atual + i) % ctx.estado.jogadores.length]!;
      if (
        !j.tecnologias.includes(sinal.tecnologia) ||
        vermelho > cidadesDe(ctx, j.id) + ctx.definicoes.bando.margemSinal
      )
        continue;
      if (face === 'comercio') j.recursos.ouro = (j.recursos.ouro ?? 0) + sinal.premio;
      else if (face === 'ciencia') {
        let premiado = false;
        for (let n = 0; n < sinal.premio; n++) premiado = cartaConcedida(ctx, j.id) || premiado;
        if (!premiado) continue;
      } else {
        const paradas = sentinelasDe(ctx, j.id).filter((id) => !b.sentinelas[id]!.ativa);
        if (!paradas.length) continue;
        for (let n = 0; n < sinal.premio && paradas.length; n++) {
          const alvo = paradas.reduce((a, outro) =>
            b.sentinelas[outro]!.nivel > b.sentinelas[a]!.nivel ? outro : a,
          );
          b.sentinelas[alvo]!.ativa = true;
          b.sentinelas[alvo]!.turno = ctx.estado.turno;
          sentinelasAtivadas.push(alvo);
          paradas.splice(paradas.indexOf(alvo), 1);
        }
      }
      premiados.push(j.id);
    }
    if (premiados.length)
      ctx.emitir(
        'sinalResolvido',
        { face, vermelho, premiados, sentinelasAtivadas, premio: sinal.premio },
        'todos',
        undefined,
        null,
      );
  }
  ctx.disparar('pontuar');
}
