import { recursosBasicos } from '@vivelas/conteudo';
/**
 * Implementa contratos públicos, entregas e prazos da expansão Contratos.
 * Possui contratos e resultados por jogador; escuta fim de turno e fim de rodada.
 */
import type { DefinicoesClassico, Recursos } from '@vivelas/conteudo';
import { embaralhar, sortear } from '../aleatorio.js';
import type {
  AcaoLegal,
  Comando,
  Contexto,
  Contrato,
  EstadoContratos,
  IdJogador,
  Json,
  Modulo,
} from '../tipos.js';
// Serviços de pagamento passam pelo mesmo barramento disponível a qualquer módulo.
const jogador = (ctx: Contexto, dono: IdJogador) =>
  ctx.estado.jogadores.find((j) => j.id === dono)!;
const podePagar = (ctx: Contexto, j: { id: IdJogador }, custo: Recursos): boolean =>
  ctx.consultar('podePagar', { jogador: j.id, custo }).some((resposta) => resposta === true);
function pagar(ctx: Contexto, j: { id: IdJogador }, custo: Recursos): number {
  const pedido = { jogador: j.id, custo, ouro: 0 };
  ctx.disparar('pagarCusto', pedido);
  return pedido.ouro;
}

const fatia = (ctx: Contexto): EstadoContratos => ctx.estado.modulos.contratos!;

function novoContrato(ctx: Contexto, contratos: EstadoContratos): Contrato {
  const destinos = ctx.geografia.entrepostos;
  const destino = destinos[Math.floor(sortear(ctx.estado.rng) * destinos.length)]!;
  const outros = embaralhar(
    recursosBasicos.filter((r) => r !== destino.recurso),
    ctx.estado.rng,
  );
  const d = ctx.definicoes.contratos;
  const carga = sortear(ctx.estado.rng) < d.probabilidadeGrande ? d.grande : d.pequeno;
  const pedido: Recursos = {};
  carga.quantidades.forEach((quantidade, i) => {
    pedido[outros[i]!] = quantidade;
  });
  return {
    id: contratos.proximoId++,
    entreposto: destino.id,
    pedido,
    premio: { ...carga.premio },
    prazo: d.prazo,
  };
}

function alcancaEntreposto(ctx: Contexto, dono: IdJogador, entreposto: number): boolean {
  return ctx.geografia.entrepostos[entreposto]!.vertices.some((id) => {
    const v = ctx.geografia.vertices[id]!;
    return (
      ctx.estado.construcoes[id]?.dono === dono ||
      v.arestas.some((aresta) => ctx.estado.ligacoes[aresta]?.dono === dono)
    );
  });
}

function acoes(ctx: Contexto, dono: IdJogador): AcaoLegal[] {
  if (
    ctx.estado.fase !== 'acoes' ||
    ctx.estado.atual !== dono ||
    !ctx.estado.modulos.contratos ||
    fatia(ctx).entregouNoTurno
  )
    return [];
  const j = jogador(ctx, dono);
  return fatia(ctx)
    .abertos.filter((c) => alcancaEntreposto(ctx, dono, c.entreposto))
    .map((c) => ({
      tipo: 'entregarContrato',
      alvos: { contrato: [c.id] },
      custo: c.pedido,
      pagavel: podePagar(ctx, j, c.pedido),
    }));
}

function validar(ctx: Contexto, c: Comando) {
  if (
    Object.keys(c).some((k) => !['tipo', 'jogador', 'contrato'].includes(k)) ||
    !Number.isSafeInteger(c.contrato) ||
    Number(c.contrato) < 0
  )
    return { codigo: 'comandoMalformado' };
  const legal = acoes(ctx, c.jogador).find((a) => a.alvos!.contrato!.includes(c.contrato!));
  if (!legal) return { codigo: 'acaoIndisponivel' };
  return legal.pagavel === false ? { codigo: 'recursosInsuficientes' } : null;
}

function entregar(ctx: Contexto, c: Comando): void {
  const contratos = fatia(ctx);
  const indice = contratos.abertos.findIndex((contrato) => contrato.id === c.contrato);
  const contrato = contratos.abertos[indice]!;
  const j = jogador(ctx, c.jogador);
  const ouro = pagar(ctx, j, contrato.pedido);
  j.recursos.ouro = (j.recursos.ouro ?? 0) + contrato.premio.ouro;
  contratos.jogadores[j.id]!.pontos += contrato.premio.pontos;
  contratos.jogadores[j.id]!.entregas++;
  contratos.entregouNoTurno = true;
  const substituto = novoContrato(ctx, contratos);
  contratos.abertos[indice] = substituto;
  ctx.emitir('contratoEntregue', { jogador: j.id, contrato, ouro, substituto });
  ctx.disparar('pontuar');
}

function envelhecer(ctx: Contexto): void {
  const contratos = fatia(ctx);
  const vencidos: Contrato[] = [];
  const substitutos: Contrato[] = [];
  contratos.abertos = contratos.abertos.map((contrato) => {
    contrato.prazo--;
    if (contrato.prazo > 0) return contrato;
    vencidos.push(contrato);
    const substituto = novoContrato(ctx, contratos);
    substitutos.push(substituto);
    return substituto;
  });
  ctx.emitir(
    'prazosContratosReduzidos',
    { prazos: contratos.abertos.map((c) => ({ contrato: c.id, prazo: c.prazo })) },
    'todos',
    undefined,
    null,
  );
  if (vencidos.length)
    ctx.emitir('contratosVencidos', { vencidos, substitutos }, 'todos', undefined, null);
}

const objeto = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const inteiro = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
function definicoesValidas(definicoes: DefinicoesClassico): boolean {
  const c: unknown = definicoes?.contratos;
  if (
    !objeto(c) ||
    !inteiro(c.abertos) ||
    c.abertos < 1 ||
    !inteiro(c.prazo) ||
    c.prazo < 1 ||
    c.entregasPorTurno !== 1
  )
    return false;
  if (
    typeof c.probabilidadeGrande !== 'number' ||
    !Number.isFinite(c.probabilidadeGrande) ||
    c.probabilidadeGrande < 0 ||
    c.probabilidadeGrande > 1
  )
    return false;
  return ['pequeno', 'grande'].every((k) => {
    const carga = c[k];
    if (
      !objeto(carga) ||
      !Array.isArray(carga.quantidades) ||
      !carga.quantidades.length ||
      carga.quantidades.length >= recursosBasicos.length ||
      !carga.quantidades.every((n) => inteiro(n) && n > 0)
    )
      return false;
    return objeto(carga.premio) && inteiro(carga.premio.pontos) && inteiro(carga.premio.ouro);
  });
}

export function criarModuloContratos(definicoes: DefinicoesClassico): Modulo {
  return {
    id: 'contratos',
    versao: 1,
    requer: ['pontuacao', 'comercio'],
    definicoes: definicoes.contratos,
    validarDefinicoes: definicoesValidas,
    estadoInicial: (ctx) => {
      const estado: EstadoContratos = {
        abertos: [],
        proximoId: 1,
        entregouNoTurno: false,
        jogadores: Object.fromEntries(
          ctx.estado.jogadores.map((j) => [j.id, { entregas: 0, pontos: 0 }]),
        ),
      };
      if (ctx.geografia.entrepostos.length) {
        while (estado.abertos.length < ctx.definicoes.contratos.abertos)
          estado.abertos.push(novoContrato(ctx, estado));
      }
      return estado;
    },
    comandos: { entregarContrato: { validar, executar: entregar } },
    ganchos: {
      aoEncerrarTurno: (ctx) => {
        fatia(ctx).entregouNoTurno = false;
      },
      aoFecharRodada: envelhecer,
    },
    consultas: { somarPontos: (ctx, dados) => fatia(ctx).jogadores[Number(dados.jogador)]!.pontos },
    acoesLegais: acoes,
    visao: (ctx) => fatia(ctx) as Json,
  };
}
