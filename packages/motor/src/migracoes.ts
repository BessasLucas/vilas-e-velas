import { recursos, recursosBasicos, recursoPorTerreno, resolverMapa, resolverRegras } from '@vivelas/conteudo';
import type { DefinicoesClassico } from '@vivelas/conteudo';
import { copiar, jsonValido, criarContexto } from './nucleo.js';
import { restaurarGeografia } from './geografia.js';
import type { Geografia, GeografiaCompacta } from './geografia.js';
import type { Estado } from './tipos.js';

type Registro = Record<string, unknown>;
type Validador = (valor: unknown) => boolean;
const objeto = (v: unknown): v is Registro => v !== null && typeof v === 'object' && !Array.isArray(v);
const inteiro = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const positivo = (v: unknown): v is number => inteiro(v) && v > 0;
const uint32 = (v: unknown): v is number => inteiro(v) && v <= 0xffffffff;
const booleano = (v: unknown): v is boolean => typeof v === 'boolean';
const texto = (v: unknown): v is string => typeof v === 'string';
const lista = (v: unknown, validar: Validador): v is unknown[] => Array.isArray(v) && v.every(validar);
const unico = (v: unknown[]): boolean => new Set(v).size === v.length;
const conhecido = (v: unknown, valores: readonly string[]): v is string => texto(v) && valores.includes(v);
const mao = (v: unknown): boolean => objeto(v) && Object.entries(v).every(([recurso, n]) => conhecido(recurso, recursos) && inteiro(n));
function exigir(condicao: unknown): asserts condicao { if (!condicao) throw new Error('estadoInvalido'); }
function registro(v: unknown): Registro { exigir(objeto(v)); return v; }
function exigirJson(v: unknown): void {
  try { exigir(jsonValido(v)); } catch { throw new Error('estadoInvalido'); }
}
function porJogador(v: unknown, ids: Set<number>, validar: Validador, completo = true): boolean {
  if (!objeto(v) || (completo && Object.keys(v).length !== ids.size)) return false;
  return Object.entries(v).every(([chave, dado]) => String(Number(chave)) === chave && ids.has(Number(chave)) && validar(dado));
}

export interface Migracao { de: number; para: number; transformar(estado: Registro): Registro }
/** A corrente valida JSON antes de copiar e em cada saída, sem apagar dados inválidos. */
export function migrarEmCadeia(entrada: unknown, versaoDestino: number, migracoes: readonly Migracao[]): Registro {
  exigirJson(entrada);
  let estado = copiar(registro(entrada));
  let versao = estado.versaoEsquema;
  if (!positivo(versaoDestino) || !positivo(versao) || versao > versaoDestino) throw new Error('versaoEsquemaInvalida');
  while (versao < versaoDestino) {
    const passos = migracoes.filter(m => m.de === versao && m.para === versao + 1);
    if (passos.length !== 1) throw new Error('migracaoAusenteOuAmbigua');
    const proximo = passos[0]!.transformar(estado);
    exigirJson(proximo);
    estado = registro(proximo);
    versao++;
    if (estado.versaoEsquema !== versao) throw new Error('migracaoNaoAvancou');
  }
  return copiar(estado);
}

/** Confere o formato compacto antes de reconstruir qualquer referência geométrica. */
function validarGeografia(valor: unknown, mapa: Registro): Geografia {
  const compacta = registro(valor);
  exigir(texto(mapa.id) && compacta.formato === mapa.id);
  const formato = resolverMapa({ id: mapa.id });
  const coordenadas = new Set<string>();
  exigir(Array.isArray(compacta.terrenos) && compacta.terrenos.length > 0);
  for (const terreno of compacta.terrenos) {
    exigir(Array.isArray(terreno) && terreno.length === 5);
    const [q, r, ilha, tipo, numero] = terreno;
    exigir(Number.isSafeInteger(q) && Number.isSafeInteger(r));
    exigir(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= formato.raio);
    exigir(inteiro(ilha) && ilha < formato.ilhas + formato.ilhotas && conhecido(tipo, Object.keys(recursoPorTerreno)));
    exigir(tipo === 'deserto' ? numero === null : inteiro(numero) && formato.sequenciaNumeros.includes(numero));
    const chave = `${q},${r}`;
    exigir(!coordenadas.has(chave)); coordenadas.add(chave);
  }
  exigir(Array.isArray(compacta.entrepostos));
  const semEntrepostos = restaurarGeografia({ formato: mapa.id, terrenos: compacta.terrenos as GeografiaCompacta['terrenos'], entrepostos: [] }, formato);
  const usados = new Set<string>();
  for (const entreposto of compacta.entrepostos) {
    exigir(Array.isArray(entreposto) && entreposto.length === 3);
    const [recurso, a, b] = entreposto;
    exigir(conhecido(recurso, recursosBasicos) && texto(a) && texto(b));
    const chave = [a, b].sort().join('|');
    exigir(Object.hasOwn(semEntrepostos.arestas, chave));
    const aresta = semEntrepostos.arestas[chave]!;
    exigir(aresta.terras === 1 && aresta.mar !== null && !usados.has(a) && !usados.has(b));
    usados.add(a); usados.add(b);
  }
  return restaurarGeografia(compacta as unknown as GeografiaCompacta, formato);
}

function validarFatias(estado: Registro, geo: Geografia, ids: Set<number>, definicoes: DefinicoesClassico, ativos: string[]): void {
  const fatias = registro(estado.modulos);
  exigir(Object.keys(fatias).length === ativos.length && ativos.every(id => Object.hasOwn(fatias, id) && objeto(fatias[id])));
  const jogador = (v: unknown): v is number => inteiro(v) && ids.has(v);
  const jogadorOuNulo = (v: unknown): boolean => v === null || jogador(v);
  const vertice = (v: unknown): v is string => texto(v) && Object.hasOwn(geo.vertices, v);
  const terreno = (v: unknown): boolean => inteiro(v) && v < geo.terrenos.length;
  const carta = (v: unknown): boolean => conhecido(v, Object.keys(definicoes.base.cartas));
  const preparacao = registro(fatias.preparacao);
  exigir(conhecido(preparacao.etapa, ['casa', 'ligacao']) && inteiro(preparacao.indice)
    && preparacao.indice <= ids.size * definicoes.base.preparacao.casas
    && (preparacao.ultimaCasa === null || vertice(preparacao.ultimaCasa)));
  const producao = registro(fatias.producao);
  exigir(producao.dados === null || lista(producao.dados, v => positivo(v) && v <= definicoes.base.dados.faces)
    && producao.dados.length === definicoes.base.dados.quantidade);
  if (producao.ultimaProducao !== null) {
    const ultima = registro(producao.ultimaProducao);
    exigir(inteiro(ultima.turno) && lista(ultima.ganhos, mao) && ultima.ganhos.length === ids.size);
  }
  const cavalaria = registro(fatias.cavalaria);
  exigir(terreno(cavalaria.terreno) && porJogador(cavalaria.descartes, ids, positivo, false)
    && lista(cavalaria.alvosRoubo, jogador) && unico(cavalaria.alvosRoubo)
    && booleano(cavalaria.semRoubo) && inteiro(cavalaria.escolhasPendentes));
  if (cavalaria.ultimoRoubo !== null) {
    const roubo = registro(cavalaria.ultimoRoubo);
    exigir(jogador(roubo.de) && jogador(roubo.para) && conhecido(roubo.recurso, recursos));
  }
  const construcao = registro(fatias.construcao);
  exigir(booleano(construcao.barcoMovido) && inteiro(construcao.ligacoesGratis));
  const comercio = registro(fatias.comercio);
  exigir(inteiro(comercio.propostasNoTurno));
  if (comercio.proposta !== null) {
    const proposta = registro(comercio.proposta);
    exigir(jogador(proposta.de) && mao(proposta.oferta) && mao(proposta.pedido)
      && porJogador(proposta.respostas, ids, v => v === null || booleano(v)));
  }
  const cartas = registro(fatias.cartas);
  exigir(lista(cartas.baralho, carta) && booleano(cartas.cartaJogada));
  exigir(jogadorOuNulo(registro(fatias.pontuacao).donoRede));
  exigir(porJogador(registro(fatias.estatisticas).jogadores, ids, v => objeto(v)
    && mao(v.produzido) && mao(v.gasto) && mao(v.despejado)));
  if (ativos.includes('bando')) {
    const bando = registro(fatias.bando);
    exigir(inteiro(bando.passo) && inteiro(bando.ataques)
      && (bando.dado === null || conhecido(bando.dado, definicoes.bando.facesEvento))
      && porJogador(bando.defesas, ids, inteiro));
    const sentinelas = registro(bando.sentinelas);
    exigir(Object.entries(sentinelas).every(([id, v]) => vertice(id) && objeto(v) && jogador(v.dono)
      && positivo(v.nivel) && v.nivel <= definicoes.bando.nivelMaximo && booleano(v.ativa) && inteiro(v.turno) && inteiro(v.promovida)));
    if (bando.ultimo !== null) {
      const ataque = registro(bando.ultimo);
      exigir(inteiro(ataque.turno) && inteiro(ataque.forca) && inteiro(ataque.defesa) && booleano(ataque.venceu)
        && lista(ataque.partes, inteiro) && ataque.partes.length === ids.size && jogadorOuNulo(ataque.defensor)
        && lista(ataque.premiados, jogador) && unico(ataque.premiados)
        && lista(ataque.perdas, v => objeto(v) && jogador(v.jogador) && vertice(v.vertice)));
    }
  }
  if (ativos.includes('contratos')) {
    const contratos = registro(fatias.contratos);
    const identificadores = new Set<number>();
    exigir(positivo(contratos.proximoId) && booleano(contratos.entregouNoTurno));
    exigir(lista(contratos.abertos, v => {
      if (!objeto(v) || !positivo(v.id) || identificadores.has(v.id) || !inteiro(v.entreposto)
        || v.entreposto >= geo.entrepostos.length || !mao(v.pedido) || !positivo(v.prazo)
        || !objeto(v.premio) || !inteiro(v.premio.pontos) || !inteiro(v.premio.ouro)) return false;
      identificadores.add(v.id); return true;
    }));
    exigir([...identificadores].every(id => id < (contratos.proximoId as number)));
    exigir(porJogador(contratos.jogadores, ids, v => objeto(v) && inteiro(v.entregas) && inteiro(v.pontos)));
  }
  // Coerência estrutural das decisões pendentes, sem recalcular permissões de jogadas.
  if (estado.fase === 'preparacao') exigir(preparacao.indice < ids.size * definicoes.base.preparacao.casas
    && (preparacao.etapa !== 'ligacao' || preparacao.ultimaCasa !== null));
  if (estado.fase === 'descartar') exigir(Object.keys(cavalaria.descartes as Registro).length > 0);
  if (estado.fase === 'roubar') exigir((cavalaria.alvosRoubo as unknown[]).length > 0);
  if (estado.fase === 'escolher') exigir(positivo(cavalaria.escolhasPendentes));
  if (estado.fase === 'troca') exigir(comercio.proposta !== null);
}

function validarEsquema1(estado: Registro): void {
  exigir(estado.versaoEsquema === 1);
  const regras = registro(estado.regras), mapa = registro(estado.mapa), rng = registro(estado.rng);
  exigir(texto(regras.id) && positivo(regras.versao) && lista(regras.modulos, texto) && unico(regras.modulos)
    && (regras.opcoes === undefined || objeto(regras.opcoes)) && texto(mapa.id) && (mapa.opcoes === undefined || objeto(mapa.opcoes)));
  const conjunto = resolverRegras({ id: regras.id, versao: regras.versao });
  const ativos = regras.modulos as string[];
  exigir(conjunto.modulos.every(id => ativos.includes(id)) && ativos.every(id => [...conjunto.modulos, ...conjunto.expansoes].includes(id)));
  exigir(uint32(estado.sementeMapa) && uint32(rng.estado) && inteiro(estado.turno) && inteiro(estado.proximoEvento)
    && conhecido(estado.fase, ['preparacao', 'rolar', 'descartar', 'cavalaria', 'roubar', 'escolher', 'acoes', 'safra', 'troca', 'fim']));
  const geo = validarGeografia(estado.geografia, mapa);
  const ilhas = new Set(geo.terrenos.map(t => t.ilha));
  exigir(Array.isArray(estado.jogadores) && estado.jogadores.length >= conjunto.minJogadores && estado.jogadores.length <= conjunto.maxJogadores);
  const ids = new Set<number>();
  for (const valor of estado.jogadores) {
    const j = registro(valor);
    exigir(inteiro(j.id) && !ids.has(j.id) && booleano(j.bot) && mao(j.recursos)
      && lista(j.tecnologias, v => conhecido(v, Object.keys(conjunto.definicoes.base.tecnologias))) && unico(j.tecnologias)
      && lista(j.cartas, v => objeto(v) && conhecido(v.tipo, Object.keys(conjunto.definicoes.base.cartas)) && inteiro(v.turno))
      && lista(j.ilhasNatais, v => inteiro(v) && ilhas.has(v)) && unico(j.ilhasNatais));
    ids.add(j.id);
  }
  const jogador = (v: unknown): boolean => inteiro(v) && ids.has(v);
  exigir(jogador(estado.atual) && (estado.vencedor === null || jogador(estado.vencedor))
    && (estado.fase === 'fim' ? estado.vencedor !== null : estado.vencedor === null));
  exigir(Object.entries(registro(estado.construcoes)).every(([id, v]) => Object.hasOwn(geo.vertices, id) && geo.vertices[id]!.terrenos.length > 0
    && objeto(v) && jogador(v.dono) && inteiro(v.nivel) && [1, 2, 3].includes(v.nivel)));
  exigir(Object.entries(registro(estado.ligacoes)).every(([id, v]) => Object.hasOwn(geo.arestas, id) && objeto(v)
    && (v.dono === null ? v.peca === null : jogador(v.dono) && conhecido(v.peca, ['rota', 'barco']))
    && (v.turno === undefined || inteiro(v.turno))));
  validarFatias(estado, geo, ids, conjunto.definicoes, ativos);
}

export function migrar(estadoAntigo: unknown): Estado {
  const estado = migrarEmCadeia(estadoAntigo, 1, []);
  try {
    validarEsquema1(estado);
    criarContexto(estado as unknown as Estado);
  } catch { throw new Error('estadoInvalido'); }
  return estado as unknown as Estado;
}
