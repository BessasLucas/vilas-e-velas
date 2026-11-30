import { recursoPorTerreno, recursos, recursosBasicos } from '@vivelas/conteudo';
import type { DefinicoesClassico, PecaLigacao, Recurso, RecursoBasico, Recursos, Tecnologia, TipoCarta } from '@vivelas/conteudo';
import { embaralhar, sortear } from '../aleatorio.js';
import type { AcaoLegal, Comando, Contexto, IdJogador, Json, Modulo } from '../tipos.js';
import type { Terreno } from '../geografia.js';
import {
  acaoComCusto, arestasIniciais, arestasParaLigacao, atual, camposExatos, cartaJogavel,
  casasParaEvoluir, custoLigacao, destinosDoBarco, erroFormato, erroRegra, escolher,
  ilhasOcupadas, jogador, maoValida, maoVazia, naVez, ordemPreparacao, pagar, podePagar, podeSerRoubado,
  pontuacao, somar, tamanhoRede, taxaBanco, temRecursos, temTecnologia, tirarRecurso,
  totalRecursos, verticesIniciais, verticesParaCasa,
} from './base-consultas.js';

type Tratador = NonNullable<Modulo['comandos']>[string];
const inteiro = (x: Json | undefined): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
const texto = (x: Json | undefined): x is string => typeof x === 'string';
const pecaValida = (x: Json | undefined): x is PecaLigacao => x === 'rota' || x === 'barco';
const basico = (x: Json | undefined): boolean => typeof x === 'string' && recursosBasicos.includes(x as never);
function comando(campos: string[], formato: (c: Comando) => boolean, permitido: (ctx: Contexto, c: Comando) => boolean, executar: Tratador['executar']): Tratador {
  return { validar(ctx, c) {
    if (!camposExatos(c, campos) || !formato(c)) return erroFormato();
    return permitido(ctx, c) ? null : erroRegra();
  }, executar };
}
const semParametros = (ctx: Contexto, c: Comando): boolean => naVez(ctx, c.jogador);
const sempre = (): boolean => true;
const custoPago = (ctx: Contexto, c: Comando, custo: Recursos): boolean => naVez(ctx, c.jogador) && podePagar(ctx, jogador(ctx, c.jogador), custo);
const acaoVertice = (tipo: string, vertices: { id: string }[], custo: Recursos | null, ctx: Contexto, id: IdJogador): AcaoLegal[] => vertices.length ? [custo === null ? { tipo, alvos: { vertice: vertices.map(v => v.id) } } : acaoComCusto(tipo, { vertice: vertices.map(v => v.id) }, custo, ctx, jogador(ctx, id))] : [];
const jsonCopia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function validarBase(def: DefinicoesClassico): boolean {
  const b = def?.base;
  if (!b || !b.custos || !b.limites || !b.pontos || !b.taxas || !b.cartas || !b.tecnologias || !b.custosEngenharia || !b.producao || !b.preparacao || !b.dados) return false;
  const numeros = [b.redeMinima, b.limiteMao, b.divisorDescarte, b.pepita, b.mutirao, b.pedagioPorRival,
    b.escolhasBatedores, b.limitePedidoTroca, b.recursosPorRoubo, b.recursosPorEscolha, b.recebidosBanco,
    b.minimoTroca, b.cartasPorCompra, b.cartasPorTurno,
    b.limites.rotas, b.limites.barcos, b.limites.casas, b.limites.cabecotes,
    b.pontos.vitoria, b.pontos.rede, b.pontos.pioneiro, b.pontos.casa, b.pontos.cabecote, b.pontos.tecnologia, b.pontos.reliquia,
    b.taxas.ouro, b.taxas.banco, b.taxas.mercado, b.taxas.entreposto,
    b.producao.casa, b.producao.cabecote, b.producao.bastiao,
    b.preparacao.casas, b.preparacao.recursosPorTerreno, b.dados.quantidade, b.dados.faces, b.dados.cavalaria];
  return numeros.every(n => Number.isSafeInteger(n) && n > 0)
    && b.recursosPorRoubo === 1 && b.cartasPorCompra === 1 && b.cartasPorTurno === 1
    && ['rota', 'barco', 'casa', 'cabecote', 'carta'].every(k => maoValida(b.custos[k as keyof typeof b.custos]))
    && ['rota', 'barco'].every(k => maoValida(b.custosEngenharia[k as PecaLigacao]))
    && ['engenharia', 'abrigos', 'mercado', 'batedores'].every(k => maoValida(b.tecnologias[k as Tecnologia]?.custo))
    && ['safraExtra', 'ventoForte', 'pedagio', 'pepita', 'mutirao', 'reliquia'].every(k => {
      const carta = b.cartas[k as TipoCarta];
      return !!carta && Number.isSafeInteger(carta.quantidade) && carta.quantidade >= 0 && typeof carta.passiva === 'boolean';
    });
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
      if (terreno.id === ctx.estado.modulos.cavalaria.terreno && !temTecnologia(dono, 'abrigos')) continue;
      const nivel = construcao.nivel === 1 ? 'casa' : construcao.nivel === 2 ? 'cabecote' : 'bastiao';
      const quantidade = ctx.definicoes.base.producao[nivel];
      const indice = ctx.estado.jogadores.findIndex(j => j.id === dono.id);
      somar(ganhos[indice]!, recurso, quantidade);
      somar(dono.recursos, recurso, quantidade);
      ctx.disparar('aoProduzirRecurso', { jogador: dono.id, recurso, quantidade });
    }
  }
  ctx.emitir('recursosProduzidos', { terrenos: terrenos.map(t => t.id), ganhos }, 'todos', undefined, null);
  return ganhos;
}
function roubar(ctx: Contexto, vitimaId: IdJogador): void {
  const j = atual(ctx), vitima = jogador(ctx, vitimaId);
  const recurso = tirarRecurso(ctx, vitima)!;
  somar(j.recursos, recurso, ctx.definicoes.base.recursosPorRoubo);
  const c = ctx.estado.modulos.cavalaria;
  c.alvosRoubo = [];
  ctx.estado.fase = 'acoes';
  c.ultimoRoubo = { de: vitimaId, para: j.id, recurso };
  ctx.emitir('recursoRoubado', { ...c.ultimoRoubo }, [vitimaId, j.id], { de: vitimaId, para: j.id });
}
export function criarModulosBase(definicoes: DefinicoesClassico): Modulo[] {
  const base = (id: string, dados: Omit<Modulo, 'id' | 'versao' | 'definicoes' | 'validarDefinicoes'>): Modulo => ({ id, versao: 1, definicoes: definicoes.base, validarDefinicoes: validarBase, ...dados });
  const preparacao = base('preparacao', {
    estadoInicial: () => ({ etapa: 'casa', indice: 0, ultimaCasa: null }),
    ganchos: {
      aoPrimeiroComando(ctx) { ctx.emitir('preparacaoIniciada', { casas: ctx.definicoes.base.preparacao.casas, ordem: ordemPreparacao(ctx) }, 'todos', undefined, null); },
    },
    comandos: {
      colocarCasaInicial: comando(['vertice'], c => texto(c.vertice), (ctx, c) => naVez(ctx, c.jogador, 'preparacao') && ctx.estado.modulos.preparacao.etapa === 'casa' && verticesIniciais(ctx).some(v => v.id === c.vertice), (ctx, c) => {
        const id = c.vertice as string, v = ctx.geografia.vertices[id]!, j = atual(ctx), p = ctx.estado.modulos.preparacao;
        ctx.estado.construcoes[id] = { dono: j.id, nivel: 1 };
        p.ultimaCasa = id; p.etapa = 'ligacao';
        const ilha = ctx.geografia.terrenos[v.terrenos[0]!]!.ilha;
        if (!j.ilhasNatais.includes(ilha)) j.ilhasNatais.push(ilha);
        const ganhos = maoVazia();
        if (p.indice >= ctx.estado.jogadores.length) for (const tid of v.terrenos) {
          const recurso = recursoPorTerreno[ctx.geografia.terrenos[tid]!.tipo];
          if (recurso !== null) { somar(j.recursos, recurso, ctx.definicoes.base.preparacao.recursosPorTerreno); somar(ganhos, recurso, ctx.definicoes.base.preparacao.recursosPorTerreno); }
        }
        ctx.emitir('casaFundada', { jogador: j.id, vertice: id, preparacao: true, ganhos });
        ctx.disparar('pontuar');
      }),
      colocarLigacaoInicial: comando(['aresta', 'peca'], c => texto(c.aresta) && pecaValida(c.peca), (ctx, c) => naVez(ctx, c.jogador, 'preparacao') && ctx.estado.modulos.preparacao.etapa === 'ligacao' && arestasIniciais(ctx, c.peca as PecaLigacao).some(a => a.id === c.aresta), (ctx, c) => {
        const p = ctx.estado.modulos.preparacao, ordem = ordemPreparacao(ctx);
        ctx.estado.ligacoes[c.aresta as string] = { dono: c.jogador, peca: c.peca as PecaLigacao };
        ctx.emitir('ligacaoConstruida', { jogador: c.jogador, aresta: c.aresta as string, peca: c.peca as PecaLigacao, preparacao: true });
        p.indice++;
        if (p.indice >= ordem.length) {
          ctx.estado.fase = 'rolar'; ctx.estado.atual = ctx.estado.jogadores[0]!.id; ctx.estado.turno = 1; p.ultimaCasa = null;
          ctx.emitir('partidaIniciada', { jogador: ctx.estado.atual }, 'todos', undefined, null);
        } else { ctx.estado.atual = ordem[p.indice]!; p.etapa = 'casa'; }
        ctx.disparar('pontuar');
      }),
    },
    acoesLegais(ctx, id) {
      if (!naVez(ctx, id, 'preparacao')) return [];
      if (ctx.estado.modulos.preparacao.etapa === 'casa') return acaoVertice('colocarCasaInicial', verticesIniciais(ctx), null, ctx, id);
      return (['rota', 'barco'] as const).flatMap(peca => {
        const arestas = arestasIniciais(ctx, peca);
        return arestas.length ? [{ tipo: 'colocarLigacaoInicial', alvos: { aresta: arestas.map(a => a.id), peca: [peca] } }] : [];
      });
    },
    pendencias(ctx) { return ctx.estado.fase === 'preparacao' ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.modulos.preparacao.etapa }] : []; },
    acaoPadrao(ctx, id) {
      if (!naVez(ctx, id, 'preparacao')) return null;
      if (ctx.estado.modulos.preparacao.etapa === 'casa') { const v = escolher(ctx, verticesIniciais(ctx)); return v ? { tipo: 'colocarCasaInicial', jogador: id, vertice: v.id } : null; }
      const opcoes = (['rota', 'barco'] as const).flatMap(peca => arestasIniciais(ctx, peca).map(a => ({ peca, aresta: a.id })));
      const alvo = escolher(ctx, opcoes);
      return alvo ? { tipo: 'colocarLigacaoInicial', jogador: id, ...alvo } : null;
    },
    visao: ctx => ({ ...jsonCopia(ctx.estado.modulos.preparacao), ordem: ordemPreparacao(ctx) }),
  });
  const producao = base('producao', {
    estadoInicial: () => ({ dados: null, ultimaProducao: null }),
    comandos: {
      rolar: comando([], sempre, (ctx, c) => naVez(ctx, c.jogador, 'rolar'), ctx => {
        const d = ctx.definicoes.base.dados;
        const dados = Array.from({ length: d.quantidade }, () => 1 + Math.floor(sortear(ctx.estado.rng) * d.faces));
        ctx.estado.modulos.producao.dados = dados;
        const soma = dados.reduce((a, b) => a + b, 0);
        ctx.disparar('aoRolarAntesProducao', { dados, soma });
        const c = ctx.estado.modulos.cavalaria, j = atual(ctx);
        ctx.emitir('dadosRolados', { jogador: j.id, dados, soma });
        if (soma === d.cavalaria) {
          c.descartes = {};
          for (const p of ctx.estado.jogadores) if (totalRecursos(p.recursos) > ctx.definicoes.base.limiteMao) c.descartes[p.id] = Math.floor(totalRecursos(p.recursos) / ctx.definicoes.base.divisorDescarte);
          c.semRoubo = false;
          ctx.estado.fase = Object.keys(c.descartes).length ? 'descartar' : 'cavalaria';
          ctx.emitir('descartesExigidos', { descartes: { ...c.descartes } }, 'todos', undefined, null);
        } else {
          const ganhos = produzir(ctx, ctx.geografia.terrenos.filter(t => t.numero === soma));
          ctx.estado.modulos.producao.ultimaProducao = { turno: ctx.estado.turno, ganhos };
          const indice = ctx.estado.jogadores.findIndex(p => p.id === j.id);
          if (totalRecursos(ganhos[indice]!) === 0 && temTecnologia(j, 'batedores')) {
            c.escolhasPendentes = ctx.definicoes.base.escolhasBatedores; ctx.estado.fase = 'escolher';
            ctx.emitir('escolhaConcedida', { jogador: j.id, quantidade: c.escolhasPendentes }, 'todos', undefined, null);
          } else ctx.estado.fase = 'acoes';
        }
        ctx.disparar('aposProduzir', { dados, soma });
      }),
      encerrarTurno: comando([], sempre, semParametros, ctx => {
        const anterior = ctx.estado.atual;
        const indice = ctx.estado.jogadores.findIndex(j => j.id === anterior);
        ctx.estado.atual = ctx.estado.jogadores[(indice + 1) % ctx.estado.jogadores.length]!.id;
        ctx.estado.turno++; ctx.estado.modulos.producao.dados = null; ctx.estado.fase = 'rolar';
        ctx.disparar('aoEncerrarTurno', { jogador: anterior });
        if (ctx.estado.atual === ctx.estado.jogadores[0]!.id) ctx.disparar('aoFecharRodada');
        ctx.emitir('turnoEncerrado', { jogador: anterior, proximo: ctx.estado.atual });
        ctx.disparar('pontuar');
      }),
    },
    acoesLegais(ctx, id) { return naVez(ctx, id, 'rolar') ? [{ tipo: 'rolar' }] : naVez(ctx, id) ? [{ tipo: 'encerrarTurno' }] : []; },
    pendencias(ctx) { return ['rolar', 'acoes'].includes(ctx.estado.fase) ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.fase }] : []; },
    acaoPadrao(ctx, id) { return naVez(ctx, id, 'rolar') ? { jogador: id, tipo: 'rolar' } : naVez(ctx, id) ? { jogador: id, tipo: 'encerrarTurno' } : null; },
    visao: ctx => jsonCopia(ctx.estado.modulos.producao),
  });
  const cavalaria = base('cavalaria', {
    estadoInicial: ctx => ({ terreno: ctx.geografia.terrenos.find(t => t.tipo === 'deserto')!.id, descartes: {}, alvosRoubo: [], ultimoRoubo: null, semRoubo: false, escolhasPendentes: 0 }),
    comandos: {
      descartar: comando(['recursos'], c => maoValida(c.recursos), (ctx, c) => {
        const deve = ctx.estado.modulos.cavalaria.descartes[c.jogador];
        return ctx.estado.fase === 'descartar' && !!deve && totalRecursos(c.recursos as Recursos) === deve && temRecursos(jogador(ctx, c.jogador), c.recursos as Recursos);
      }, (ctx, c) => {
        const j = jogador(ctx, c.jogador), mao = c.recursos as Recursos, quantidade = totalRecursos(mao);
        for (const r of recursos) somar(j.recursos, r, -(mao[r] ?? 0));
        delete ctx.estado.modulos.cavalaria.descartes[j.id];
        ctx.emitir('recursosDescartados', { jogador: j.id, recursos: { ...mao }, quantidade }, [j.id], { jogador: j.id, quantidade });
        if (!Object.keys(ctx.estado.modulos.cavalaria.descartes).length) ctx.estado.fase = 'cavalaria';
      }),
      moverCavalaria: comando(['terreno'], c => inteiro(c.terreno), (ctx, c) => naVez(ctx, c.jogador, 'cavalaria') && !!ctx.geografia.terrenos[c.terreno as number] && c.terreno !== ctx.estado.modulos.cavalaria.terreno, (ctx, c) => {
        const terreno = ctx.geografia.terrenos[c.terreno as number]!, cav = ctx.estado.modulos.cavalaria, j = atual(ctx);
        cav.terreno = terreno.id;
        ctx.emitir('cavalariaMovida', { jogador: j.id, terreno: terreno.id });
        if (cav.semRoubo) { cav.semRoubo = false; ctx.estado.fase = 'acoes'; return; }
        const alvos = new Set<IdJogador>();
        for (const v of terreno.vertices) { const dono = ctx.estado.construcoes[v]?.dono; if (dono !== undefined && dono !== j.id && podeSerRoubado(jogador(ctx, dono))) alvos.add(dono); }
        cav.alvosRoubo = [...alvos];
        ctx.estado.fase = alvos.size ? 'roubar' : 'acoes';
        if (alvos.size === 1) roubar(ctx, cav.alvosRoubo[0]!);
      }),
      roubar: comando(['vitima'], c => inteiro(c.vitima), (ctx, c) => naVez(ctx, c.jogador, 'roubar') && ctx.estado.modulos.cavalaria.alvosRoubo.includes(c.vitima as number), (ctx, c) => roubar(ctx, c.vitima as number)),
      escolherRecurso: comando(['recurso'], c => basico(c.recurso), (ctx, c) => naVez(ctx, c.jogador, 'escolher'), (ctx, c) => {
        const j = atual(ctx), recurso = c.recurso as RecursoBasico;
        somar(j.recursos, recurso, ctx.definicoes.base.recursosPorEscolha); ctx.estado.modulos.cavalaria.escolhasPendentes--;
        ctx.emitir('recursoEscolhido', { jogador: j.id, recurso });
        if (ctx.estado.modulos.cavalaria.escolhasPendentes <= 0) ctx.estado.fase = 'acoes';
      }),
    },
    acoesLegais(ctx, id) {
      const c = ctx.estado.modulos.cavalaria;
      if (ctx.estado.fase === 'descartar' && c.descartes[id]) return [{ tipo: 'descartar', limites: { quantidade: c.descartes[id]!, maximos: { ...jogador(ctx, id).recursos }, parametros: ['recursos'] } }];
      if (naVez(ctx, id, 'cavalaria')) return [{ tipo: 'moverCavalaria', alvos: { terreno: ctx.geografia.terrenos.filter(t => t.id !== c.terreno).map(t => t.id) } }];
      if (naVez(ctx, id, 'roubar')) return [{ tipo: 'roubar', alvos: { vitima: [...c.alvosRoubo] } }];
      if (naVez(ctx, id, 'escolher')) return [{ tipo: 'escolherRecurso', alvos: { recurso: [...recursosBasicos] } }];
      return [];
    },
    pendencias(ctx) {
      if (ctx.estado.fase === 'descartar') return Object.keys(ctx.estado.modulos.cavalaria.descartes).map(id => ({ jogador: Number(id), tipo: 'descartar' }));
      return ['cavalaria', 'roubar', 'escolher'].includes(ctx.estado.fase) ? [{ jogador: ctx.estado.atual, tipo: ctx.estado.fase }] : [];
    },
    acaoPadrao(ctx, id) {
      const c = ctx.estado.modulos.cavalaria;
      if (ctx.estado.fase === 'descartar' && c.descartes[id]) {
        const mao = { ...jogador(ctx, id).recursos }, descarte = maoVazia();
        for (let i = 0; i < c.descartes[id]!; i++) {
          let n = Math.floor(sortear(ctx.estado.rng) * totalRecursos(mao));
          for (const r of recursos) { n -= mao[r] ?? 0; if (n < 0) { somar(mao, r, -1); somar(descarte, r, 1); break; } }
        }
        return { jogador: id, tipo: 'descartar', recursos: descarte };
      }
      if (naVez(ctx, id, 'cavalaria')) return { jogador: id, tipo: 'moverCavalaria', terreno: escolher(ctx, ctx.geografia.terrenos.filter(t => t.id !== c.terreno))!.id };
      if (naVez(ctx, id, 'roubar')) return { jogador: id, tipo: 'roubar', vitima: escolher(ctx, c.alvosRoubo)! };
      if (naVez(ctx, id, 'escolher')) return { jogador: id, tipo: 'escolherRecurso', recurso: escolher(ctx, recursosBasicos)! };
      return null;
    },
    visao(ctx, observador) {
      const c = ctx.estado.modulos.cavalaria, roubo = c.ultimoRoubo;
      return { terreno: c.terreno, descartes: { ...c.descartes }, semRoubo: c.semRoubo, escolhasPendentes: c.escolhasPendentes,
        alvosRoubo: observador === ctx.estado.atual ? [...c.alvosRoubo] : [],
        ultimoRoubo: roubo && (roubo.de === observador || roubo.para === observador) ? { ...roubo } : null };
    },
  });
  const construcao = base('construcao', {
    estadoInicial: () => ({ barcoMovido: false, ligacoesGratis: 0 }),
    ganchos: { aoEncerrarTurno(ctx) { ctx.estado.modulos.construcao.barcoMovido = false; ctx.estado.modulos.construcao.ligacoesGratis = 0; } },
    comandos: {
      construirLigacao: comando(['aresta', 'peca'], c => texto(c.aresta) && pecaValida(c.peca), (ctx, c) => custoPago(ctx, c, custoLigacao(ctx, jogador(ctx, c.jogador), c.peca as PecaLigacao)) && arestasParaLigacao(ctx, c.jogador, c.peca as PecaLigacao).some(a => a.id === c.aresta), (ctx, c) => {
        const j = atual(ctx), custo = custoLigacao(ctx, j, c.peca as PecaLigacao), gratis = ctx.estado.modulos.construcao.ligacoesGratis > 0;
        if (gratis) ctx.estado.modulos.construcao.ligacoesGratis--;
        const ouro = pagar(ctx, j, custo);
        ctx.estado.ligacoes[c.aresta as string] = { dono: j.id, peca: c.peca as PecaLigacao, turno: ctx.estado.turno };
        ctx.emitir('ligacaoConstruida', { jogador: j.id, aresta: c.aresta as string, peca: c.peca as PecaLigacao, preparacao: false, gratis, ouro });
        ctx.disparar('pontuar');
      }),
      moverBarco: comando(['origem', 'destino'], c => texto(c.origem) && texto(c.destino), (ctx, c) => naVez(ctx, c.jogador) && !ctx.estado.modulos.construcao.barcoMovido && ctx.estado.ligacoes[c.origem as string]?.dono === c.jogador && destinosDoBarco(ctx, c.origem as string).some(a => a.id === c.destino), (ctx, c) => {
        const origem = ctx.estado.ligacoes[c.origem as string]!;
        if (origem.turno === undefined) delete ctx.estado.ligacoes[c.origem as string];
        else { origem.dono = null; origem.peca = null; }
        ctx.estado.ligacoes[c.destino as string] = { dono: c.jogador, peca: 'barco', turno: ctx.estado.turno };
        ctx.estado.modulos.construcao.barcoMovido = true;
        ctx.emitir('barcoMovido', { jogador: c.jogador, origem: c.origem as string, destino: c.destino as string });
        ctx.disparar('pontuar');
      }),
      construirCasa: comando(['vertice'], c => texto(c.vertice), (ctx, c) => custoPago(ctx, c, ctx.definicoes.base.custos.casa) && verticesParaCasa(ctx, c.jogador).some(v => v.id === c.vertice), (ctx, c) => {
        const j = atual(ctx), id = c.vertice as string, v = ctx.geografia.vertices[id]!;
        const ouro = pagar(ctx, j, ctx.definicoes.base.custos.casa);
        const ilha = ctx.geografia.terrenos[v.terrenos[0]!]!.ilha;
        const pioneiro = !ilhasOcupadas(ctx, j.id).includes(ilha) && !j.ilhasNatais.includes(ilha);
        ctx.estado.construcoes[id] = { dono: j.id, nivel: 1 };
        ctx.emitir('casaFundada', { jogador: j.id, vertice: id, preparacao: false, ouro, pioneiro, ilha });
        ctx.disparar('pontuar');
      }),
      evoluir: comando(['vertice'], c => texto(c.vertice), (ctx, c) => custoPago(ctx, c, ctx.definicoes.base.custos.cabecote) && casasParaEvoluir(ctx, c.jogador).some(v => v.id === c.vertice), (ctx, c) => {
        const ouro = pagar(ctx, atual(ctx), ctx.definicoes.base.custos.cabecote);
        ctx.estado.construcoes[c.vertice as string]!.nivel = 2;
        ctx.emitir('cabecoteErguido', { jogador: c.jogador, vertice: c.vertice as string, ouro });
        ctx.disparar('pontuar');
      }),
    },
    acoesLegais(ctx, id) {
      if (!naVez(ctx, id)) return [];
      const j = jogador(ctx, id), acoes: AcaoLegal[] = [];
      for (const peca of ['rota', 'barco'] as const) {
        const arestas = arestasParaLigacao(ctx, id, peca);
        if (arestas.length) acoes.push(acaoComCusto('construirLigacao', { aresta: arestas.map(a => a.id), peca: [peca] }, custoLigacao(ctx, j, peca), ctx, j));
      }
      acoes.push(...acaoVertice('construirCasa', verticesParaCasa(ctx, id), ctx.definicoes.base.custos.casa, ctx, id));
      acoes.push(...acaoVertice('evoluir', casasParaEvoluir(ctx, id), ctx.definicoes.base.custos.cabecote, ctx, id));
      if (!ctx.estado.modulos.construcao.barcoMovido) for (const a of Object.values(ctx.geografia.arestas)) if (ctx.estado.ligacoes[a.id]?.dono === id) {
        const destinos = destinosDoBarco(ctx, a.id);
        if (destinos.length) acoes.push({ tipo: 'moverBarco', alvos: { origem: [a.id], destino: destinos.map(d => d.id) } });
      }
      return acoes;
    },
    visao: ctx => ({ ...ctx.estado.modulos.construcao }),
  });
  const comercio = base('comercio', {
    estadoInicial: () => ({ proposta: null, propostasNoTurno: 0 }),
    ganchos: {
      aoCriar(ctx) { for (const j of ctx.estado.jogadores) j.recursos = maoVazia(); },
      aoEncerrarTurno(ctx) { ctx.estado.modulos.comercio.propostasNoTurno = 0; },
      pagarCusto(ctx, dados) { dados.ouro = pagar(ctx, jogador(ctx, dados.jogador as number), dados.custo as Recursos); },
    },
    consultas: {
      podePagar(ctx, dados) { return podePagar(ctx, jogador(ctx, dados.jogador as number), dados.custo as Recursos); },
      visaoJogador(ctx, dados) {
        const j = jogador(ctx, dados.jogador as number);
        return dados.observador === j.id ? { recursos: { ...j.recursos }, totalRecursos: totalRecursos(j.recursos) } : { totalRecursos: totalRecursos(j.recursos) };
      },
    },
    comandos: {
      trocarBanco: comando(['dar', 'receber'], c => basico(c.dar) && basico(c.receber), (ctx, c) => naVez(ctx, c.jogador) && c.dar !== c.receber && (jogador(ctx, c.jogador).recursos[c.dar as Recurso] ?? 0) >= taxaBanco(ctx, jogador(ctx, c.jogador), c.dar as Recurso), (ctx, c) => {
        const j = atual(ctx), dar = c.dar as RecursoBasico, receber = c.receber as RecursoBasico, taxa = taxaBanco(ctx, j, dar);
        somar(j.recursos, dar, -taxa); somar(j.recursos, receber, ctx.definicoes.base.recebidosBanco);
        ctx.disparar('aoTrocarBanco', { jogador: j.id, recurso: dar, quantidade: taxa });
        ctx.emitir('trocaBancoRealizada', { jogador: j.id, dar, receber, taxa });
      }),
    },
    acoesLegais(ctx, id) {
      if (!naVez(ctx, id)) return [];
      const j = jogador(ctx, id);
      return recursosBasicos.map(dar => ({ tipo: 'trocarBanco', alvos: { dar: [dar], receber: recursosBasicos.filter(r => r !== dar) }, custo: { [dar]: taxaBanco(ctx, j, dar) }, pagavel: (j.recursos[dar] ?? 0) >= taxaBanco(ctx, j, dar), limites: { taxa: taxaBanco(ctx, j, dar) } }));
    },
    visao: ctx => jsonCopia(ctx.estado.modulos.comercio),
  });
  const trocas = base('trocas', {
    requer: ['comercio'], estadoInicial: () => ({}),
    comandos: {
      proporTroca: comando(['oferta', 'pedido'], c => maoValida(c.oferta) && maoValida(c.pedido), (ctx, c) => {
        const oferta = c.oferta as Recursos, pedido = c.pedido as Recursos;
        return naVez(ctx, c.jogador) && totalRecursos(oferta) >= ctx.definicoes.base.minimoTroca && totalRecursos(pedido) >= ctx.definicoes.base.minimoTroca
          && recursos.every(r => !(oferta[r] && pedido[r]) && (pedido[r] ?? 0) <= ctx.definicoes.base.limitePedidoTroca) && temRecursos(jogador(ctx, c.jogador), oferta);
      }, (ctx, c) => {
        const limpar = (mao: Recursos): Recursos => Object.fromEntries(recursos.filter(r => (mao[r] ?? 0) > 0).map(r => [r, mao[r]!])) as Recursos;
        const oferta = limpar(c.oferta as Recursos), pedido = limpar(c.pedido as Recursos);
        ctx.estado.modulos.comercio.proposta = { de: c.jogador, oferta, pedido, respostas: Object.fromEntries(ctx.estado.jogadores.map(j => [j.id, null])) };
        ctx.estado.modulos.comercio.propostasNoTurno++; ctx.estado.fase = 'troca';
        ctx.emitir('trocaProposta', { jogador: c.jogador, oferta: { ...oferta }, pedido: { ...pedido } });
      }),
      responderTroca: comando(['aceita'], c => typeof c.aceita === 'boolean', (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta;
        return ctx.estado.fase === 'troca' && !!p && p.de !== c.jogador && (!c.aceita || temRecursos(jogador(ctx, c.jogador), p.pedido));
      }, (ctx, c) => {
        ctx.estado.modulos.comercio.proposta!.respostas[c.jogador] = c.aceita as boolean;
        ctx.emitir('trocaRespondida', { jogador: c.jogador, aceita: c.aceita as boolean });
      }),
      fecharTroca: comando(['parceiro'], c => inteiro(c.parceiro), (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta, rival = ctx.estado.jogadores.find(j => j.id === c.parceiro);
        return naVez(ctx, c.jogador, 'troca') && !!p && !!rival && p.respostas[rival.id] === true && temRecursos(jogador(ctx, p.de), p.oferta) && temRecursos(rival, p.pedido);
      }, (ctx, c) => {
        const p = ctx.estado.modulos.comercio.proposta!, j = atual(ctx), rival = jogador(ctx, c.parceiro as number);
        for (const r of recursos) { const diferenca = (p.pedido[r] ?? 0) - (p.oferta[r] ?? 0); somar(j.recursos, r, diferenca); somar(rival.recursos, r, -diferenca); }
        ctx.emitir('trocaConcluida', { jogador: j.id, parceiro: rival.id, oferta: { ...p.oferta }, pedido: { ...p.pedido } });
        ctx.estado.modulos.comercio.proposta = null; ctx.estado.fase = 'acoes';
      }),
      cancelarTroca: comando([], sempre, (ctx, c) => naVez(ctx, c.jogador, 'troca'), (ctx, c) => {
        ctx.estado.modulos.comercio.proposta = null; ctx.estado.fase = 'acoes'; ctx.emitir('trocaCancelada', { jogador: c.jogador });
      }),
    },
    acoesLegais(ctx, id) {
      const j = jogador(ctx, id), p = ctx.estado.modulos.comercio.proposta;
      if (naVez(ctx, id)) return totalRecursos(j.recursos) ? [{ tipo: 'proporTroca', limites: { ofertaMaxima: { ...j.recursos }, pedidoMaximo: ctx.definicoes.base.limitePedidoTroca, recursos: [...recursos], minimoPorMao: ctx.definicoes.base.minimoTroca, semSobreposicao: true, parametros: ['oferta', 'pedido'] } }] : [];
      if (ctx.estado.fase !== 'troca' || !p) return [];
      if (p.de !== id) return [{ tipo: 'responderTroca', alvos: { aceita: temRecursos(j, p.pedido) ? [false, true] : [false] } }];
      const acoes: AcaoLegal[] = [{ tipo: 'cancelarTroca' }];
      const parceiros = ctx.estado.jogadores.filter(r => p.respostas[r.id] === true && temRecursos(r, p.pedido) && temRecursos(j, p.oferta)).map(r => r.id);
      if (parceiros.length) acoes.push({ tipo: 'fecharTroca', alvos: { parceiro: parceiros } });
      return acoes;
    },
    pendencias(ctx) {
      const p = ctx.estado.modulos.comercio.proposta;
      if (ctx.estado.fase !== 'troca' || !p) return [];
      return [{ jogador: p.de, tipo: 'troca' }, ...ctx.estado.jogadores.filter(j => j.id !== p.de && p.respostas[j.id] === null).map(j => ({ jogador: j.id, tipo: 'responderTroca' }))];
    },
    acaoPadrao(ctx, id) {
      const p = ctx.estado.modulos.comercio.proposta;
      if (ctx.estado.fase !== 'troca' || !p) return null;
      return id === p.de ? { jogador: id, tipo: 'cancelarTroca' } : p.respostas[id] === null ? { jogador: id, tipo: 'responderTroca', aceita: false } : null;
    },
    visao: () => ({}),
  });
  const cartas = base('cartas', {
    estadoInicial(ctx) {
      const baralho: TipoCarta[] = [];
      for (const [tipo, carta] of Object.entries(ctx.definicoes.base.cartas)) for (let i = 0; i < carta.quantidade; i++) baralho.push(tipo as TipoCarta);
      embaralhar(baralho, ctx.estado.rng);
      return { baralho, cartaJogada: false };
    },
    ganchos: { aoEncerrarTurno(ctx) { ctx.estado.modulos.cartas.cartaJogada = false; } },
    comandos: {
      comprarCarta: comando([], sempre, (ctx, c) => custoPago(ctx, c, ctx.definicoes.base.custos.carta) && ctx.estado.modulos.cartas.baralho.length > 0, (ctx, c) => {
        const j = atual(ctx), ouro = pagar(ctx, j, ctx.definicoes.base.custos.carta), tipo = ctx.estado.modulos.cartas.baralho.pop()!;
        j.cartas.push({ tipo, turno: ctx.estado.turno });
        ctx.emitir('cartaComprada', { jogador: j.id, carta: tipo, ouro }, [c.jogador], { jogador: j.id, ouro });
        ctx.disparar('pontuar');
      }),
      jogarCarta: comando(['carta'], c => inteiro(c.carta), (ctx, c) => naVez(ctx, c.jogador) && cartaJogavel(ctx, c.carta as number), (ctx, c) => {
        const j = atual(ctx), carta = j.cartas.splice(c.carta as number, 1)[0]!;
        ctx.estado.modulos.cartas.cartaJogada = true;
        ctx.emitir('cartaJogada', { jogador: j.id, carta: carta.tipo });
        switch (carta.tipo) {
          case 'safraExtra': ctx.estado.fase = 'safra'; break;
          case 'ventoForte': ctx.estado.modulos.cavalaria.semRoubo = true; ctx.estado.fase = 'cavalaria'; break;
          case 'pedagio': {
            const alvos: number[] = [];
            for (const rival of ctx.estado.jogadores) if (rival.id !== j.id && podeSerRoubado(rival)) {
              for (let i = 0; i < ctx.definicoes.base.pedagioPorRival; i++) {
                const recurso = tirarRecurso(ctx, rival);
                if (recurso === null) break;
                somar(j.recursos, recurso, 1);
                ctx.emitir('pedagioCobrado', { de: rival.id, para: j.id, recurso }, [rival.id, j.id], { de: rival.id, para: j.id });
              }
              alvos.push(rival.id);
            }
            ctx.emitir('pedagioConcluido', { jogador: j.id, alvos });
            break;
          }
          case 'pepita': somar(j.recursos, 'ouro', ctx.definicoes.base.pepita); ctx.emitir('ouroRecebido', { jogador: j.id, quantidade: ctx.definicoes.base.pepita, origem: 'pepita' }); break;
          case 'mutirao': ctx.estado.modulos.construcao.ligacoesGratis = ctx.definicoes.base.mutirao; ctx.emitir('ligacoesConcedidas', { jogador: j.id, quantidade: ctx.definicoes.base.mutirao }); break;
        }
      }),
      ativarTerreno: comando(['terreno'], c => inteiro(c.terreno), (ctx, c) => naVez(ctx, c.jogador, 'safra') && !!ctx.geografia.terrenos[c.terreno as number] && ctx.geografia.terrenos[c.terreno as number]!.tipo !== 'deserto', (ctx, c) => {
        const terreno = ctx.geografia.terrenos[c.terreno as number]!;
        const ganhos = produzir(ctx, [terreno]); ctx.emitir('safraRealizada', { jogador: c.jogador, terreno: terreno.id, ganhos }); ctx.estado.fase = 'acoes';
      }),
    },
    acoesLegais(ctx, id) {
      if (naVez(ctx, id, 'safra')) return [{ tipo: 'ativarTerreno', alvos: { terreno: ctx.geografia.terrenos.filter(t => t.tipo !== 'deserto').map(t => t.id) } }];
      if (!naVez(ctx, id)) return [];
      const j = jogador(ctx, id), acoes: AcaoLegal[] = [];
      if (ctx.estado.modulos.cartas.baralho.length) acoes.push(acaoComCusto('comprarCarta', {}, ctx.definicoes.base.custos.carta, ctx, j));
      const jogaveis = j.cartas.flatMap((_, i) => cartaJogavel(ctx, i) ? [i] : []);
      if (jogaveis.length) acoes.push({ tipo: 'jogarCarta', alvos: { carta: jogaveis } });
      return acoes;
    },
    pendencias: ctx => ctx.estado.fase === 'safra' ? [{ jogador: ctx.estado.atual, tipo: 'safra' }] : [],
    acaoPadrao(ctx, id) { return naVez(ctx, id, 'safra') ? { jogador: id, tipo: 'ativarTerreno', terreno: escolher(ctx, ctx.geografia.terrenos.filter(t => t.tipo !== 'deserto'))!.id } : null; },
    visao: ctx => ({ baralhoRestante: ctx.estado.modulos.cartas.baralho.length, cartaJogada: ctx.estado.modulos.cartas.cartaJogada }),
    consultas: { visaoJogador(ctx, dados) { const j = jogador(ctx, dados.jogador as number); return dados.observador === j.id ? { cartas: jsonCopia(j.cartas), totalCartas: j.cartas.length } : { totalCartas: j.cartas.length }; } },
  });
  const tecnologias = base('tecnologias', {
    estadoInicial: () => ({}),
    comandos: {
      pesquisar: comando(['tecnologia'], c => texto(c.tecnologia), (ctx, c) => {
        const tec = c.tecnologia as Tecnologia, definicao = Object.hasOwn(ctx.definicoes.base.tecnologias, tec) ? ctx.definicoes.base.tecnologias[tec] : null;
        return !!definicao && custoPago(ctx, c, definicao.custo) && !temTecnologia(jogador(ctx, c.jogador), tec);
      }, (ctx, c) => {
        const tec = c.tecnologia as Tecnologia, j = atual(ctx), ouro = pagar(ctx, j, ctx.definicoes.base.tecnologias[tec].custo);
        j.tecnologias.push(tec); ctx.emitir('tecnologiaPesquisada', { jogador: j.id, tecnologia: tec, ouro }); ctx.disparar('pontuar');
      }),
    },
    acoesLegais(ctx, id) {
      if (!naVez(ctx, id)) return [];
      const j = jogador(ctx, id);
      return (Object.keys(ctx.definicoes.base.tecnologias) as Tecnologia[]).filter(tec => !temTecnologia(j, tec)).map(tecnologia => acaoComCusto('pesquisar', { tecnologia: [tecnologia] }, ctx.definicoes.base.tecnologias[tecnologia].custo, ctx, j));
    },
    consultas: { visaoJogador(ctx, dados) { return { tecnologias: [...jogador(ctx, dados.jogador as number).tecnologias] }; } },
    visao: () => ({}),
  });
  const pontos = base('pontuacao', {
    estadoInicial: () => ({ donoRede: null }),
    ganchos: { pontuar(ctx) {
      const redes = ctx.estado.jogadores.map(j => ({ id: j.id, tamanho: tamanhoRede(ctx, j.id) }));
      const melhor = Math.max(...redes.map(r => r.tamanho)), antigo = ctx.estado.modulos.pontuacao.donoRede;
      let dono: IdJogador | null = null;
      if (melhor >= ctx.definicoes.base.redeMinima) {
        if (antigo !== null && redes.some(r => r.id === antigo && r.tamanho === melhor)) dono = antigo;
        else { const lideres = redes.filter(r => r.tamanho === melhor); if (lideres.length === 1) dono = lideres[0]!.id; }
      }
      if (dono !== antigo) { ctx.estado.modulos.pontuacao.donoRede = dono; ctx.emitir('tituloRedeAlterado', { anterior: antigo, jogador: dono, pontos: ctx.definicoes.base.pontos.rede }, 'todos', undefined, null); }
      if (ctx.estado.fase !== 'preparacao' && ctx.estado.fase !== 'fim') {
        const total = pontuacao(ctx, ctx.estado.atual).pontosTotais;
        if (total >= ctx.definicoes.base.pontos.vitoria) { ctx.estado.fase = 'fim'; ctx.estado.vencedor = ctx.estado.atual; ctx.emitir('partidaVencida', { jogador: ctx.estado.atual, pontos: total }, 'todos', undefined, null); }
      }
    } },
    consultas: { visaoJogador(ctx, dados) {
      const id = dados.jogador as number, p = pontuacao(ctx, id);
      const visivel: Record<string, Json> = { pontos: p.pontos, pioneiro: p.pioneiro, maiorRede: p.maiorRede, ilhasNatais: [...jogador(ctx, id).ilhasNatais] };
      if (ctx.estado.fase === 'fim') visivel.pontosFinais = p.pontosTotais;
      else if (dados.observador === id) visivel.pontosTotais = p.pontosTotais;
      return visivel;
    } },
    visao: ctx => ({ ...ctx.estado.modulos.pontuacao }),
  });
  const estatisticas = base('estatisticas', {
    estadoInicial: ctx => ({ jogadores: Object.fromEntries(ctx.estado.jogadores.map(j => [j.id, { produzido: maoVazia(), gasto: maoVazia(), despejado: maoVazia() }])) }),
    ganchos: {
      aoPagar(ctx, dados) { const mao = dados.recursos as Recursos, contagem = ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.gasto; for (const r of recursos) somar(contagem, r, mao[r] ?? 0); },
      aoProduzirRecurso(ctx, dados) { somar(ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.produzido, dados.recurso as Recurso, dados.quantidade as number); },
      aoTrocarBanco(ctx, dados) { somar(ctx.estado.modulos.estatisticas.jogadores[dados.jogador as number]!.despejado, dados.recurso as Recurso, dados.quantidade as number); },
    },
    visao(ctx, observador) { return observador !== null && ctx.estado.modulos.estatisticas.jogadores[observador] ? { jogadores: { [observador]: jsonCopia(ctx.estado.modulos.estatisticas.jogadores[observador]!) } } : { jogadores: {} }; },
  });
  estatisticas.definicoes = definicoes.estatisticas;
  estatisticas.validarDefinicoes = d => !!d?.estatisticas && Array.isArray(d.estatisticas.contadores) && ['produzido', 'gasto', 'despejado'].every(c => d.estatisticas.contadores.includes(c as never));
  return [preparacao, producao, cavalaria, construcao, comercio, trocas, cartas, tecnologias, pontos, estatisticas];
}
