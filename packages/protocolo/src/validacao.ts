import { estilosMapaV1 } from '@vivelas/conteudo';
import type { Json } from '@vivelas/motor';
import { CONFIG_SALA_PADRAO, MAX_BYTES_MENSAGEM, VERSAO_PROTOCOLO } from './tipos.js';
import type {
  ConfigSala,
  ErroProtocolo,
  MensagemCliente,
  MensagemServidor,
  PedidoAlterarNome,
  RespostaAlterarNome,
  RespostaCriarSala,
  RespostaEu,
  RespostaHistorico,
  RespostaSala,
  ResultadoValidacao,
} from './tipos.js';

type Registro = Record<string, unknown>;
type Teste = (valor: unknown) => boolean;
const registro = (v: unknown): v is Registro =>
  v !== null && typeof v === 'object' && !Array.isArray(v);
const inteiro = (v: unknown, minimo = 0): v is number =>
  Number.isSafeInteger(v) && (v as number) >= minimo;
const texto = (v: unknown, maximo = 128): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= maximo;
const booleano = (v: unknown): v is boolean => typeof v === 'boolean';
const numero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const lista = (v: unknown, teste: Teste): boolean =>
  Array.isArray(v) && v.every((item) => teste(item));
const dicionario = (v: unknown, teste: Teste): boolean =>
  registro(v) && Object.values(v).every((item) => teste(item));
const opcional = (v: Registro, k: string, teste: Teste): boolean =>
  !Object.hasOwn(v, k) || teste(v[k]);
const anulavel =
  (teste: Teste): Teste =>
  (v) =>
    v === null || teste(v);
const exato = (v: Registro, obrigatorios: string[], opcionais: string[] = []): boolean =>
  obrigatorios.every((k) => Object.hasOwn(v, k)) &&
  Object.keys(v).every((k) => obrigatorios.includes(k) || opcionais.includes(k));
const pertence =
  (opcoes: readonly string[]): Teste =>
  (v) =>
    typeof v === 'string' && opcoes.includes(v);
const falha = (codigo = 'mensagemMalformada'): { ok: false; erro: ErroProtocolo } => ({
  ok: false,
  erro: { codigo },
});
const sucesso = <T>(valor: T): ResultadoValidacao<T> => ({ ok: true, valor });

/** Aceita somente árvores JSON de dados, com limites para profundidade e custo. */
export function jsonValido(valor: unknown): valor is Json {
  let restantes = 300_000;
  const caminho = new Set<object>();
  function visitar(v: unknown, profundidade: number): boolean {
    if (--restantes < 0 || profundidade > 40) return false;
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return true;
    if (typeof v === 'number') return Number.isFinite(v);
    if (typeof v !== 'object' || caminho.has(v)) return false;
    const proto: unknown = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== Array.prototype && proto !== null) return false;
    caminho.add(v);
    const descritores = Object.getOwnPropertyDescriptors(v);
    const valido =
      Reflect.ownKeys(descritores).every((chave) => {
        if (typeof chave !== 'string') return false;
        if (Array.isArray(v) && chave === 'length') return true;
        const descritor = descritores[chave]!;
        return (
          descritor.enumerable && 'value' in descritor && visitar(descritor.value, profundidade + 1)
        );
      }) &&
      (!Array.isArray(v) || Object.keys(v).length === v.length);
    caminho.delete(v);
    return valido;
  }
  try {
    return visitar(valor, 0);
  } catch {
    return false;
  }
}

const jsonRegistro = (v: unknown): boolean => registro(v) && jsonValido(v);
const regras = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['id', 'versao', 'modulos'], ['opcoes']) &&
  texto(v.id) &&
  inteiro(v.versao, 1) &&
  lista(v.modulos, (x) => texto(x, 64)) &&
  opcional(v, 'opcoes', jsonRegistro);
const estiloMapa = pertence(Object.keys(estilosMapaV1));
const nivelBot = pertence(['facil', 'normal', 'dificil']);
const opcoesMapa = (v: unknown): boolean =>
  registro(v) &&
  exato(v, [], ['estilo', 'sementeMapa']) &&
  opcional(v, 'estilo', (x) => x === 'sorteado' || estiloMapa(x)) &&
  opcional(v, 'sementeMapa', (x) => inteiro(x) && x <= 0xffffffff);
const mapa = (v: unknown): boolean =>
  registro(v) && exato(v, ['id'], ['opcoes']) && texto(v.id) && opcional(v, 'opcoes', opcoesMapa);
const chavesRelogio = ['decisaoMs', 'trocaMs', 'descarteMs', 'pausaMs', 'abandonoMs', 'botMs'];
const relogio = (v: unknown): boolean =>
  registro(v) &&
  exato(v, chavesRelogio) &&
  chavesRelogio.every((k) => inteiro(v[k], 1)) &&
  (v.abandonoMs as number) > (v.pausaMs as number);
const configSala = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['regras', 'mapa', 'vagas', 'relogio']) &&
  regras(v.regras) &&
  mapa(v.mapa) &&
  inteiro(v.vagas, 1) &&
  relogio(v.relogio);

export function validarCriarSala(entrada: unknown): ResultadoValidacao<ConfigSala> {
  if (
    !jsonValido(entrada) ||
    !registro(entrada) ||
    !exato(entrada, [], ['regras', 'mapa', 'vagas', 'relogio'])
  )
    return falha('configuracaoInvalida');
  if (
    Object.hasOwn(entrada, 'relogio') &&
    (!registro(entrada.relogio) || !exato(entrada.relogio, [], chavesRelogio))
  )
    return falha('configuracaoInvalida');
  const valor = {
    ...structuredClone(CONFIG_SALA_PADRAO),
    ...entrada,
    relogio: { ...CONFIG_SALA_PADRAO.relogio, ...(entrada.relogio as Registro | undefined) },
  };
  return configSala(valor) ? sucesso(valor as ConfigSala) : falha('configuracaoInvalida');
}

export function validarNome(entrada: unknown): ResultadoValidacao<string> {
  if (typeof entrada !== 'string') return falha('nomeInvalido');
  const nome = entrada.normalize('NFC').trim().replace(/ +/g, ' ');
  return nome.length >= 1 &&
    nome.length <= 14 &&
    /^[\p{L}\p{M}\p{N} .'’-]+$/u.test(nome) &&
    /[\p{L}\p{N}]/u.test(nome)
    ? sucesso(nome)
    : falha('nomeInvalido');
}
export function validarAlterarNome(entrada: unknown): ResultadoValidacao<PedidoAlterarNome> {
  if (!jsonValido(entrada) || !registro(entrada) || !exato(entrada, ['nome']))
    return falha('nomeInvalido');
  const nome = validarNome(entrada.nome);
  return nome.ok ? sucesso({ nome: nome.valor }) : nome;
}

function envelope(entrada: unknown): ResultadoValidacao<Registro> {
  if (!jsonValido(entrada) || !registro(entrada)) return falha();
  if (entrada.v !== VERSAO_PROTOCOLO) return falha('versaoIncompativel');
  if (!texto(entrada.tipo, 64)) return falha();
  return sucesso(entrada);
}
function acaoSala(v: Registro): boolean {
  const base = ['v', 'tipo', 'acao'];
  switch (v.acao) {
    case 'entrar':
    case 'sair':
    case 'iniciar':
      return exato(v, base);
    case 'preencherBots':
      return exato(v, base, ['nivel']) && opcional(v, 'nivel', nivelBot);
    case 'configurarBot':
      return exato(v, [...base, 'assento', 'nivel']) && inteiro(v.assento) && nivelBot(v.nivel);
    case 'trocarAssento':
    case 'expulsar':
      return exato(v, [...base, 'assento']) && inteiro(v.assento);
    case 'trocarCor':
      return exato(v, [...base, 'cor']) && /^#[\da-fA-F]{6}$/.test(String(v.cor));
    case 'configurar':
      return exato(v, [...base, 'config']) && configSala(v.config);
    default:
      return false;
  }
}
export function validarMensagemCliente(entrada: unknown): ResultadoValidacao<MensagemCliente> {
  const validado = envelope(entrada);
  if (!validado.ok) return validado;
  const v = validado.valor;
  let valido = false;
  switch (v.tipo) {
    case 'ola':
      valido = exato(v, ['v', 'tipo', 'desde']) && inteiro(v.desde, -1);
      break;
    case 'sala':
      valido = acaoSala(v);
      break;
    case 'comando':
      valido =
        exato(v, ['v', 'tipo', 'id', 'comando']) &&
        typeof v.id === 'string' &&
        /^[a-zA-Z0-9_.:-]{1,128}$/.test(v.id) &&
        registro(v.comando) &&
        inteiro(v.comando.jogador) &&
        texto(v.comando.tipo, 64);
      break;
    case 'ping':
    case 'desistir':
      valido = exato(v, ['v', 'tipo']);
      break;
  }
  return valido ? sucesso(v as MensagemCliente) : falha();
}
/** O tamanho é medido em bytes UTF-8 antes de analisar JSON. Quadros binários são recusados. */
export function lerMensagemCliente(entrada: unknown): ResultadoValidacao<MensagemCliente> {
  if (typeof entrada !== 'string') return falha();
  if (new TextEncoder().encode(entrada).byteLength > MAX_BYTES_MENSAGEM)
    return falha('mensagemGrande');
  try {
    return validarMensagemCliente(JSON.parse(entrada) as unknown);
  } catch {
    return falha();
  }
}

const estadoSala = pertence(['sala', 'em_jogo', 'encerrada', 'abandonada']);
const nomePublico = (v: unknown): boolean => {
  const r = validarNome(v);
  return r.ok && r.valor === v;
};
const identificador = (v: unknown): boolean =>
  typeof v === 'string' && /^[0-9A-HJKMNP-TV-Z]{26}$/.test(v);
const codigo = (v: unknown): boolean =>
  typeof v === 'string' && /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/.test(v);
const usuario = (v: unknown): boolean =>
  registro(v) && exato(v, ['id', 'nome']) && identificador(v.id) && nomePublico(v.nome);
const assento = (v: unknown): boolean =>
  registro(v) &&
  exato(
    v,
    ['assento', 'usuario', 'nome', 'cor', 'brasao', 'bot', 'desistiu', 'faltas'],
    ['nivelBot'],
  ) &&
  inteiro(v.assento) &&
  anulavel(identificador)(v.usuario) &&
  nomePublico(v.nome) &&
  typeof v.cor === 'string' &&
  /^#[\da-fA-F]{6}$/.test(v.cor) &&
  texto(v.brasao) &&
  booleano(v.bot) &&
  opcional(v, 'nivelBot', nivelBot) &&
  booleano(v.desistiu) &&
  inteiro(v.faltas);
const sala = (v: unknown): boolean =>
  registro(v) &&
  exato(
    v,
    ['id', 'codigo', 'estado', 'anfitriao', 'config', 'assentos', 'pausada'],
    ['niveisBotDisponiveis'],
  ) &&
  identificador(v.id) &&
  codigo(v.codigo) &&
  estadoSala(v.estado) &&
  identificador(v.anfitriao) &&
  configSala(v.config) &&
  lista(v.assentos, assento) &&
  booleano(v.pausada) &&
  opcional(v, 'niveisBotDisponiveis', (x) => lista(x, nivelBot));
const resumo = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['id', 'codigo', 'estado', 'criadaEm', 'iniciadaEm', 'encerradaEm', 'vencedor']) &&
  identificador(v.id) &&
  codigo(v.codigo) &&
  estadoSala(v.estado) &&
  inteiro(v.criadaEm) &&
  anulavel(inteiro)(v.iniciadaEm) &&
  anulavel(inteiro)(v.encerradaEm) &&
  anulavel(identificador)(v.vencedor);
const prazo = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['jogador', 'tipo', 'venceEm']) &&
  inteiro(v.jogador) &&
  texto(v.tipo, 64) &&
  inteiro(v.venceEm);
const erro = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['codigo'], ['params']) &&
  texto(v.codigo) &&
  opcional(v, 'params', jsonRegistro);
const recurso = pertence(['pedra', 'barro', 'feno', 'madeira', 'ovelha', 'ouro']);
const recursos = (v: unknown): boolean =>
  registro(v) && Object.entries(v).every(([k, n]) => recurso(k) && inteiro(n));
const acaoLegal = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['tipo'], ['alvos', 'custo', 'pagavel', 'motivo', 'limites']) &&
  texto(v.tipo, 64) &&
  opcional(v, 'alvos', (x) => dicionario(x, (a) => lista(a, jsonValido))) &&
  opcional(v, 'custo', recursos) &&
  opcional(v, 'pagavel', booleano) &&
  opcional(v, 'motivo', texto) &&
  opcional(v, 'limites', jsonRegistro);
const evento = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['n', 'tipo', 'turno', 'autor', 'dados']) &&
  inteiro(v.n) &&
  texto(v.tipo, 64) &&
  inteiro(v.turno) &&
  anulavel(inteiro)(v.autor) &&
  jsonRegistro(v.dados);
const construcao = (v: unknown): boolean =>
  registro(v) && exato(v, ['dono', 'nivel']) && inteiro(v.dono) && inteiro(v.nivel, 1);
const ligacao = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['dono', 'peca'], ['turno']) &&
  anulavel(inteiro)(v.dono) &&
  anulavel(pertence(['rota', 'barco']))(v.peca) &&
  opcional(v, 'turno', inteiro);
const jogador = (v: unknown): boolean => registro(v) && inteiro(v.id) && booleano(v.bot);
const visao = (v: unknown): boolean =>
  registro(v) &&
  exato(v, [
    'versaoEsquema',
    'regras',
    'mapa',
    'fase',
    'atual',
    'turno',
    'vencedor',
    'construcoes',
    'ligacoes',
    'jogadores',
    'modulos',
  ]) &&
  inteiro(v.versaoEsquema, 1) &&
  regras(v.regras) &&
  mapa(v.mapa) &&
  pertence([
    'preparacao',
    'rolar',
    'descartar',
    'cavalaria',
    'roubar',
    'escolher',
    'acoes',
    'safra',
    'troca',
    'fim',
  ])(v.fase) &&
  inteiro(v.atual) &&
  inteiro(v.turno) &&
  anulavel(inteiro)(v.vencedor) &&
  dicionario(v.construcoes, construcao) &&
  dicionario(v.ligacoes, ligacao) &&
  lista(v.jogadores, jogador) &&
  jsonRegistro(v.modulos);
const coordenada = (v: Registro): boolean =>
  inteiro(v.id) &&
  numero(v.q) &&
  numero(v.r) &&
  numero(v.x) &&
  numero(v.y) &&
  lista(v.vertices, texto);
const terreno = (v: unknown): boolean =>
  registro(v) &&
  exato(v, [
    'id',
    'q',
    'r',
    'x',
    'y',
    'vertices',
    'ilha',
    'ilhota',
    'tipo',
    'numero',
    'vizinhos',
  ]) &&
  coordenada(v) &&
  inteiro(v.ilha) &&
  booleano(v.ilhota) &&
  pertence(['pedreira', 'barreiro', 'campina', 'floresta', 'pasto', 'garimpo', 'deserto'])(
    v.tipo,
  ) &&
  anulavel(inteiro)(v.numero) &&
  lista(v.vizinhos, inteiro);
const mar = (v: unknown): boolean =>
  registro(v) && exato(v, ['id', 'q', 'r', 'x', 'y', 'vertices']) && coordenada(v);
const vertice = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['id', 'x', 'y', 'terrenos', 'arestas', 'vizinhos', 'entreposto']) &&
  texto(v.id) &&
  numero(v.x) &&
  numero(v.y) &&
  lista(v.terrenos, inteiro) &&
  lista(v.arestas, texto) &&
  lista(v.vizinhos, texto) &&
  anulavel(recurso)(v.entreposto);
const aresta = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['id', 'a', 'b', 'terras', 'mar', 'terra', 'agua']) &&
  texto(v.id) &&
  texto(v.a) &&
  texto(v.b) &&
  inteiro(v.terras) &&
  anulavel(inteiro)(v.mar) &&
  booleano(v.terra) &&
  booleano(v.agua);
const entreposto = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['id', 'recurso', 'vertices', 'x', 'y']) &&
  inteiro(v.id) &&
  recurso(v.recurso) &&
  lista(v.vertices, texto) &&
  numero(v.x) &&
  numero(v.y);
const geografia = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['formato', 'terrenos', 'mares', 'vertices', 'arestas', 'entrepostos'], ['estilo']) &&
  texto(v.formato) &&
  opcional(v, 'estilo', estiloMapa) &&
  lista(v.terrenos, terreno) &&
  lista(v.mares, mar) &&
  dicionario(v.vertices, vertice) &&
  dicionario(v.arestas, aresta) &&
  lista(v.entrepostos, entreposto);
const presenca = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['assento', 'conectado', 'bot']) &&
  inteiro(v.assento) &&
  booleano(v.conectado) &&
  booleano(v.bot);
const resultadoJogador = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['assento', 'pontos', 'resultado']) &&
  inteiro(v.assento) &&
  inteiro(v.pontos) &&
  pertence(['vitoria', 'derrota', 'abandono'])(v.resultado);
const resultado = (v: unknown): boolean =>
  registro(v) &&
  exato(v, ['estado', 'vencedor', 'jogadores']) &&
  pertence(['encerrada', 'abandonada'])(v.estado) &&
  anulavel(inteiro)(v.vencedor) &&
  lista(v.jogadores, resultadoJogador);
const avancar = (v: Registro): boolean =>
  inteiro(v.n, -1) &&
  lista(v.eventos, evento) &&
  lista(v.acoes, acaoLegal) &&
  lista(v.prazos, prazo);

export function validarMensagemServidor(entrada: unknown): ResultadoValidacao<MensagemServidor> {
  const validado = envelope(entrada);
  if (!validado.ok) return validado;
  const v = validado.valor;
  let valido = false;
  switch (v.tipo) {
    case 'bemVindo':
      valido =
        exato(v, [
          'v',
          'tipo',
          'assento',
          'sala',
          'geografia',
          'visao',
          'acoes',
          'prazos',
          'n',
          'eventos',
        ]) &&
        anulavel(inteiro)(v.assento) &&
        sala(v.sala) &&
        anulavel(geografia)(v.geografia) &&
        anulavel(visao)(v.visao) &&
        (v.visao === null) === (v.geografia === null) &&
        avancar(v);
      break;
    case 'avanco':
      valido =
        exato(v, ['v', 'tipo', 'n', 'eventos', 'visao', 'acoes', 'prazos'], ['id']) &&
        visao(v.visao) &&
        avancar(v) &&
        opcional(v, 'id', texto);
      break;
    case 'sala':
      valido = exato(v, ['v', 'tipo', 'sala']) && sala(v.sala);
      break;
    case 'recusa':
      valido = exato(v, ['v', 'tipo', 'id', 'erro']) && anulavel(texto)(v.id) && erro(v.erro);
      break;
    case 'presenca':
      valido = exato(v, ['v', 'tipo', 'assentos']) && lista(v.assentos, presenca);
      break;
    case 'fim':
      valido = exato(v, ['v', 'tipo', 'resultado']) && resultado(v.resultado);
      break;
    case 'pong':
      valido = exato(v, ['v', 'tipo']);
      break;
  }
  return valido ? sucesso(v as MensagemServidor) : falha();
}

function validarResposta<T>(entrada: unknown, teste: Teste): ResultadoValidacao<T> {
  try {
    return jsonValido(entrada) && teste(entrada) ? sucesso(entrada as T) : falha();
  } catch {
    return falha();
  }
}
export const validarRespostaEu = (v: unknown): ResultadoValidacao<RespostaEu> =>
  validarResposta(
    v,
    (x) =>
      registro(x) &&
      exato(x, ['usuario', 'partidas']) &&
      usuario(x.usuario) &&
      lista(x.partidas, resumo),
  );
export const validarRespostaAlterarNome = (v: unknown): ResultadoValidacao<RespostaAlterarNome> =>
  validarResposta(v, (x) => registro(x) && exato(x, ['usuario']) && usuario(x.usuario));
export const validarRespostaCriarSala = (v: unknown): ResultadoValidacao<RespostaCriarSala> =>
  validarResposta(
    v,
    (x) => registro(x) && exato(x, ['id', 'codigo']) && identificador(x.id) && codigo(x.codigo),
  );
export const validarRespostaSala = (v: unknown): ResultadoValidacao<RespostaSala> =>
  validarResposta(v, sala);
export const validarRespostaHistorico = (v: unknown): ResultadoValidacao<RespostaHistorico> =>
  validarResposta(v, (x) => registro(x) && exato(x, ['partidas']) && lista(x.partidas, resumo));
export const validarRespostaErro = (v: unknown): ResultadoValidacao<ErroProtocolo> =>
  validarResposta(v, erro);
