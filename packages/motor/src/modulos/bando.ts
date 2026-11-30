import type { DefinicoesClassico, FaceEvento, Recursos } from '@vivelas/conteudo';
import { sortear } from '../aleatorio.js';
import type { AcaoLegal, AtaqueBando, Comando, Contexto, EstadoBando, IdJogador, Json, Modulo, Sentinela } from '../tipos.js';
// Serviços de pagamento passam pelo mesmo barramento disponível a qualquer módulo.
const jogador = (ctx: Contexto, dono: IdJogador) => ctx.estado.jogadores.find(j => j.id === dono)!;
const podePagar = (ctx: Contexto, j: { id: IdJogador }, custo: Recursos): boolean =>
  ctx.consultar('podePagar', { jogador: j.id, custo }).some(resposta => resposta === true);
function pagar(ctx: Contexto, j: { id: IdJogador }, custo: Recursos): number {
  const pedido = { jogador: j.id, custo, ouro: 0 };
  ctx.disparar('pagarCusto', pedido);
  return pedido.ouro;
}

const fatia = (ctx: Contexto): EstadoBando => ctx.estado.modulos.bando!;
const sentinelasDe = (ctx: Contexto, dono: IdJogador): string[] =>
  Object.keys(ctx.geografia.vertices).filter(id => fatia(ctx).sentinelas[id]?.dono === dono);
const construcoesDe = (ctx: Contexto, dono: IdJogador, nivel: number): string[] =>
  Object.keys(ctx.geografia.vertices).filter(id => ctx.estado.construcoes[id]?.dono === dono && ctx.estado.construcoes[id]?.nivel === nivel);
const cidadesDe = (ctx: Contexto, dono: IdJogador): number =>
  Object.values(ctx.estado.construcoes).filter(c => c.dono === dono && c.nivel >= 2).length;
const pronta = (ctx: Contexto, s: Sentinela): boolean => s.ativa && s.turno !== ctx.estado.turno;
const pontosDoTerreno = (ctx: Contexto, id: string): number => ctx.geografia.vertices[id]!.terrenos.reduce((soma, terreno) => {
  const numero = ctx.geografia.terrenos[terreno]!.numero;
  return soma + (numero ? ctx.definicoes.bando.facesProducao - Math.abs(ctx.definicoes.bando.centroProducao - numero) : 0);
}, 0);

/** A travessia conserva a ordem geométrica das arestas, inclusive no desempate do recuo. */
function percorrerRede(ctx: Contexto, origem: string, dono: IdJogador, visitar: (id: string, rival: boolean) => void): void {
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
      const rival = (!!construcao && construcao.dono !== dono) || (!!sentinela && sentinela.dono !== dono);
      visitar(outro, rival);
      if (!rival) fila.push(outro);
    }
  }
}

export function destinosDaSentinela(ctx: Contexto, origem: string): string[] {
  const s = fatia(ctx).sentinelas[origem];
  if (!s) return [];
  const destinos: string[] = [];
  percorrerRede(ctx, origem, s.dono, (id, rival) => {
    const construcao = ctx.estado.construcoes[id];
    const outra = fatia(ctx).sentinelas[id];
    if (!rival && !construcao && !outra) destinos.push(id);
    else if (!construcao && outra && outra.dono !== s.dono && outra.nivel < s.nivel) destinos.push(id);
  });
  return destinos;
}

function cartaConcedida(ctx: Contexto, dono: IdJogador): boolean {
  const tipo = ctx.estado.modulos.cartas.baralho.pop();
  if (!tipo) return false;
  jogador(ctx, dono).cartas.push({ tipo, turno: ctx.estado.turno });
  ctx.emitir('cartaConcedida', { jogador: dono, carta: tipo, origem: 'bando' }, [dono], { jogador: dono, origem: 'bando' }, null);
  return true;
}

function ataque(ctx: Contexto): void {
  const b = fatia(ctx);
  const forca = Object.values(ctx.estado.construcoes).filter(c => c.nivel >= 2).length;
  const partes = ctx.estado.jogadores.map(j => sentinelasDe(ctx, j.id).reduce((soma, id) => {
    const s = b.sentinelas[id]!;
    return soma + (s.ativa ? s.nivel : 0);
  }, 0));
  const defesa = partes.reduce((soma, parte) => soma + parte, 0);
  const resultado: AtaqueBando = { turno: ctx.estado.turno, forca, defesa, partes, venceu: defesa >= forca, defensor: null, premiados: [], perdas: [] };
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
        for (let i = 0; i < ctx.definicoes.bando.cartasPorEmpate; i++) premiado = cartaConcedida(ctx, lider.id) || premiado;
        if (premiado) resultado.premiados.push(lider.id);
      }
    }
  } else {
    const expostos = ctx.estado.jogadores.filter(j => construcoesDe(ctx, j.id, 2).length > 0);
    const contribuicao = (dono: IdJogador): number => partes[ctx.estado.jogadores.findIndex(j => j.id === dono)]!;
    const menor = Math.min(...expostos.map(j => contribuicao(j.id)));
    for (const j of expostos.filter(j => contribuicao(j.id) === menor)) {
      const alvo = construcoesDe(ctx, j.id, 2).reduce((a, b) => pontosDoTerreno(ctx, b) < pontosDoTerreno(ctx, a) ? b : a);
      ctx.estado.construcoes[alvo]!.nivel = 1;
      resultado.perdas.push({ jogador: j.id, vertice: alvo });
    }
  }
  const desativadas = Object.keys(ctx.geografia.vertices).filter(id => b.sentinelas[id]?.ativa);
  for (const s of Object.values(b.sentinelas)) s.ativa = false;
  ctx.emitir('bandoAtacou', { resultado, desativadas }, 'todos', undefined, null);
}

function rolarEvento(ctx: Contexto): void {
  const b = fatia(ctx);
  const d = ctx.definicoes.bando;
  b.dado = d.facesEvento[Math.floor(sortear(ctx.estado.rng) * d.facesEvento.length)]!;
  ctx.emitir('dadoEventoRolado', { face: b.dado }, 'todos', undefined, null);
  if (b.dado !== 'bando') return;
  b.passo++;
  ctx.emitir('bandoAvancou', { passo: b.passo, limite: d.passos }, 'todos', undefined, null);
  if (b.passo >= d.passos) ataque(ctx);
}

function resolverSinal(ctx: Contexto): void {
  const b = fatia(ctx);
  const face = b.dado as FaceEvento | null;
  if (face && face !== 'bando') {
    const sinal = ctx.definicoes.bando.sinais[face];
    const vermelho = ctx.estado.modulos.producao.dados![0]!;
    const premiados: IdJogador[] = [];
    const sentinelasAtivadas: string[] = [];
    const atual = ctx.estado.jogadores.findIndex(j => j.id === ctx.estado.atual);
    for (let i = 0; i < ctx.estado.jogadores.length; i++) {
      const j = ctx.estado.jogadores[(atual + i) % ctx.estado.jogadores.length]!;
      if (!j.tecnologias.includes(sinal.tecnologia) || vermelho > cidadesDe(ctx, j.id) + ctx.definicoes.bando.margemSinal) continue;
      if (face === 'comercio') j.recursos.ouro = (j.recursos.ouro ?? 0) + sinal.premio;
      else if (face === 'ciencia') {
        let premiado = false;
        for (let n = 0; n < sinal.premio; n++) premiado = cartaConcedida(ctx, j.id) || premiado;
        if (!premiado) continue;
      } else {
        const paradas = sentinelasDe(ctx, j.id).filter(id => !b.sentinelas[id]!.ativa);
        if (!paradas.length) continue;
        for (let n = 0; n < sinal.premio && paradas.length; n++) {
          const alvo = paradas.reduce((a, outro) => b.sentinelas[outro]!.nivel > b.sentinelas[a]!.nivel ? outro : a);
          b.sentinelas[alvo]!.ativa = true;
          b.sentinelas[alvo]!.turno = ctx.estado.turno;
          sentinelasAtivadas.push(alvo);
          paradas.splice(paradas.indexOf(alvo), 1);
        }
      }
      premiados.push(j.id);
    }
    if (premiados.length) ctx.emitir('sinalResolvido', { face, vermelho, premiados, sentinelasAtivadas, premio: sinal.premio }, 'todos', undefined, null);
  }
  ctx.disparar('pontuar');
}

function acoes(ctx: Contexto, dono: IdJogador): AcaoLegal[] {
  if (ctx.estado.fase !== 'acoes' || ctx.estado.atual !== dono || !ctx.estado.modulos.bando) return [];
  const j = jogador(ctx, dono);
  const b = fatia(ctx);
  const d = ctx.definicoes.bando;
  const resultado: AcaoLegal[] = [];
  const adicionar = (tipo: string, vertice: string, custo?: Recursos): void => {
    const acao: AcaoLegal = { tipo, alvos: { vertice: [vertice] } };
    if (custo) { acao.custo = custo; acao.pagavel = podePagar(ctx, j, custo); }
    resultado.push(acao);
  };
  const sentinelas = sentinelasDe(ctx, dono);
  if (sentinelas.length < d.limites.sentinelas) {
    for (const v of Object.values(ctx.geografia.vertices)) {
      if (!ctx.estado.construcoes[v.id] && !b.sentinelas[v.id] && v.arestas.some(id => ctx.estado.ligacoes[id]?.dono === dono)) adicionar('recrutar', v.id, d.custos.sentinela);
    }
  }
  const teto = j.tecnologias.includes('abrigos') ? d.nivelMaximo : d.nivelMaximo - d.niveisPorPromocao;
  for (const id of sentinelas) {
    const s = b.sentinelas[id]!;
    if (!s.ativa) adicionar('ativar', id, d.custos.ativar);
    if (s.nivel < teto && s.promovida !== ctx.estado.turno) adicionar('promover', id, d.custos.promover);
    if (pronta(ctx, s)) {
      if (ctx.geografia.vertices[id]!.terrenos.includes(ctx.estado.modulos.cavalaria.terreno)) adicionar('expulsarCavalaria', id);
      const destinos = destinosDaSentinela(ctx, id);
      if (destinos.length) resultado.push({ tipo: 'moverSentinela', alvos: { origem: [id], destino: destinos } });
    }
  }
  if (construcoesDe(ctx, dono, 3).length < d.limites.bastioes) {
    for (const id of construcoesDe(ctx, dono, 2)) adicionar('fortificar', id, d.custos.bastiao);
  }
  return resultado;
}

function validar(ctx: Contexto, c: Comando) {
  const nomes = c.tipo === 'moverSentinela' ? ['origem', 'destino'] : ['vertice'];
  if (Object.keys(c).some(k => k !== 'tipo' && k !== 'jogador' && !nomes.includes(k)) || nomes.some(k => typeof c[k] !== 'string')) return { codigo: 'comandoMalformado' };
  const legal = acoes(ctx, c.jogador).find(a => a.tipo === c.tipo && Object.entries(a.alvos!).every(([k, valores]) => valores.includes(c[k]!)));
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
        if (refugio === null && !rival && !ctx.estado.construcoes[id] && !b.sentinelas[id]) refugio = id;
      });
      if (refugio !== null) b.sentinelas[refugio] = deslocada;
    }
    ctx.emitir('sentinelaMovida', { jogador: j.id, origem, destino, deslocada: deslocada?.dono ?? null, refugio });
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

const objeto = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const inteiroPositivo = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) > 0;
const custoValido = (x: unknown): boolean => objeto(x) && Object.entries(x).every(([r, n]) => ['pedra', 'barro', 'feno', 'madeira', 'ovelha', 'ouro'].includes(r) && inteiroPositivo(n));

function definicoesValidas(definicoes: DefinicoesClassico): boolean {
  const b: unknown = definicoes?.bando;
  if (!objeto(b) || !objeto(b.custos) || !objeto(b.limites) || !objeto(b.sinais)) return false;
  if (!['sentinela', 'ativar', 'promover', 'bastiao'].every(k => custoValido((b.custos as Record<string, unknown>)[k]))) return false;
  if (!['bastioes', 'sentinelas'].every(k => inteiroPositivo((b.limites as Record<string, unknown>)[k]))) return false;
  if (!['passos', 'nivelMaximo', 'nivelInicial', 'niveisPorPromocao', 'cartasPorEmpate', 'pontosDefensor', 'pontosBastiao', 'margemSinal', 'facesProducao', 'centroProducao'].every(k => inteiroPositivo(b[k]))) return false;
  if (!Array.isArray(b.facesEvento) || !b.facesEvento.length || !b.facesEvento.every(f => ['bando', 'comercio', 'ciencia', 'defesa'].includes(String(f)))) return false;
  return ['comercio', 'ciencia', 'defesa'].every(k => {
    const s = (b.sinais as Record<string, unknown>)[k];
    return objeto(s) && typeof s.tecnologia === 'string' && ['engenharia', 'abrigos', 'mercado', 'batedores'].includes(s.tecnologia) && inteiroPositivo(s.premio);
  });
}

export function criarModuloBando(definicoes: DefinicoesClassico): Modulo {
  return {
    id: 'bando', versao: 1, requer: ['cartas', 'cavalaria', 'pontuacao', 'comercio'], definicoes: definicoes.bando,
    validarDefinicoes: definicoesValidas,
    estadoInicial: ctx => ({ passo: 0, ataques: 0, dado: null, ultimo: null, sentinelas: {}, defesas: Object.fromEntries(ctx.estado.jogadores.map(j => [j.id, 0])) }),
    comandos: Object.fromEntries(['recrutar', 'ativar', 'promover', 'moverSentinela', 'expulsarCavalaria', 'fortificar'].map(tipo => [tipo, { validar, executar }])),
    ganchos: { aoRolarAntesProducao: rolarEvento, aposProduzir: resolverSinal },
    consultas: {
      ocupacaoVertice: (ctx, dados) => {
        const s = fatia(ctx).sentinelas[String(dados.vertice)];
        return { ocupado: !!s, rival: !!s && s.dono !== dados.jogador, proprio: !!s && s.dono === dados.jogador };
      },
      somarPontos: (ctx, dados) => (fatia(ctx).defesas[Number(dados.jogador)] ?? 0) * ctx.definicoes.bando.pontosDefensor + construcoesDe(ctx, Number(dados.jogador), 3).length * ctx.definicoes.bando.pontosBastiao,
    },
    acoesLegais: acoes,
    visao: ctx => fatia(ctx) as Json,
  };
}
