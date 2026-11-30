/**
 * Reconstrói vértices, arestas e entrepostos a partir das decisões compactas do mapa.
 * Não sorteia nem mantém cache global; recebe e devolve somente estruturas puras.
 */
import { resolverEstiloMapa } from '@vivelas/conteudo';
import type { DefinicaoMapa, EstiloMapa, RecursoBasico, TipoTerreno } from '@vivelas/conteudo';
import type { Aresta, Celula, Entreposto, Geografia, Mar, Terreno, Vertice } from './geografia.js';
import { planoDoMapa } from './geografia-estilos.js';

interface Coordenada {
  q: number;
  r: number;
}

const direcoes: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];
const cantos: ReadonlyArray<readonly [number, number]> = [
  [1, -1],
  [1, 1],
  [0, 2],
  [-1, 1],
  [-1, -1],
  [0, -2],
];

function celulasDaRegiao(raio: number): Coordenada[] {
  const celulas: Coordenada[] = [];
  for (let q = -raio; q <= raio; q++) {
    for (let r = -raio; r <= raio; r++) {
      if (Math.abs(q + r) <= raio) celulas.push({ q, r });
    }
  }
  return celulas;
}

function registrarCelula(
  celula: Celula,
  ehTerra: boolean,
  formato: DefinicaoMapa,
  margem: number,
  largura: number,
  grade: Array<Vertice | undefined>,
  vertices: Record<string, Vertice>,
  arestas: Record<string, Aresta>,
): void {
  const raiz3 = Math.sqrt(3);
  const pontas: Vertice[] = [];
  const ids: string[] = [];
  for (const [dx, dy] of cantos) {
    const x = 2 * celula.q + celula.r + dx;
    const y = 3 * celula.r + dy;
    const indice = (x + margem) * largura + y + margem;
    let vertice = grade[indice];
    if (!vertice) {
      const id = `${x}_${y}`;
      vertice = {
        id,
        x: x * (raiz3 / 2) * formato.tamanho,
        y: y * (formato.tamanho / 2),
        terrenos: [],
        arestas: [],
        vizinhos: [],
        entreposto: null,
      };
      grade[indice] = vertice;
      vertices[id] = vertice;
    }
    if (ehTerra) vertice.terrenos.push(celula.id);
    pontas.push(vertice);
    ids.push(vertice.id);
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
}

export function montarTopologia(
  formato: DefinicaoMapa,
  terrenos: Terreno[],
  mares: Mar[],
): Pick<Geografia, 'vertices' | 'arestas'> {
  const vertices: Record<string, Vertice> = {};
  const arestas: Record<string, Aresta> = {};
  // Grade efêmera indexada por coordenadas inteiras: evita recriar IDs já encontrados.
  const margem = 3 * formato.raio + 2;
  const largura = 2 * margem + 1;
  const grade: Array<Vertice | undefined> = new Array(largura * largura);
  for (const terreno of terrenos)
    registrarCelula(terreno, true, formato, margem, largura, grade, vertices, arestas);
  for (const mar of mares)
    registrarCelula(mar, false, formato, margem, largura, grade, vertices, arestas);
  for (const a of Object.values(arestas)) {
    a.terra = a.terras >= 1;
    a.agua = a.terras <= 1;
  }
  return { vertices, arestas };
}

/**
 * A geração estocástica não é barata; guardam-se somente suas decisões,
 * sem topologia derivada.
 */
export interface GeografiaCompacta {
  formato: string;
  estilo: EstiloMapa;
  terrenos: Array<[q: number, r: number, ilha: number, tipo: TipoTerreno, numero: number | null]>;
  entrepostos: Array<[recurso: RecursoBasico, a: string, b: string]>;
}

export function compactarGeografia(geografia: Geografia): GeografiaCompacta {
  return {
    formato: geografia.formato,
    estilo: geografia.estilo,
    terrenos: geografia.terrenos.map((t) => [t.q, t.r, t.ilha, t.tipo, t.numero]),
    entrepostos: geografia.entrepostos.map((e) => [e.recurso, e.vertices[0]!, e.vertices[1]!]),
  };
}

/** Reconstitui a topologia sem sorteios e sem cache global. Não altera os dados compactos. */
export function restaurarGeografia(
  compacta: GeografiaCompacta,
  definicao: DefinicaoMapa,
): Geografia {
  const estilo = compacta.estilo ?? 'marAberto';
  const formato = planoDoMapa(definicao, resolverEstiloMapa(estilo));
  const raiz3 = Math.sqrt(3);
  const largura = 2 * formato.raio + 3;
  const indice = (q: number, r: number) => q * largura + r;
  const porCoordenada = new Map(compacta.terrenos.map((t) => [indice(t[0], t[1]), t]));
  const terrenos: Terreno[] = [];
  const mares: Mar[] = [];
  for (const c of celulasDaRegiao(formato.raio)) {
    const celula = {
      q: c.q,
      r: c.r,
      x: raiz3 * formato.tamanho * (c.q + c.r / 2),
      y: 1.5 * formato.tamanho * c.r,
      vertices: [],
    };
    const dados = porCoordenada.get(indice(c.q, c.r));
    if (!dados) mares.push({ ...celula, id: mares.length });
    else
      terrenos.push({
        ...celula,
        id: terrenos.length,
        ilha: dados[2],
        ilhota: dados[2] >= formato.ilhas,
        tipo: dados[3],
        numero: dados[4],
        vizinhos: [],
      });
  }
  const terrenoEm = new Map(terrenos.map((t) => [indice(t.q, t.r), t]));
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
    return {
      id,
      recurso,
      vertices: [a, b],
      x: meioX + (mar.x - meioX) * formato.deslocamentoEntreposto,
      y: meioY + (mar.y - meioY) * formato.deslocamentoEntreposto,
    };
  });
  return { formato: compacta.formato, estilo, terrenos, mares, vertices, arestas, entrepostos };
}
