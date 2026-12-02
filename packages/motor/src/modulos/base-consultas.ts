import { recursos, recursosBasicos } from '@vivelas/conteudo';
import type { PecaLigacao, Recurso, Recursos, Tecnologia } from '@vivelas/conteudo';
import type { AcaoLegal, Comando, Contexto, Erro, IdJogador, Jogador, Json } from '../tipos.js';
import type { Aresta, Vertice } from '../geografia.js';
import { sortear } from '../aleatorio.js';

/** Quem começa: o vencedor do sorteio da ordem (edição 3 em diante) ou o primeiro assento. */
export function primeiroJogador(ctx: Contexto): IdJogador {
  return ctx.estado.modulos.preparacao.sorteio?.primeiro ?? ctx.estado.jogadores[0]!.id;
}

/** A ordem em cobra segue a mesa a partir de quem começa. */
export function ordemPreparacao(ctx: Contexto): IdJogador[] {
  const assentos = ctx.estado.jogadores.map((j) => j.id);
  const inicio = Math.max(0, assentos.indexOf(primeiroJogador(ctx)));
  const ids = [...assentos.slice(inicio), ...assentos.slice(0, inicio)];
  const ordem: IdJogador[] = [];
  for (let rodada = 0; rodada < ctx.definicoes.base.preparacao.casas; rodada++)
    ordem.push(...(rodada % 2 === 0 ? ids : [...ids].reverse()));
  return ordem;
}
export const maoVazia = (): Record<Recurso, number> => ({
  pedra: 0,
  barro: 0,
  feno: 0,
  madeira: 0,
  ovelha: 0,
  ouro: 0,
});
export const totalRecursos = (mao: Recursos): number =>
  recursos.reduce((s, r) => s + (mao[r] ?? 0), 0);
export const jogador = (ctx: Contexto, id: IdJogador): Jogador =>
  ctx.estado.jogadores.find((j) => j.id === id)!;
export const atual = (ctx: Contexto): Jogador => jogador(ctx, ctx.estado.atual);
export const temTecnologia = (j: Jogador, tecnologia: Tecnologia): boolean =>
  j.tecnologias.includes(tecnologia);
export const temRecursos = (j: Jogador, mao: Recursos): boolean =>
  recursos.every((r) => (j.recursos[r] ?? 0) >= (mao[r] ?? 0));
export const somar = (mao: Recursos, recurso: Recurso, quantidade: number): void => {
  mao[recurso] = (mao[recurso] ?? 0) + quantidade;
};
export const faltaPara = (j: Jogador, custo: Recursos): number =>
  recursosBasicos.reduce((s, r) => s + Math.max(0, (custo[r] ?? 0) - (j.recursos[r] ?? 0)), 0);
export const podePagar = (ctx: Contexto, j: Jogador, custo: Recursos): boolean =>
  faltaPara(j, custo) <= Math.floor((j.recursos.ouro ?? 0) / ctx.definicoes.base.taxas.ouro);

/** Só altera o rascunho do comando; estatísticas escutam o pagamento pelo barramento. */
export function pagar(ctx: Contexto, j: Jogador, custo: Recursos): number {
  const pagos = maoVazia();
  for (const recurso of recursosBasicos) {
    const preco = custo[recurso] ?? 0;
    const usar = Math.min(preco, j.recursos[recurso] ?? 0);
    somar(j.recursos, recurso, -usar);
    pagos[recurso] = usar;
    pagos.ouro += (preco - usar) * ctx.definicoes.base.taxas.ouro;
  }
  somar(j.recursos, 'ouro', -pagos.ouro);
  ctx.disparar('aoPagar', { jogador: j.id, recursos: pagos });
  return pagos.ouro;
}

export function ocupacao(
  ctx: Contexto,
  vertice: string,
  dono: IdJogador,
): { ocupado: boolean; rival: boolean; proprio: boolean } {
  const respostas = ctx.consultar('ocupacaoVertice', { vertice, jogador: dono });
  return {
    ocupado: respostas.some(
      (r) => !!r && typeof r === 'object' && !Array.isArray(r) && r.ocupado === true,
    ),
    rival: respostas.some(
      (r) => !!r && typeof r === 'object' && !Array.isArray(r) && r.rival === true,
    ),
    proprio: respostas.some(
      (r) => !!r && typeof r === 'object' && !Array.isArray(r) && r.proprio === true,
    ),
  };
}
export function verticeLivre(ctx: Contexto, v: Vertice): boolean {
  return (
    !ctx.estado.construcoes[v.id] &&
    !ocupacao(ctx, v.id, ctx.estado.atual).ocupado &&
    v.terrenos.length > 0 &&
    v.vizinhos.every((id) => !ctx.estado.construcoes[id])
  );
}
export function verticesIniciais(ctx: Contexto): Vertice[] {
  return Object.values(ctx.geografia.vertices).filter(
    (v) =>
      verticeLivre(ctx, v) &&
      !ctx.geografia.terrenos[v.terrenos[0]!]!.ilhota &&
      v.terrenos.some((id) => ctx.geografia.terrenos[id]!.tipo !== 'deserto'),
  );
}
export const aceita = (a: Aresta, peca: PecaLigacao): boolean =>
  peca === 'barco' ? a.agua : a.terra;
export function arestasIniciais(ctx: Contexto, peca: PecaLigacao): Aresta[] {
  const id = ctx.estado.modulos.preparacao.ultimaCasa;
  const v = id === null ? null : ctx.geografia.vertices[id];
  return v
    ? v.arestas
        .map((a) => ctx.geografia.arestas[a]!)
        .filter((a) => ctx.estado.ligacoes[a.id]?.dono == null && aceita(a, peca))
    : [];
}
export function contarPecas(
  ctx: Contexto,
  id: IdJogador,
): { rotas: number; barcos: number; casas: number; cabecotes: number; bastioes: number } {
  const p = { rotas: 0, barcos: 0, casas: 0, cabecotes: 0, bastioes: 0 };
  for (const c of Object.values(ctx.estado.construcoes))
    if (c.dono === id) {
      if (c.nivel === 1) p.casas++;
      else if (c.nivel === 2) p.cabecotes++;
      else if (c.nivel === 3) p.bastioes++;
    }
  for (const l of Object.values(ctx.estado.ligacoes))
    if (l.dono === id) {
      if (l.peca === 'barco') p.barcos++;
      else p.rotas++;
    }
  return p;
}
export function arestaValida(
  ctx: Contexto,
  id: IdJogador,
  aresta: Aresta,
  peca: PecaLigacao,
  ignorar: string | null = null,
): boolean {
  if (
    (aresta.id !== ignorar && ctx.estado.ligacoes[aresta.id]?.dono != null) ||
    !aceita(aresta, peca)
  )
    return false;
  return [aresta.a, aresta.b].some((vid) => {
    const c = ctx.estado.construcoes[vid];
    if (c?.dono === id) return true;
    if (c || ocupacao(ctx, vid, id).rival) return false;
    return ctx.geografia.vertices[vid]!.arestas.some(
      (aid) =>
        aid !== aresta.id &&
        aid !== ignorar &&
        ctx.estado.ligacoes[aid]?.dono === id &&
        ctx.estado.ligacoes[aid]?.peca === peca,
    );
  });
}
export function arestasParaLigacao(ctx: Contexto, id: IdJogador, peca: PecaLigacao): Aresta[] {
  const contagem = contarPecas(ctx, id);
  const chave = peca === 'barco' ? 'barcos' : 'rotas';
  if (contagem[chave] >= ctx.definicoes.base.limites[chave]) return [];
  return Object.values(ctx.geografia.arestas).filter((a) => arestaValida(ctx, id, a, peca));
}
export function custoLigacao(ctx: Contexto, j: Jogador, peca: PecaLigacao): Recursos {
  if (ctx.estado.modulos.construcao.ligacoesGratis > 0) return {};
  return temTecnologia(j, 'engenharia')
    ? ctx.definicoes.base.custosEngenharia[peca]
    : ctx.definicoes.base.custos[peca];
}
export function verticesParaCasa(ctx: Contexto, id: IdJogador): Vertice[] {
  if (contarPecas(ctx, id).casas >= ctx.definicoes.base.limites.casas) return [];
  return Object.values(ctx.geografia.vertices).filter(
    (v) => verticeLivre(ctx, v) && v.arestas.some((a) => ctx.estado.ligacoes[a]?.dono === id),
  );
}
export function casasParaEvoluir(ctx: Contexto, id: IdJogador): Vertice[] {
  if (contarPecas(ctx, id).cabecotes >= ctx.definicoes.base.limites.cabecotes) return [];
  return Object.values(ctx.geografia.vertices).filter(
    (v) => ctx.estado.construcoes[v.id]?.dono === id && ctx.estado.construcoes[v.id]?.nivel === 1,
  );
}
/** Retirar a origem é um parâmetro da consulta: nenhuma peça é removida temporariamente. */
export function destinosDoBarco(ctx: Contexto, arestaId: string): Aresta[] {
  const a = ctx.geografia.arestas[arestaId];
  const l = ctx.estado.ligacoes[arestaId];
  if (!a || !l || l.peca !== 'barco' || l.dono === null || l.turno === ctx.estado.turno) return [];
  const dono = l.dono;
  const pontaSolta = [a.a, a.b].some(
    (id) =>
      ctx.estado.construcoes[id]?.dono !== dono &&
      !ctx.geografia.vertices[id]!.arestas.some(
        (outra) =>
          outra !== a.id &&
          ctx.estado.ligacoes[outra]?.dono === dono &&
          ctx.estado.ligacoes[outra]?.peca === 'barco',
      ),
  );
  const isolaria = [a.a, a.b].some(
    (id) =>
      ocupacao(ctx, id, dono).proprio &&
      !ctx.geografia.vertices[id]!.arestas.some(
        (outra) => outra !== a.id && ctx.estado.ligacoes[outra]?.dono === dono,
      ),
  );
  if (!pontaSolta || isolaria) return [];
  return Object.values(ctx.geografia.arestas).filter(
    (destino) => destino.id !== a.id && arestaValida(ctx, dono, destino, 'barco', a.id),
  );
}
export function ilhasOcupadas(ctx: Contexto, id: IdJogador): number[] {
  const ilhas = new Set<number>();
  for (const v of Object.values(ctx.geografia.vertices))
    if (ctx.estado.construcoes[v.id]?.dono === id) {
      ilhas.add(ctx.geografia.terrenos[v.terrenos[0]!]!.ilha);
    }
  return [...ilhas];
}
export function tamanhoRede(ctx: Contexto, id: IdJogador): number {
  const usadas = new Set<string>();
  let maior = 0;
  function andar(a: Aresta, vertice: string, comprimento: number): void {
    maior = Math.max(maior, comprimento);
    const c = ctx.estado.construcoes[vertice];
    if ((c && c.dono !== id) || ocupacao(ctx, vertice, id).rival) return;
    for (const aid of ctx.geografia.vertices[vertice]!.arestas) {
      const l = ctx.estado.ligacoes[aid];
      if (l?.dono !== id || usadas.has(aid)) continue;
      if (c?.dono !== id && l.peca !== ctx.estado.ligacoes[a.id]!.peca) continue;
      const outra = ctx.geografia.arestas[aid]!;
      usadas.add(aid);
      andar(outra, outra.a === vertice ? outra.b : outra.a, comprimento + 1);
      usadas.delete(aid);
    }
  }
  for (const a of Object.values(ctx.geografia.arestas))
    if (ctx.estado.ligacoes[a.id]?.dono === id) {
      usadas.add(a.id);
      andar(a, a.a, 1);
      andar(a, a.b, 1);
      usadas.delete(a.id);
    }
  return maior;
}
export function pontuacao(
  ctx: Contexto,
  id: IdJogador,
): { pontos: number; pontosTotais: number; pioneiro: number; maiorRede: number } {
  const j = jogador(ctx, id);
  const p = contarPecas(ctx, id);
  const d = ctx.definicoes.base.pontos;
  const pioneiro = ilhasOcupadas(ctx, id).filter((ilha) => !j.ilhasNatais.includes(ilha)).length;
  const adicionais = ctx
    .consultar('somarPontos', { jogador: id })
    .reduce<number>((s, x) => s + (typeof x === 'number' ? x : 0), 0);
  const pontos =
    p.casas * d.casa +
    p.cabecotes * d.cabecote +
    j.tecnologias.length * d.tecnologia +
    pioneiro * d.pioneiro +
    (ctx.estado.modulos.pontuacao.donoRede === id ? d.rede : 0) +
    adicionais;
  return {
    pontos,
    pontosTotais: pontos + j.cartas.filter((c) => c.tipo === 'reliquia').length * d.reliquia,
    pioneiro,
    maiorRede: tamanhoRede(ctx, id),
  };
}
export function taxaBanco(ctx: Contexto, j: Jogador, recurso: Recurso): number {
  const taxas = ctx.definicoes.base.taxas;
  if (
    ctx.geografia.entrepostos.some(
      (e) =>
        e.recurso === recurso && e.vertices.some((v) => ctx.estado.construcoes[v]?.dono === j.id),
    )
  )
    return taxas.entreposto;
  return temTecnologia(j, 'mercado') ? taxas.mercado : taxas.banco;
}
export const podeSerRoubado = (j: Jogador): boolean =>
  totalRecursos(j.recursos) > 0 && !temTecnologia(j, 'abrigos');
export function tirarRecurso(ctx: Contexto, vitima: Jogador): Recurso | null {
  const total = totalRecursos(vitima.recursos);
  if (!total) return null;
  let indice = Math.floor(sortear(ctx.estado.rng) * total);
  for (const r of recursos) {
    indice -= vitima.recursos[r] ?? 0;
    if (indice < 0) {
      somar(vitima.recursos, r, -1);
      return r;
    }
  }
  return null;
}
export function cartaJogavel(ctx: Contexto, indice: number): boolean {
  const j = atual(ctx),
    carta = j.cartas[indice];
  if (ctx.estado.fase !== 'acoes' || ctx.estado.modulos.cartas.cartaJogada || !carta) return false;
  if (ctx.definicoes.base.cartas[carta.tipo].passiva || carta.turno === ctx.estado.turno)
    return false;
  if (carta.tipo === 'mutirao')
    return (
      arestasParaLigacao(ctx, j.id, 'rota').length + arestasParaLigacao(ctx, j.id, 'barco').length >
      0
    );
  if (carta.tipo === 'pedagio')
    return ctx.estado.jogadores.some((p) => p.id !== j.id && podeSerRoubado(p));
  return true;
}
export const erroRegra = (): Erro => ({ codigo: 'acaoIndisponivel' });
export const erroFormato = (): Erro => ({ codigo: 'comandoMalformado' });
export const naVez = (ctx: Contexto, j: IdJogador, fase = 'acoes'): boolean =>
  ctx.estado.atual === j && ctx.estado.fase === fase;
export const camposExatos = (c: Comando, nomes: string[]): boolean =>
  Object.keys(c).every((k) => k === 'tipo' || k === 'jogador' || nomes.includes(k)) &&
  nomes.every((k) => Object.hasOwn(c, k));
export const maoValida = (valor: unknown): valor is Recursos =>
  !!valor &&
  typeof valor === 'object' &&
  !Array.isArray(valor) &&
  Object.entries(valor).every(
    ([r, n]) => recursos.includes(r as Recurso) && Number.isSafeInteger(n) && (n as number) >= 0,
  );
export function acaoComCusto(
  tipo: string,
  alvos: Record<string, Json[]>,
  custo: Recursos,
  ctx: Contexto,
  j: Jogador,
): AcaoLegal {
  return { tipo, alvos, custo: { ...custo }, pagavel: podePagar(ctx, j, custo) };
}
export function escolher<T>(ctx: Contexto, valores: T[]): T | null {
  return valores.length ? valores[Math.floor(sortear(ctx.estado.rng) * valores.length)]! : null;
}
