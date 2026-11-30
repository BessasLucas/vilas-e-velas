/**
 * Implementa Sentinelas e integra sinais e ataques do Bando à partida.
 * Possui avanço, dado, defesas e Sentinelas; escuta os ganchos antes e depois da produção.
 */
import type { DefinicoesClassico, Recursos } from '@vivelas/conteudo';
import type { AcaoLegal, Comando, Contexto, IdJogador, Json, Modulo } from '../tipos.js';
import {
  construcoesDe,
  fatia,
  jogador,
  pagar,
  percorrerRede,
  podePagar,
  pronta,
  sentinelasDe,
} from './bando-consultas.js';
import { resolverSinal, rolarEvento } from './bando-eventos.js';

export function destinosDaSentinela(ctx: Contexto, origem: string): string[] {
  const s = fatia(ctx).sentinelas[origem];
  if (!s) return [];
  const destinos: string[] = [];
  percorrerRede(ctx, origem, s.dono, (id, rival) => {
    const construcao = ctx.estado.construcoes[id];
    const outra = fatia(ctx).sentinelas[id];
    if (!rival && !construcao && !outra) destinos.push(id);
    else if (!construcao && outra && outra.dono !== s.dono && outra.nivel < s.nivel)
      destinos.push(id);
  });
  return destinos;
}

function acoes(ctx: Contexto, dono: IdJogador): AcaoLegal[] {
  if (ctx.estado.fase !== 'acoes' || ctx.estado.atual !== dono || !ctx.estado.modulos.bando)
    return [];
  const j = jogador(ctx, dono);
  const b = fatia(ctx);
  const d = ctx.definicoes.bando;
  const resultado: AcaoLegal[] = [];
  const adicionar = (tipo: string, vertice: string, custo?: Recursos): void => {
    const acao: AcaoLegal = { tipo, alvos: { vertice: [vertice] } };
    if (custo) {
      acao.custo = custo;
      acao.pagavel = podePagar(ctx, j, custo);
    }
    resultado.push(acao);
  };
  const sentinelas = sentinelasDe(ctx, dono);
  if (sentinelas.length < d.limites.sentinelas) {
    for (const v of Object.values(ctx.geografia.vertices)) {
      if (
        !ctx.estado.construcoes[v.id] &&
        !b.sentinelas[v.id] &&
        v.arestas.some((id) => ctx.estado.ligacoes[id]?.dono === dono)
      )
        adicionar('recrutar', v.id, d.custos.sentinela);
    }
  }
  const teto = j.tecnologias.includes('abrigos')
    ? d.nivelMaximo
    : d.nivelMaximo - d.niveisPorPromocao;
  for (const id of sentinelas) {
    const s = b.sentinelas[id]!;
    if (!s.ativa) adicionar('ativar', id, d.custos.ativar);
    if (s.nivel < teto && s.promovida !== ctx.estado.turno)
      adicionar('promover', id, d.custos.promover);
    if (pronta(ctx, s)) {
      if (ctx.geografia.vertices[id]!.terrenos.includes(ctx.estado.modulos.cavalaria.terreno))
        adicionar('expulsarCavalaria', id);
      const destinos = destinosDaSentinela(ctx, id);
      if (destinos.length)
        resultado.push({ tipo: 'moverSentinela', alvos: { origem: [id], destino: destinos } });
    }
  }
  if (construcoesDe(ctx, dono, 3).length < d.limites.bastioes) {
    for (const id of construcoesDe(ctx, dono, 2)) adicionar('fortificar', id, d.custos.bastiao);
  }
  return resultado;
}

function validar(ctx: Contexto, c: Comando) {
  const nomes = c.tipo === 'moverSentinela' ? ['origem', 'destino'] : ['vertice'];
  if (
    Object.keys(c).some((k) => k !== 'tipo' && k !== 'jogador' && !nomes.includes(k)) ||
    nomes.some((k) => typeof c[k] !== 'string')
  )
    return { codigo: 'comandoMalformado' };
  const legal = acoes(ctx, c.jogador).find(
    (a) =>
      a.tipo === c.tipo &&
      Object.entries(a.alvos!).every(([k, valores]) => valores.includes(c[k]!)),
  );
  if (!legal) return { codigo: 'acaoIndisponivel' };
  return legal.pagavel === false ? { codigo: 'recursosInsuficientes' } : null;
}

function executar(ctx: Contexto, c: Comando): void {
  const b = fatia(ctx);
  const d = ctx.definicoes.bando;
  const id = c.vertice as string;
  const j = jogador(ctx, c.jogador);
  if (c.tipo === 'recrutar') {
    const ouro = pagar(ctx, j, d.custos.sentinela);
    b.sentinelas[id] = { dono: j.id, nivel: d.nivelInicial, ativa: false, turno: 0, promovida: 0 };
    ctx.emitir('sentinelaRecrutada', { jogador: j.id, vertice: id, nivel: d.nivelInicial, ouro });
    ctx.disparar('pontuar');
  } else if (c.tipo === 'ativar') {
    const ouro = pagar(ctx, j, d.custos.ativar);
    const s = b.sentinelas[id]!;
    s.ativa = true;
    s.turno = ctx.estado.turno;
    ctx.emitir('sentinelaAtivada', { jogador: j.id, vertice: id, ouro });
  } else if (c.tipo === 'promover') {
    const ouro = pagar(ctx, j, d.custos.promover);
    const s = b.sentinelas[id]!;
    s.nivel += d.niveisPorPromocao;
    s.promovida = ctx.estado.turno;
    ctx.emitir('sentinelaPromovida', { jogador: j.id, vertice: id, nivel: s.nivel, ouro });
  } else if (c.tipo === 'moverSentinela') {
    const origem = c.origem as string;
    const destino = c.destino as string;
    const s = b.sentinelas[origem]!;
    const deslocada = b.sentinelas[destino];
    delete b.sentinelas[origem];
    b.sentinelas[destino] = s;
    s.ativa = false;
    let refugio: string | null = null;
    if (deslocada) {
      percorrerRede(ctx, destino, deslocada.dono, (id, rival) => {
        if (refugio === null && !rival && !ctx.estado.construcoes[id] && !b.sentinelas[id])
          refugio = id;
      });
      if (refugio !== null) b.sentinelas[refugio] = deslocada;
    }
    ctx.emitir('sentinelaMovida', {
      jogador: j.id,
      origem,
      destino,
      deslocada: deslocada?.dono ?? null,
      refugio,
    });
    ctx.disparar('pontuar');
  } else if (c.tipo === 'expulsarCavalaria') {
    b.sentinelas[id]!.ativa = false;
    ctx.estado.modulos.cavalaria.semRoubo = false;
    ctx.estado.fase = 'cavalaria';
    ctx.emitir('cavalariaExpulsa', { jogador: j.id, vertice: id });
  } else if (c.tipo === 'fortificar') {
    const ouro = pagar(ctx, j, d.custos.bastiao);
    ctx.estado.construcoes[id]!.nivel = 3;
    ctx.emitir('bastiaoErguido', { jogador: j.id, vertice: id, ouro });
    ctx.disparar('pontuar');
  }
}

const objeto = (x: unknown): x is Record<string, unknown> =>
  x !== null && typeof x === 'object' && !Array.isArray(x);
const inteiroPositivo = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
const custoValido = (x: unknown): boolean =>
  objeto(x) &&
  Object.entries(x).every(
    ([r, n]) =>
      ['pedra', 'barro', 'feno', 'madeira', 'ovelha', 'ouro'].includes(r) && inteiroPositivo(n),
  );

function definicoesValidas(definicoes: DefinicoesClassico): boolean {
  const b: unknown = definicoes?.bando;
  if (!objeto(b) || !objeto(b.custos) || !objeto(b.limites) || !objeto(b.sinais)) return false;
  if (
    !['sentinela', 'ativar', 'promover', 'bastiao'].every((k) =>
      custoValido((b.custos as Record<string, unknown>)[k]),
    )
  )
    return false;
  if (
    !['bastioes', 'sentinelas'].every((k) =>
      inteiroPositivo((b.limites as Record<string, unknown>)[k]),
    )
  )
    return false;
  if (
    ![
      'passos',
      'nivelMaximo',
      'nivelInicial',
      'niveisPorPromocao',
      'cartasPorEmpate',
      'pontosDefensor',
      'pontosBastiao',
      'margemSinal',
      'facesProducao',
      'centroProducao',
    ].every((k) => inteiroPositivo(b[k]))
  )
    return false;
  if (
    !Array.isArray(b.facesEvento) ||
    !b.facesEvento.length ||
    !b.facesEvento.every((f) => ['bando', 'comercio', 'ciencia', 'defesa'].includes(String(f)))
  )
    return false;
  return ['comercio', 'ciencia', 'defesa'].every((k) => {
    const s = (b.sinais as Record<string, unknown>)[k];
    return (
      objeto(s) &&
      typeof s.tecnologia === 'string' &&
      ['engenharia', 'abrigos', 'mercado', 'batedores'].includes(s.tecnologia) &&
      inteiroPositivo(s.premio)
    );
  });
}

export function criarModuloBando(definicoes: DefinicoesClassico): Modulo {
  return {
    id: 'bando',
    versao: 1,
    requer: ['cartas', 'cavalaria', 'pontuacao', 'comercio'],
    definicoes: definicoes.bando,
    validarDefinicoes: definicoesValidas,
    estadoInicial: (ctx) => ({
      passo: 0,
      ataques: 0,
      dado: null,
      ultimo: null,
      sentinelas: {},
      defesas: Object.fromEntries(ctx.estado.jogadores.map((j) => [j.id, 0])),
    }),
    comandos: Object.fromEntries(
      ['recrutar', 'ativar', 'promover', 'moverSentinela', 'expulsarCavalaria', 'fortificar'].map(
        (tipo) => [tipo, { validar, executar }],
      ),
    ),
    ganchos: { aoRolarAntesProducao: rolarEvento, aposProduzir: resolverSinal },
    consultas: {
      ocupacaoVertice: (ctx, dados) => {
        const s = fatia(ctx).sentinelas[String(dados.vertice)];
        return {
          ocupado: !!s,
          rival: !!s && s.dono !== dados.jogador,
          proprio: !!s && s.dono === dados.jogador,
        };
      },
      somarPontos: (ctx, dados) =>
        (fatia(ctx).defesas[Number(dados.jogador)] ?? 0) * ctx.definicoes.bando.pontosDefensor +
        construcoesDe(ctx, Number(dados.jogador), 3).length * ctx.definicoes.bando.pontosBastiao,
    },
    acoesLegais: acoes,
    visao: (ctx) => fatia(ctx) as Json,
  };
}
