import { recursosBasicos, terrenoPorRecurso } from '@vivelas/conteudo';
import type { DefinicaoMapa, RecursoBasico, TipoTerreno } from '@vivelas/conteudo';

import { criarRng, embaralhar, sortear } from './aleatorio.js';
import type { EstadoRng } from './aleatorio.js';

interface Coordenada { q: number; r: number }
export interface Celula extends Coordenada { id: number; x: number; y: number; vertices: string[] }
export interface Terreno extends Celula {
  ilha: number;
  ilhota: boolean;
  tipo: TipoTerreno;
  numero: number | null;
  vizinhos: number[];
}
export type Mar = Celula;
export interface Vertice {
  id: string;
  x: number;
  y: number;
  terrenos: number[];
  arestas: string[];
  vizinhos: string[];
  entreposto: RecursoBasico | null;
}
export interface Aresta { id: string; a: string; b: string; terras: number; mar: number | null; terra: boolean; agua: boolean }
export interface Entreposto { id: number; recurso: RecursoBasico; vertices: string[]; x: number; y: number }
export interface Geografia {
  formato: string;
  terrenos: Terreno[];
  mares: Mar[];
  vertices: Record<string, Vertice>;
  arestas: Record<string, Aresta>;
  entrepostos: Entreposto[];
}

const direcoes: ReadonlyArray<readonly [number, number]> = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const cantos: ReadonlyArray<readonly [number, number]> = [[1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2]];
const chave = (q: number, r: number) => `${q},${r}`;
const distancia = (a: Coordenada, b: Coordenada) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

function celulasDaRegiao(raio: number): Coordenada[] {
  const celulas: Coordenada[] = [];
  for (let q = -raio; q <= raio; q++) {
    for (let r = -raio; r <= raio; r++) {
      if (Math.abs(q + r) <= raio) celulas.push({ q, r });
    }
  }
  return celulas;
}

function escolherSementes(celulas: Coordenada[], quantidade: number, formato: DefinicaoMapa, rng: EstadoRng): Coordenada[] | null {
  for (let minimo = formato.raio + 1; minimo >= formato.distanciaMinimaSementes; minimo--) {
    for (let tentativa = 0; tentativa < formato.tentativasSementes; tentativa++) {
      const sementes: Coordenada[] = [];
      for (const c of embaralhar([...celulas], rng)) {
        if (sementes.every(s => distancia(s, c) >= minimo)) sementes.push(c);
        if (sementes.length === quantidade) return sementes;
      }
    }
  }
  return null;
}

function gerarIlhas(formato: DefinicaoMapa, rng: EstadoRng): Map<string, number> {
  const celulas = celulasDaRegiao(formato.raio);
  const naRegiao = new Set(celulas.map(c => chave(c.q, c.r)));
  let melhor: Map<string, number> | null = null;
  for (let tentativa = 0; tentativa < formato.tentativasIlhas; tentativa++) {
    const sementes = escolherSementes(celulas, formato.ilhas + formato.ilhotas, formato, rng);
    if (!sementes) continue;
    const centro = { q: 0, r: 0 };
    sementes.sort((a, b) => distancia(a, centro) - distancia(b, centro));
    const ehIlhota = (i: number) => i >= formato.ilhas;
    const dono = new Map<string, number>();
    const ilhas = sementes.map((s, i) => { dono.set(chave(s.q, s.r), i); return [s]; });
    const terraDasIlhas = formato.terra - formato.ilhotas * formato.tamanhoIlhota;
    const pesos = sementes.map(() => formato.pesoMinimoIlha + sortear(rng) * formato.variacaoPesoIlha);
    const somaPesos = pesos.slice(0, formato.ilhas).reduce((s, p) => s + p, 0);
    const cotas = pesos.map((p, i) => ehIlhota(i) ? formato.tamanhoIlhota : Math.max(formato.tamanhoMinimoIlha, Math.round(terraDasIlhas * p / somaPesos)));

    const fronteira = (i: number) => {
      const opcoes = new Map<string, Coordenada & { peso: number }>();
      for (const c of ilhas[i]!) {
        for (const [dq, dr] of direcoes) {
          const q = c.q + dq;
          const r = c.r + dr;
          const k = chave(q, r);
          if (!naRegiao.has(k) || dono.has(k)) continue;
          const encosta = direcoes.some(([aq, ar]) => {
            const vizinho = dono.get(chave(q + aq, r + ar));
            return vizinho !== undefined && vizinho !== i;
          });
          if (encosta) continue;
          const o = opcoes.get(k) ?? { q, r, peso: 0 };
          o.peso++;
          opcoes.set(k, o);
        }
      }
      return [...opcoes.values()];
    };
    const crescer = (i: number) => {
      const opcoes = fronteira(i);
      if (!opcoes.length) return false;
      const total = opcoes.reduce((s, o) => s + o.peso * o.peso, 0);
      let sorteio = sortear(rng) * total;
      let escolhida = opcoes[opcoes.length - 1]!;
      for (const o of opcoes) {
        sorteio -= o.peso * o.peso;
        if (sorteio <= 0) { escolhida = o; break; }
      }
      dono.set(chave(escolhida.q, escolhida.r), i);
      ilhas[i]!.push({ q: escolhida.q, r: escolhida.r });
      return true;
    };
    for (const respeitarCota of [true, false]) {
      let cresceu = true;
      while (dono.size < formato.terra && cresceu) {
        cresceu = false;
        for (let i = 0; i < ilhas.length && dono.size < formato.terra; i++) {
          if ((respeitarCota || ehIlhota(i)) && ilhas[i]!.length >= cotas[i]!) continue;
          if (crescer(i)) cresceu = true;
        }
      }
    }
    if (!melhor || dono.size > melhor.size) melhor = dono;
    if (dono.size === formato.terra) break;
  }
  if (!melhor) throw new Error('mapaSemSementesViaveis');
  return melhor;
}

/** Geografia independente do jogo: os IDs, a ordem e os sorteios preservam a arte publicada. */
export function gerarGeografia(formato: DefinicaoMapa, semente: number): Geografia {
  const rng = criarRng(semente);
  const ilhaDe = gerarIlhas(formato, rng);
  const raiz3 = Math.sqrt(3);
  const terrenos: Terreno[] = [];
  const mares: Mar[] = [];
  for (const c of celulasDaRegiao(formato.raio)) {
    const celula = { q: c.q, r: c.r, x: raiz3 * formato.tamanho * (c.q + c.r / 2), y: 1.5 * formato.tamanho * c.r, vertices: [] };
    const ilha = ilhaDe.get(chave(c.q, c.r));
    if (ilha === undefined) mares.push({ ...celula, id: mares.length });
    else terrenos.push({ ...celula, id: terrenos.length, ilha, ilhota: ilha >= formato.ilhas, tipo: 'deserto', numero: null, vizinhos: [] });
  }
  const ouros = new Set<number>();
  for (const ilha of new Set(terrenos.filter(t => t.ilhota).map(t => t.ilha))) {
    const daIlhota = terrenos.filter(t => t.ilha === ilha);
    ouros.add(daIlhota[Math.floor(sortear(rng) * daIlhota.length)]!.id);
  }
  const tipos: TipoTerreno[] = [];
  for (let i = 0; i < formato.desertos; i++) tipos.push('deserto');
  const basicos = terrenos.length - ouros.size - formato.desertos;
  const somaPesos = recursosBasicos.reduce((s, r) => s + formato.pesosTerreno[r], 0);
  const cotas = recursosBasicos.map(r => {
    const exato = basicos * formato.pesosTerreno[r] / somaPesos;
    return { r, exato, n: Math.floor(exato) };
  });
  const sobra = basicos - cotas.reduce((s, c) => s + c.n, 0);
  [...cotas].sort((a, b) => (b.exato - b.n) - (a.exato - a.n)).slice(0, sobra).forEach(c => { c.n++; });
  for (const c of cotas) for (let i = 0; i < c.n; i++) tipos.push(terrenoPorRecurso[c.r]);
  embaralhar(tipos, rng);
  for (const t of terrenos.filter(x => x.ilhota)) {
    t.tipo = ouros.has(t.id) ? 'garimpo' : tipos.splice(tipos.findIndex(tipo => tipo !== 'deserto'), 1)[0]!;
  }
  for (const t of terrenos.filter(x => !x.ilhota)) t.tipo = tipos.pop()!;
  const porCoordenada = new Map(terrenos.map(t => [chave(t.q, t.r), t]));
  for (const t of terrenos) {
    for (const [dq, dr] of direcoes) {
      const vizinho = porCoordenada.get(chave(t.q + dq, t.r + dr));
      if (vizinho) t.vizinhos.push(vizinho.id);
    }
  }
  const produtores = terrenos.filter(t => t.tipo !== 'deserto');
  const base = produtores.map((_, i) => formato.sequenciaNumeros[i % formato.sequenciaNumeros.length]!);
  const numeroForte = (n: number | null) => n !== null && formato.numerosFortes.includes(n);
  // O teto de tentativas é parte dos dados: o último sorteio é aceito mesmo com conflito.
  for (let tentativa = 0; tentativa < formato.tentativasNumeros; tentativa++) {
    const numeros = embaralhar([...base], rng);
    produtores.forEach((t, i) => { t.numero = numeros[i]!; });
    const conflito = produtores.some(t => numeroForte(t.numero) && (t.tipo === 'garimpo' || t.vizinhos.some(v => numeroForte(terrenos[v]!.numero))));
    if (!conflito) break;
  }

  const { vertices, arestas } = montarTopologia(formato, terrenos, mares);
  const entrepostos: Entreposto[] = [];
  const ocupados = new Set<string>();
  const costas = embaralhar(Object.values(arestas).filter(a => a.terras === 1 && a.mar !== null), rng);
  const recursos = embaralhar([...recursosBasicos], rng);
  for (const a of costas) {
    if (entrepostos.length >= formato.entrepostos) break;
    const perto = [a.a, a.b].some(id => ocupados.has(id) || vertices[id]!.vizinhos.some(v => ocupados.has(v)));
    if (perto) continue;
    const recurso = recursos[entrepostos.length % recursos.length]!;
    const mar = mares[a.mar!]!;
    const meioX = (vertices[a.a]!.x + vertices[a.b]!.x) / 2;
    const meioY = (vertices[a.a]!.y + vertices[a.b]!.y) / 2;
    entrepostos.push({ id: entrepostos.length, recurso, vertices: [a.a, a.b], x: meioX + (mar.x - meioX) * formato.deslocamentoEntreposto, y: meioY + (mar.y - meioY) * formato.deslocamentoEntreposto });
    for (const id of [a.a, a.b]) {
      ocupados.add(id);
      vertices[id]!.entreposto = recurso;
    }
  }
  return { formato: formato.id, terrenos, mares, vertices, arestas, entrepostos };
}

function montarTopologia(formato: DefinicaoMapa, terrenos: Terreno[], mares: Mar[]): Pick<Geografia, 'vertices' | 'arestas'> {
  const raiz3 = Math.sqrt(3);
  const vertices: Record<string, Vertice> = {};
  const arestas: Record<string, Aresta> = {};
  // Grade efêmera indexada por coordenadas inteiras: evita recriar IDs já encontrados.
  const margem = 3 * formato.raio + 2;
  const largura = 2 * margem + 1;
  const grade: Array<Vertice | undefined> = new Array(largura * largura);
  const registrar = (celula: Celula, ehTerra: boolean) => {
    const pontas: Vertice[] = [];
    const ids: string[] = [];
    for (const [dx, dy] of cantos) {
      const x = 2 * celula.q + celula.r + dx;
      const y = 3 * celula.r + dy;
      const indice = (x + margem) * largura + y + margem;
      let v = grade[indice];
      if (!v) {
        const id = `${x}_${y}`;
        v = { id, x: x * (raiz3 / 2) * formato.tamanho, y: y * (formato.tamanho / 2), terrenos: [], arestas: [], vizinhos: [], entreposto: null };
        grade[indice] = v;
        vertices[id] = v;
      }
      if (ehTerra) v.terrenos.push(celula.id);
      pontas.push(v);
      ids.push(v.id);
    }
    celula.vertices = ids;
    for (let i = 0; i < cantos.length; i++) {
      const va = pontas[i]!;
      const vb = pontas[(i + 1) % cantos.length]!;
      const a = va.id;
      const b = vb.id;
      const id = a < b ? `${a}|${b}` : `${b}|${a}`;
      let aresta = arestas[id];
      if (!aresta) {
        aresta = { id, a, b, terras: 0, mar: null, terra: false, agua: false };
        arestas[id] = aresta;
        va.arestas.push(id);
        vb.arestas.push(id);
        va.vizinhos.push(b);
        vb.vizinhos.push(a);
      }
      if (ehTerra) aresta.terras++;
      else aresta.mar = celula.id;
    }
  };
  for (const terreno of terrenos) registrar(terreno, true);
  for (const mar of mares) registrar(mar, false);
  for (const a of Object.values(arestas)) {
    a.terra = a.terras >= 1;
    a.agua = a.terras <= 1;
  }
  return { vertices, arestas };
}

/** A geração estocástica não é barata; guardam-se somente suas decisões, sem topologia derivada. */
export interface GeografiaCompacta {
  formato: string;
  terrenos: Array<[q: number, r: number, ilha: number, tipo: TipoTerreno, numero: number | null]>;
  entrepostos: Array<[recurso: RecursoBasico, a: string, b: string]>;
}

export function compactarGeografia(geografia: Geografia): GeografiaCompacta {
  return {
    formato: geografia.formato,
    terrenos: geografia.terrenos.map(t => [t.q, t.r, t.ilha, t.tipo, t.numero]),
    entrepostos: geografia.entrepostos.map(e => [e.recurso, e.vertices[0]!, e.vertices[1]!]),
  };
}

/** Reconstitui a topologia sem sorteios e sem cache global. Não altera os dados compactos. */
export function restaurarGeografia(compacta: GeografiaCompacta, formato: DefinicaoMapa): Geografia {
  const raiz3 = Math.sqrt(3);
  const largura = 2 * formato.raio + 3;
  const indice = (q: number, r: number) => q * largura + r;
  const porCoordenada = new Map(compacta.terrenos.map(t => [indice(t[0], t[1]), t]));
  const terrenos: Terreno[] = [];
  const mares: Mar[] = [];
  for (const c of celulasDaRegiao(formato.raio)) {
    const celula = { q: c.q, r: c.r, x: raiz3 * formato.tamanho * (c.q + c.r / 2), y: 1.5 * formato.tamanho * c.r, vertices: [] };
    const dados = porCoordenada.get(indice(c.q, c.r));
    if (!dados) mares.push({ ...celula, id: mares.length });
    else terrenos.push({ ...celula, id: terrenos.length, ilha: dados[2], ilhota: dados[2] >= formato.ilhas, tipo: dados[3], numero: dados[4], vizinhos: [] });
  }
  const terrenoEm = new Map(terrenos.map(t => [indice(t.q, t.r), t]));
  for (const t of terrenos) {
    for (const [dq, dr] of direcoes) {
      const vizinho = terrenoEm.get(indice(t.q + dq, t.r + dr));
      if (vizinho) t.vizinhos.push(vizinho.id);
    }
  }
  const { vertices, arestas } = montarTopologia(formato, terrenos, mares);
  const entrepostos = compacta.entrepostos.map(([recurso, a, b], id): Entreposto => {
    const aresta = arestas[a < b ? `${a}|${b}` : `${b}|${a}`]!;
    const mar = mares[aresta.mar!]!;
    const meioX = (vertices[a]!.x + vertices[b]!.x) / 2;
    const meioY = (vertices[a]!.y + vertices[b]!.y) / 2;
    vertices[a]!.entreposto = recurso;
    vertices[b]!.entreposto = recurso;
    return { id, recurso, vertices: [a, b], x: meioX + (mar.x - meioX) * formato.deslocamentoEntreposto, y: meioY + (mar.y - meioY) * formato.deslocamentoEntreposto };
  });
  return { formato: compacta.formato, terrenos, mares, vertices, arestas, entrepostos };
}
