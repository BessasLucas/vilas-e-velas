import type { ConjuntoRegras } from '@vivelas/conteudo';
import { resolverMapa, resolverRegras } from '@vivelas/conteudo';
import { criarRng } from './aleatorio.js';
import { gerarGeografia, compactarGeografia, restaurarGeografia } from './geografia.js';
import { resolverEstiloPartida } from './geografia-estilos.js';
import { criarModulosBase } from './modulos/base/index.js';
import { criarModuloBando } from './modulos/bando.js';
import { criarModuloContratos } from './modulos/contratos.js';
import type {
  AcaoLegal,
  Comando,
  ConfigPartida,
  Contexto,
  Estado,
  Evento,
  EventoVisivel,
  IdJogador,
  Json,
  Modulo,
  Pendencia,
  Resultado,
  Sementes,
  Visao,
} from './tipos.js';

/** Cópia de dados JSON; não depende de serialização nem transporta protótipos. */
export function copiar<T>(valor: T): T {
  if (typeof valor === 'number' && Object.is(valor, -0)) return 0 as T;
  if (Array.isArray(valor)) return valor.map(copiar) as T;
  if (valor !== null && typeof valor === 'object') {
    return Object.fromEntries(
      Object.entries(valor).map(([chave, dado]) => [chave, copiar(dado)]),
    ) as T;
  }
  return valor;
}
function registro(valor: unknown): valor is Record<string, unknown> {
  return (
    valor !== null &&
    typeof valor === 'object' &&
    !Array.isArray(valor) &&
    (Object.getPrototypeOf(valor) === Object.prototype || Object.getPrototypeOf(valor) === null)
  );
}
export function jsonValido(valor: unknown, vistos = new Set<unknown>(), profundidade = 0): boolean {
  if (profundidade > 20) return false;
  if (valor === null || typeof valor === 'string' || typeof valor === 'boolean') return true;
  if (typeof valor === 'number') return Number.isFinite(valor);
  if (!(Array.isArray(valor) || registro(valor)) || vistos.has(valor)) return false;
  if (Object.getOwnPropertySymbols(valor).length) return false;
  if (
    Array.isArray(valor) &&
    (Object.keys(valor).length !== valor.length ||
      Object.keys(valor).some((k, i) => k !== String(i)))
  )
    return false;
  vistos.add(valor);
  const descritores = Object.getOwnPropertyDescriptors(valor);
  const valido = Object.entries(descritores).every(([chave, d]) => {
    if (Array.isArray(valor) && chave === 'length') return true;
    return (
      Object.hasOwn(d, 'value') && d.enumerable && jsonValido(d.value, vistos, profundidade + 1)
    );
  });
  vistos.delete(valor);
  return valido;
}

export function resolverModulos(
  regras: Estado['regras'],
  conjunto = resolverRegras(regras),
): Modulo[] {
  const disponiveis = [
    ...criarModulosBase(conjunto.definicoes),
    criarModuloBando(conjunto.definicoes),
    criarModuloContratos(conjunto.definicoes),
  ];
  return regras.modulos.map((id) => {
    const modulo = disponiveis.find((m) => m.id === id);
    if (!modulo) throw new Error(`moduloDesconhecido:${id}`);
    if (modulo.requer?.some((requerido) => !regras.modulos.includes(requerido)))
      throw new Error(`dependenciaDeModuloAusente:${id}`);
    if (!modulo.validarDefinicoes(conjunto.definicoes))
      throw new Error(`definicoesInvalidas:${id}`);
    return modulo;
  });
}

/** O contexto é efêmero. Nenhum resultado depende de cache ou objeto global mutável. */
export function criarContexto(
  estado: Estado,
  eventos: Evento[] = [],
  autor: IdJogador | null = null,
  conjunto: ConjuntoRegras = resolverRegras(estado.regras),
  modulos: Modulo[] = resolverModulos(estado.regras, conjunto),
): Contexto {
  const contexto: Contexto = {
    estado,
    geografia: restaurarGeografia(estado.geografia, resolverMapa(estado.mapa)),
    definicoes: conjunto.definicoes,
    emitir(tipo, dados, visivel = 'todos', publico, autorEvento = autor) {
      // O método genérico confere o par tipo/dados em cada produtor. Na montagem
      // da união o compilador perde essa correlação, preservada por esta asserção.
      const evento = {
        n: estado.proximoEvento++,
        tipo,
        turno: estado.turno,
        autor: autorEvento,
        dados: copiar(dados),
        visivel: copiar(visivel),
        ...(publico === undefined ? {} : { publico: copiar(publico) }),
      } as Evento;
      eventos.push(evento);
    },
    disparar(gancho, dados = {}) {
      for (const modulo of modulos) modulo.ganchos?.[gancho]?.(contexto, dados);
    },
    consultar(consulta, dados = {}) {
      return modulos.flatMap((modulo) => {
        const consultar = modulo.consultas?.[consulta];
        return consultar ? [consultar(contexto, dados)] : [];
      });
    },
  };
  return contexto;
}

function validarConfiguracao(
  config: ConfigPartida,
  sementes: Sementes,
): { conjunto: ConjuntoRegras; ids: number[]; habilitados: Set<string> } {
  if (
    !registro(config) ||
    !jsonValido(config) ||
    !registro(config.regras) ||
    !registro(config.mapa) ||
    typeof config.regras.id !== 'string' ||
    !Number.isSafeInteger(config.regras.versao) ||
    config.regras.versao < 1 ||
    typeof config.mapa.id !== 'string' ||
    !Array.isArray(config.jogadores) ||
    !Array.isArray(config.regras.modulos) ||
    config.regras.modulos.some((m) => typeof m !== 'string') ||
    (config.regras.opcoes !== undefined && !registro(config.regras.opcoes)) ||
    (config.mapa.opcoes !== undefined && !registro(config.mapa.opcoes)) ||
    config.jogadores.some(
      (j) => !registro(j) || (j.bot !== undefined && typeof j.bot !== 'boolean'),
    )
  )
    throw new Error('configuracaoInvalida');
  if (
    !registro(sementes) ||
    ![sementes.mapa, sementes.jogo].every((s) => Number.isInteger(s) && s >= 0 && s <= 0xffffffff)
  )
    throw new Error('sementesInvalidas');
  const conjunto = resolverRegras(config.regras);
  resolverMapa(config.mapa);
  if (
    config.jogadores.length < conjunto.minJogadores ||
    config.jogadores.length > conjunto.maxJogadores
  )
    throw new Error('quantidadeJogadoresInvalida');
  const ids = config.jogadores.map((j) => j.id);
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 0) || new Set(ids).size !== ids.length)
    throw new Error('jogadoresInvalidos');
  const habilitados = new Set([...conjunto.modulos, ...config.regras.modulos]);
  if (
    [...habilitados].some(
      (id) => !conjunto.modulos.includes(id) && !conjunto.expansoes.includes(id),
    )
  )
    throw new Error('moduloDesconhecido');
  return { conjunto, ids, habilitados };
}

export function criarPartida(config: ConfigPartida, sementes: Sementes): Estado {
  const { conjunto, ids, habilitados } = validarConfiguracao(config, sementes);
  const estilo = resolverEstiloPartida(
    config.mapa.opcoes?.estilo,
    config.regras.versao,
    sementes.mapa,
  );
  const regras = {
    ...copiar(config.regras),
    modulos: [...conjunto.modulos, ...conjunto.expansoes.filter((id) => habilitados.has(id))],
  };
  const estado: Estado = {
    versaoEsquema: 3,
    regras,
    mapa: { ...copiar(config.mapa), opcoes: { ...copiar(config.mapa.opcoes ?? {}), estilo } },
    sementeMapa: sementes.mapa >>> 0,
    geografia: compactarGeografia(
      gerarGeografia(
        resolverMapa(config.mapa),
        sementes.mapa,
        estilo,
        conjunto.definicoes.base.qualidadeMapa,
      ),
    ),
    rng: criarRng(sementes.jogo),
    jogadores: config.jogadores.map((j) => ({
      id: j.id + 0,
      bot: j.bot ?? false,
      recursos: {},
      tecnologias: [],
      cartas: [],
      ilhasNatais: [],
    })),
    construcoes: {},
    ligacoes: {},
    fase: 'preparacao',
    atual: ids[0]! + 0,
    turno: 0,
    vencedor: null,
    proximoEvento: 0,
    modulos: {} as Estado['modulos'],
  };
  const modulos = resolverModulos(regras, conjunto);
  const contexto = criarContexto(estado, [], null, conjunto, modulos);
  for (const modulo of modulos) estado.modulos[modulo.id] = modulo.estadoInicial?.(contexto) ?? {};
  contexto.disparar('aoCriar');
  return estado;
}

function executar(estado: Estado, comando: Comando, eventos: Evento[]): Resultado {
  const conjunto = resolverRegras(estado.regras),
    modulos = resolverModulos(estado.regras, conjunto);
  const contexto = criarContexto(estado, eventos, comando.jogador, conjunto, modulos);
  if (comando.tipo === 'padrao') {
    if (Object.keys(comando).some((c) => c !== 'tipo' && c !== 'jogador'))
      return { ok: false, erro: { codigo: 'comandoMalformado' } };
    const pendente = modulos
      .flatMap((m) => m.pendencias?.(contexto) ?? [])
      .some((p) => p.jogador === comando.jogador);
    if (!pendente) return { ok: false, erro: { codigo: 'semPendencia' } };
    const escolhido = modulos
      .map((m) => m.acaoPadrao?.(contexto, comando.jogador) ?? null)
      .find((c) => c !== null);
    if (!escolhido || escolhido.tipo === 'padrao')
      return { ok: false, erro: { codigo: 'semAcaoPadrao' } };
    comando = escolhido;
  }
  const tratadores = modulos.flatMap((m) =>
    Object.hasOwn(m.comandos ?? {}, comando.tipo) ? [m.comandos![comando.tipo]!] : [],
  );
  if (tratadores.length !== 1) return { ok: false, erro: { codigo: 'comandoDesconhecido' } };
  const tratador = tratadores[0]!;
  const erro = tratador.validar(contexto, comando);
  if (erro) return { ok: false, erro };
  if (estado.proximoEvento === 0) contexto.disparar('aoPrimeiroComando');
  tratador.executar(contexto, comando);
  return { ok: true, estado, eventos };
}

export function aplicar(estado: Estado, comando: Comando): Resultado {
  // A fronteira rejeita objetos não JSON antes de qualquer acesso específico de comando.
  let normalizado: Comando;
  try {
    if (!registro(comando) || !jsonValido(comando))
      return { ok: false, erro: { codigo: 'comandoMalformado' } };
    normalizado = copiar(comando);
    // Um Proxy também pode apresentar descritores e valores diferentes. Somente
    // a cópia de dados validada segue para o módulo, nunca o objeto da entrada.
    if (
      !jsonValido(normalizado) ||
      typeof normalizado.tipo !== 'string' ||
      !Number.isSafeInteger(normalizado.jogador) ||
      !estado.jogadores.some((j) => j.id === normalizado.jogador)
    ) {
      return { ok: false, erro: { codigo: 'comandoMalformado' } };
    }
  } catch {
    return { ok: false, erro: { codigo: 'comandoMalformado' } };
  }
  return executar(copiar(estado), normalizado, []);
}

export function pendencias(estado: Estado): Pendencia[] {
  if (estado.fase === 'fim') return [];
  const conjunto = resolverRegras(estado.regras),
    modulos = resolverModulos(estado.regras, conjunto);
  const contexto = criarContexto(estado, [], null, conjunto, modulos);
  return copiar(modulos.flatMap((m) => m.pendencias?.(contexto) ?? []));
}
export function acaoPadrao(estado: Estado, jogador: IdJogador): Comando | null {
  // A intenção é resolvida em aplicar: a consulta nunca gasta sorteios do estado.
  return pendencias(estado).some((p) => p.jogador === jogador) ? { tipo: 'padrao', jogador } : null;
}
export function acoesLegais(estado: Estado, jogador: IdJogador): AcaoLegal[] {
  if (estado.fase === 'fim' || !estado.jogadores.some((j) => j.id === jogador)) return [];
  const conjunto = resolverRegras(estado.regras),
    modulos = resolverModulos(estado.regras, conjunto);
  const contexto = criarContexto(estado, [], null, conjunto, modulos);
  const acoes = modulos.flatMap((m) => m.acoesLegais?.(contexto, jogador) ?? []);
  if (modulos.flatMap((m) => m.pendencias?.(contexto) ?? []).some((p) => p.jogador === jogador))
    acoes.push({ tipo: 'padrao' });
  return copiar(acoes);
}

export function visao(estado: Estado, observador: IdJogador | null): Visao {
  const conjunto = resolverRegras(estado.regras),
    lista = resolverModulos(estado.regras, conjunto);
  const contexto = criarContexto(estado, [], null, conjunto, lista);
  const modulos = Object.fromEntries(
    lista.flatMap((m) => (m.visao ? [[m.id, m.visao(contexto, observador)]] : [])),
  );
  const jogadores = estado.jogadores.map((j) => {
    const dados: Record<string, Json> = { id: j.id, bot: j.bot };
    for (const parte of contexto.consultar('visaoJogador', { jogador: j.id, observador })) {
      if (parte !== null && typeof parte === 'object' && !Array.isArray(parte))
        Object.assign(dados, parte);
    }
    return dados;
  });
  return copiar({
    versaoEsquema: estado.versaoEsquema,
    regras: estado.regras,
    mapa: estado.mapa,
    sementeMapa: estado.sementeMapa,
    geografia: contexto.geografia,
    fase: estado.fase,
    atual: estado.atual,
    turno: estado.turno,
    vencedor: estado.vencedor,
    construcoes: estado.construcoes,
    ligacoes: estado.ligacoes,
    jogadores,
    modulos,
  });
}

export function eventosVisiveis(eventos: Evento[], observador: IdJogador | null): EventoVisivel[] {
  return eventos.flatMap((evento) => {
    const autorizado =
      evento.visivel === 'todos' || (observador !== null && evento.visivel.includes(observador));
    const dados = autorizado ? evento.dados : evento.publico;
    // A projeção conserva o discriminante e troca apenas pelo payload público do mesmo tipo.
    return dados === undefined
      ? []
      : [
          {
            n: evento.n,
            tipo: evento.tipo,
            turno: evento.turno,
            autor: evento.autor,
            dados: copiar(dados),
          } as EventoVisivel,
        ];
  });
}
