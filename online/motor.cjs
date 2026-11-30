'use strict';

const Regras = require('../js/regras.js');
const Tabuleiro = require('../js/tabuleiro.js');

const semear = () => globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
const sorteioPrivado = () => semear() / 0x100000000;
const tabuleiros = new Map();

function formatoValido(formato) {
  return typeof formato === 'string' && Object.hasOwn(Regras.FORMATOS, formato);
}

function criarPartida(assentos, formato = 'medio') {
  if (!Array.isArray(assentos) || assentos.length < 2 || assentos.length > 4)
    throw new Error('São necessários de dois a quatro jogadores.');
  if (!formatoValido(formato)) throw new Error('Tamanho de mapa inválido.');
  const jogadores = Array.from(assentos, assento => {
    const nome = typeof assento?.nome === 'string' ? assento.nome.trim() : '';
    if (!/^[\p{L}\p{N}\p{M} .'’-]{1,14}$/u.test(nome) || assento.bot)
      throw new Error('Cada assento precisa de uma pessoa com nome de até 14 caracteres.');
    return {nome, bot: false};
  });
  const jogo = Regras.novoJogo({jogadores, mapa: formato, semente: semear()});
  // novoJogo usa o mesmo gerador para mapa e baralho local. Reembaralhar em segredo
  // aqui impede que a semente pública revele as cartas de uma sala online.
  Tabuleiro.embaralhar(jogo.baralho, sorteioPrivado);
  return compactar(jogo);
}

function compactar(jogo) {
  const {setores, mares, entrepostos, vertices, arestas, rng, ...estado} = jogo;
  estado.construcoes = Object.values(vertices)
    .filter(v => v.dono !== null || v.sentinela)
    .map(({id, dono, nivel, sentinela}) => ({id, dono, nivel, sentinela}));
  estado.ligacoes = Object.values(arestas)
    .filter(a => a.dono !== null || a.turno != null)
    .map(({id, dono, peca, turno}) => turno == null ? {id, dono, peca} : {id, dono, peca, turno});
  return estado;
}

// Os ids são estáveis. A geometria compartilhada é clonada antes de restaurar as peças.
function restaurar(estado) {
  // Salas criadas antes dos estilos de arquipélago não têm "estilo": valem como o gerador clássico.
  const estilo = estado.estilo || 'classico';
  const chave = estado.formato + ':' + estilo + ':' + estado.semente;
  if (!tabuleiros.has(chave)) {
    const base = Tabuleiro.criarTabuleiro(Tabuleiro.criarRng(estado.semente), estado.formato, estilo);
    for (const v of Object.values(base.vertices)) v.sentinela = null;
    if (tabuleiros.size === 8) tabuleiros.delete(tabuleiros.keys().next().value);
    tabuleiros.set(chave, base);
  }
  const tabuleiro = structuredClone(tabuleiros.get(chave));
  const {construcoes, ligacoes, ...jogo} = structuredClone(estado);
  for (const v of construcoes) Object.assign(tabuleiro.vertices[v.id], v);
  for (const a of ligacoes) Object.assign(tabuleiro.arestas[a.id], a);
  return Object.assign(jogo, tabuleiro, {rng: sorteioPrivado});
}

const registro = x => x != null && typeof x === 'object' &&
  (Object.getPrototypeOf(x) === Object.prototype || Object.getPrototypeOf(x) === null);
const inteiro = x => Number.isSafeInteger(x) && x >= 0;
const indice = (x, n) => inteiro(x) && x < n;
const vertice = (x, g) => typeof x === 'string' && x.length <= 24 && Object.hasOwn(g.vertices, x);
const aresta = (x, g) => typeof x === 'string' && x.length <= 50 && Object.hasOwn(g.arestas, x);
const setor = (x, g) => indice(x, g.setores.length);
const pessoa = (x, g) => indice(x, g.jogadores.length);
const peca = x => x === 'rota' || x === 'nave';
const basico = x => Regras.RECURSOS.includes(x);
const tec = x => typeof x === 'string' && Object.hasOwn(Regras.TECNOLOGIAS, x);
const mao = x => registro(x) && Object.entries(x).every(([chave, n]) => Regras.TODOS.includes(chave) && inteiro(n));
const pedido = (x) => mao(x) && Object.values(x).every(n => n <= 5);
const carta = (x, g) => indice(x, g.jogadores[g.atual].cartas.length);
const contrato = (x, g) => inteiro(x) && !!g.contratos?.abertos.some(c => c.id === x);

const comandos = Object.freeze({
  colocarPostoInicial: [vertice], colocarRotaInicial: [aresta, peca],
  rolar: [], descartar: [mao], moverTempestade: [setor], roubar: [pessoa], escolherRecurso: [basico],
  construirLigacao: [aresta, peca], moverBarco: [aresta, aresta], construirPosto: [vertice],
  evoluir: [vertice], pesquisar: [tec], trocarBanco: [basico, basico],
  proporTroca: [mao, pedido], responderTroca: [x => typeof x === 'boolean'],
  fecharTroca: [pessoa], cancelarTroca: [], comprarCarta: [], jogarCarta: [carta], ativarSetor: [setor],
  recrutar: [vertice], ativar: [vertice], promover: [vertice], moverSentinela: [vertice, vertice],
  expulsarTempestade: [vertice], fortificar: [vertice], entregarContrato: [contrato], encerrarTurno: [],
});

function verificarAssento(estado, assento) {
  if (!indice(assento, estado.jogadores.length)) throw new Error('Assento inválido.');
}

function aplicarAcao(estado, assento, acao) {
  verificarAssento(estado, assento);
  if (!registro(acao) || typeof acao.tipo !== 'string' || !Object.hasOwn(comandos, acao.tipo) ||
      !Array.isArray(acao.args) || Object.keys(acao).some(k => k !== 'tipo' && k !== 'args'))
    throw new Error('Comando desconhecido ou malformado.');
  const {tipo} = acao;
  const pessoal = tipo === 'descartar' || tipo === 'responderTroca';
  if (!pessoal && estado.atual !== assento) throw new Error('Aguarde a sua vez.');
  if (tipo === 'descartar' && (estado.fase !== 'descartar' || !estado.descartes[assento]))
    throw new Error('Você não tem descarte pendente.');
  if (tipo === 'responderTroca' && (estado.fase !== 'troca' || !estado.proposta || estado.proposta.de === assento))
    throw new Error('Você não tem uma proposta para responder.');
  const args = tipo === 'colocarRotaInicial' && acao.args.length === 1 ? [acao.args[0], 'rota'] : acao.args;
  const validadores = comandos[tipo];
  if (args.length !== validadores.length) throw new Error('Número de argumentos inválido.');
  const jogo = restaurar(estado);
  if (!validadores.every((validar, i) => validar(args[i], jogo))) throw new Error('Argumentos da jogada inválidos.');

  // No jogo de mesa a UI já restringe a fundação à ilha principal. Aqui o servidor
  // também verifica isso, pois colocarPostoInicial por si só aceita uma ilhota.
  if (tipo === 'colocarPostoInicial' && !Regras.verticesIniciais(jogo).includes(jogo.vertices[args[0]]))
    throw new Error('Escolha um ponto de fundação disponível nas ilhas habitáveis.');
  const aplicada = pessoal ? Regras[tipo](jogo, assento, ...args) : Regras[tipo](jogo, ...args);
  if (!aplicada) throw new Error('Essa jogada não está disponível nesta situação.');
  if (tipo === 'proporTroca') {
    // A recusa automática do modo local permitiria deduzir recursos ocultos pelas
    // respostas imediatas. Cada pessoa recebe a proposta e responde por si.
    jogo.proposta.respostas.fill(null);
  }
  return compactar(jogo);
}

// A projeção usa listas públicas explícitas para que novos campos privados do motor
// não apareçam no protocolo. O clone de restaurar também isola a visão do save.
const camposPublicos = [
  'semente', 'formato', 'setores', 'mares', 'vertices', 'arestas', 'entrepostos',
  'fase', 'etapa', 'ordemPreparacao', 'indicePreparacao', 'atual', 'turno', 'dados',
  'anomalia', 'donoRede', 'enxame', 'contratos', 'escolhasPendentes', 'descartes',
  'ultimoPosto', 'proposta', 'propostasNoTurno', 'cartaJogada', 'rotasGratis', 'naveMovida',
  'semRoubo', 'vencedor', 'registro', 'diario', 'eventos', 'ultimaProducao',
];
const camposDoRival = ['id','nome','bot','cor','tecnologias','defesas','entregas','pontosContratos',
  'ilhasNatais','pioneiro','pontos','maiorRede'];
const selecionar = (objeto, campos) => Object.fromEntries(campos.map(k => [k, objeto[k]]));

function visao(estado, assento) {
  verificarAssento(estado, assento);
  const jogo = restaurar(estado);
  const publico = selecionar(jogo, camposPublicos);
  publico.baralhoRestante = jogo.baralho.length;
  publico.cartasJogaveis = assento === jogo.atual ? jogo.jogadores[assento].cartas
    .flatMap((_, i) => Regras.cartaJogavel(jogo, i) ? [i] : []) : [];
  publico.jogadores = jogo.jogadores.map(j => {
    const dados = j.id === assento ? j : selecionar(j, camposDoRival);
    dados.totalRecursos = Regras.totalRecursos(j.recursos);
    dados.totalCartas = j.cartas.length;
    if (jogo.fase === 'fim') dados.pontosFinais = j.pontosTotais;
    return dados;
  });
  publico.alvosRoubo = assento === jogo.atual ? jogo.alvosRoubo : [];
  const roubo = jogo.ultimoRoubo;
  publico.ultimoRoubo = roubo && (roubo.de === assento || roubo.para === assento) ? roubo : null;
  return publico;
}

module.exports = {criarPartida, aplicarAcao, visao};
