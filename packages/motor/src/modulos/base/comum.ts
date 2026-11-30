/**
 * Reúne validação e operações compartilhadas pelos módulos do jogo-base.
 * Não possui fatia de estado nem registra ganchos por conta própria.
 */
import { recursoPorTerreno, recursosBasicos } from '@vivelas/conteudo';
import type {
  DefinicoesClassico,
  PecaLigacao,
  Recursos,
  Tecnologia,
  TipoCarta,
} from '@vivelas/conteudo';
import type { Terreno } from '../../geografia.js';
import type { AcaoLegal, Comando, Contexto, IdJogador, Json, Modulo } from '../../tipos.js';
import {
  acaoComCusto,
  atual,
  camposExatos,
  erroFormato,
  erroRegra,
  jogador,
  maoValida,
  maoVazia,
  naVez,
  podePagar,
  somar,
  temTecnologia,
  tirarRecurso,
} from '../base-consultas.js';

type Tratador = NonNullable<Modulo['comandos']>[string];
export const inteiro = (x: Json | undefined): x is number =>
  Number.isSafeInteger(x) && (x as number) >= 0;
export const texto = (x: Json | undefined): x is string => typeof x === 'string';
export const pecaValida = (x: Json | undefined): x is PecaLigacao => x === 'rota' || x === 'barco';
export const basico = (x: Json | undefined): boolean =>
  typeof x === 'string' && recursosBasicos.includes(x as never);
export function comando(
  campos: string[],
  formato: (c: Comando) => boolean,
  permitido: (ctx: Contexto, c: Comando) => boolean,
  executar: Tratador['executar'],
): Tratador {
  return {
    validar(ctx, c) {
      if (!camposExatos(c, campos) || !formato(c)) return erroFormato();
      return permitido(ctx, c) ? null : erroRegra();
    },
    executar,
  };
}
export const semParametros = (ctx: Contexto, c: Comando): boolean => naVez(ctx, c.jogador);
export const sempre = (): boolean => true;
export const custoPago = (ctx: Contexto, c: Comando, custo: Recursos): boolean =>
  naVez(ctx, c.jogador) && podePagar(ctx, jogador(ctx, c.jogador), custo);
export const acaoVertice = (
  tipo: string,
  vertices: { id: string }[],
  custo: Recursos | null,
  ctx: Contexto,
  id: IdJogador,
): AcaoLegal[] =>
  vertices.length
    ? [
        custo === null
          ? { tipo, alvos: { vertice: vertices.map((v) => v.id) } }
          : acaoComCusto(
              tipo,
              { vertice: vertices.map((v) => v.id) },
              custo,
              ctx,
              jogador(ctx, id),
            ),
      ]
    : [];
export const jsonCopia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function numerosBaseValidos(b: DefinicoesClassico['base']): boolean {
  const numeros = [
    b.redeMinima,
    b.limiteMao,
    b.divisorDescarte,
    b.pepita,
    b.mutirao,
    b.pedagioPorRival,
    b.escolhasBatedores,
    b.limitePedidoTroca,
    b.recursosPorRoubo,
    b.recursosPorEscolha,
    b.recebidosBanco,
    b.minimoTroca,
    b.cartasPorCompra,
    b.cartasPorTurno,
    b.limites.rotas,
    b.limites.barcos,
    b.limites.casas,
    b.limites.cabecotes,
    b.pontos.vitoria,
    b.pontos.rede,
    b.pontos.pioneiro,
    b.pontos.casa,
    b.pontos.cabecote,
    b.pontos.tecnologia,
    b.pontos.reliquia,
    b.taxas.ouro,
    b.taxas.banco,
    b.taxas.mercado,
    b.taxas.entreposto,
    b.producao.casa,
    b.producao.cabecote,
    b.producao.bastiao,
    b.preparacao.casas,
    b.preparacao.recursosPorTerreno,
    b.dados.quantidade,
    b.dados.faces,
    b.dados.cavalaria,
  ];
  return numeros.every((n) => Number.isSafeInteger(n) && n > 0);
}

function custosBaseValidos(b: DefinicoesClassico['base']): boolean {
  return (
    b.recursosPorRoubo === 1 &&
    b.cartasPorCompra === 1 &&
    b.cartasPorTurno === 1 &&
    ['rota', 'barco', 'casa', 'cabecote', 'carta'].every((k) =>
      maoValida(b.custos[k as keyof typeof b.custos]),
    ) &&
    ['rota', 'barco'].every((k) => maoValida(b.custosEngenharia[k as PecaLigacao])) &&
    ['engenharia', 'abrigos', 'mercado', 'batedores'].every((k) =>
      maoValida(b.tecnologias[k as Tecnologia]?.custo),
    )
  );
}

function cartasBaseValidas(b: DefinicoesClassico['base']): boolean {
  return ['safraExtra', 'ventoForte', 'pedagio', 'pepita', 'mutirao', 'reliquia'].every((k) => {
    const carta = b.cartas[k as TipoCarta];
    return (
      !!carta &&
      Number.isSafeInteger(carta.quantidade) &&
      carta.quantidade >= 0 &&
      typeof carta.passiva === 'boolean'
    );
  });
}

function validarBase(def: DefinicoesClassico): boolean {
  const b = def?.base;
  if (
    !b ||
    !b.custos ||
    !b.limites ||
    !b.pontos ||
    !b.taxas ||
    !b.cartas ||
    !b.tecnologias ||
    !b.custosEngenharia ||
    !b.producao ||
    !b.preparacao ||
    !b.dados
  )
    return false;
  return numerosBaseValidos(b) && custosBaseValidos(b) && cartasBaseValidas(b);
}

/** A produção consulta as construções e publica ganhos; a contabilidade é outro módulo. */
export function produzir(ctx: Contexto, terrenos: Terreno[]): Recursos[] {
  const ganhos = ctx.estado.jogadores.map(() => maoVazia());
  for (const terreno of terrenos) {
    const recurso = recursoPorTerreno[terreno.tipo];
    if (recurso === null) continue;
    for (const vid of terreno.vertices) {
      const construcao = ctx.estado.construcoes[vid];
      if (!construcao) continue;
      const dono = jogador(ctx, construcao.dono);
      if (terreno.id === ctx.estado.modulos.cavalaria.terreno && !temTecnologia(dono, 'abrigos'))
        continue;
      const nivel =
        construcao.nivel === 1 ? 'casa' : construcao.nivel === 2 ? 'cabecote' : 'bastiao';
      const quantidade = ctx.definicoes.base.producao[nivel];
      const indice = ctx.estado.jogadores.findIndex((j) => j.id === dono.id);
      somar(ganhos[indice]!, recurso, quantidade);
      somar(dono.recursos, recurso, quantidade);
      ctx.disparar('aoProduzirRecurso', { jogador: dono.id, recurso, quantidade });
    }
  }
  ctx.emitir(
    'recursosProduzidos',
    { terrenos: terrenos.map((t) => t.id), ganhos },
    'todos',
    undefined,
    null,
  );
  return ganhos;
}
export function roubar(ctx: Contexto, vitimaId: IdJogador): void {
  const j = atual(ctx),
    vitima = jogador(ctx, vitimaId);
  const recurso = tirarRecurso(ctx, vitima)!;
  somar(j.recursos, recurso, ctx.definicoes.base.recursosPorRoubo);
  const c = ctx.estado.modulos.cavalaria;
  c.alvosRoubo = [];
  ctx.estado.fase = 'acoes';
  c.ultimoRoubo = { de: vitimaId, para: j.id, recurso };
  ctx.emitir('recursoRoubado', { ...c.ultimoRoubo }, [vitimaId, j.id], {
    de: vitimaId,
    para: j.id,
  });
}

export function criarModuloBase(
  definicoes: DefinicoesClassico,
  id: string,
  dados: Omit<Modulo, 'id' | 'versao' | 'definicoes' | 'validarDefinicoes'>,
): Modulo {
  return {
    id,
    versao: 1,
    definicoes: definicoes.base,
    validarDefinicoes: validarBase,
    ...dados,
  };
}
