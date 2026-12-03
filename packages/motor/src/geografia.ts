import { recursosBasicos, terrenoPorRecurso, resolverEstiloMapa } from '@vivelas/conteudo';
import type {
  DefinicaoMapa,
  DefinicaoEstiloMapa,
  EstiloMapa,
  QualidadeMapa,
  RecursoBasico,
  TipoTerreno,
} from '@vivelas/conteudo';

import { criarRng, embaralhar, sortear } from './aleatorio.js';
import type { EstadoRng } from './aleatorio.js';
import { montarTopologia } from './geografia-topologia.js';
import { planoDoMapa } from './geografia-estilos.js';
export { compactarGeografia, restaurarGeografia } from './geografia-topologia.js';
export type { GeografiaCompacta } from './geografia-topologia.js';

interface Coordenada {
  q: number;
  r: number;
}
export interface Celula extends Coordenada {
  id: number;
  x: number;
  y: number;
  vertices: string[];
}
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
export interface Aresta {
  id: string;
  a: string;
  b: string;
  terras: number;
  mar: number | null;
  terra: boolean;
  agua: boolean;
}
export interface Entreposto {
  id: number;
  recurso: RecursoBasico;
  vertices: string[];
  x: number;
  y: number;
}
export interface Geografia {
  formato: string;
  estilo: EstiloMapa;
  terrenos: Terreno[];
  mares: Mar[];
  vertices: Record<string, Vertice>;
  arestas: Record<string, Aresta>;
  entrepostos: Entreposto[];
}

const direcoes: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [1, -1],
  [0, -1],
  [-1, 0],
  [-1, 1],
  [0, 1],
];
const chave = (q: number, r: number) => `${q},${r}`;
const distancia = (a: Coordenada, b: Coordenada) =>
  Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

function celulasDaRegiao(raio: number): Coordenada[] {
  const celulas: Coordenada[] = [];
  for (let q = -raio; q <= raio; q++) {
    for (let r = -raio; r <= raio; r++) {
      if (Math.abs(q + r) <= raio) celulas.push({ q, r });
    }
  }
  return celulas;
}

function escolherSementes(
  celulas: Coordenada[],
  quantidade: number,
  formato: DefinicaoMapa,
  rng: EstadoRng,
): Coordenada[] | null {
  for (let minimo = formato.raio + 1; minimo >= formato.distanciaMinimaSementes; minimo--) {
    for (let tentativa = 0; tentativa < formato.tentativasSementes; tentativa++) {
      const sementes: Coordenada[] = [];
      for (const c of embaralhar([...celulas], rng)) {
        if (sementes.every((s) => distancia(s, c) >= minimo)) sementes.push(c);
        if (sementes.length === quantidade) return sementes;
      }
    }
  }
  return null;
}

function fronteiraDaIlha(
  indiceIlha: number,
  ilhas: Coordenada[][],
  naRegiao: Set<string>,
  dono: Map<string, number>,
): Array<Coordenada & { peso: number }> {
  const opcoes = new Map<string, Coordenada & { peso: number }>();
  for (const c of ilhas[indiceIlha]!) {
    for (const [dq, dr] of direcoes) {
      const q = c.q + dq;
      const r = c.r + dr;
      const k = chave(q, r);
      if (!naRegiao.has(k) || dono.has(k)) continue;
      const encosta = direcoes.some(([aq, ar]) => {
        const vizinho = dono.get(chave(q + aq, r + ar));
        return vizinho !== undefined && vizinho !== indiceIlha;
      });
      if (encosta) continue;
      const opcao = opcoes.get(k) ?? { q, r, peso: 0 };
      opcao.peso++;
      opcoes.set(k, opcao);
    }
  }
  return [...opcoes.values()];
}

function crescerIlha(
  indiceIlha: number,
  ilhas: Coordenada[][],
  naRegiao: Set<string>,
  dono: Map<string, number>,
  rng: EstadoRng,
  estilo: DefinicaoEstiloMapa,
): boolean {
  const opcoes = fronteiraDaIlha(indiceIlha, ilhas, naRegiao, dono);
  if (!opcoes.length) return false;
  // Preserva a ordem das multiplicações do gerador publicado.
  const chance = (peso: number) => {
    let produto = 1;
    for (let i = 0; i < Math.abs(estilo.expoenteFronteira); i++) produto *= peso;
    return estilo.expoenteFronteira < 0 ? 1 / produto : produto;
  };
  const total = opcoes.reduce((s, opcao) => s + chance(opcao.peso), 0);
  let sorteio = sortear(rng) * total;
  let escolhida = opcoes[opcoes.length - 1]!;
  for (const opcao of opcoes) {
    sorteio -= chance(opcao.peso);
    if (sorteio <= 0) {
      escolhida = opcao;
      break;
    }
  }
  dono.set(chave(escolhida.q, escolhida.r), indiceIlha);
  ilhas[indiceIlha]!.push({ q: escolhida.q, r: escolhida.r });
  return true;
}

function gerarIlhas(
  formato: DefinicaoMapa,
  rng: EstadoRng,
  estilo: DefinicaoEstiloMapa,
): Map<string, number> {
  const celulas = celulasDaRegiao(formato.raio);
  const naRegiao = new Set(celulas.map((c) => chave(c.q, c.r)));
  let melhor: Map<string, number> | null = null;
  for (let tentativa = 0; tentativa < formato.tentativasIlhas; tentativa++) {
    const sementes = escolherSementes(celulas, formato.ilhas + formato.ilhotas, formato, rng);
    if (!sementes) continue;
    const centro = { q: 0, r: 0 };
    sementes.sort((a, b) => distancia(a, centro) - distancia(b, centro));
    if (estilo.ilhotasNoMeio) sementes.reverse();
    const ehIlhota = (i: number) => i >= formato.ilhas;
    const dono = new Map<string, number>();
    const ilhas = sementes.map((s, i) => {
      dono.set(chave(s.q, s.r), i);
      return [s];
    });
    const terraDasIlhas = formato.terra - formato.ilhotas * formato.tamanhoIlhota;
    const pesos = sementes.map(
      () => formato.pesoMinimoIlha + sortear(rng) * formato.variacaoPesoIlha,
    );
    if (estilo.iguais) pesos.fill(1);
    pesos[0]! *= estilo.principal;
    const somaPesos = pesos.slice(0, formato.ilhas).reduce((s, p) => s + p, 0);
    const cotas = pesos.map((p, i) =>
      ehIlhota(i)
        ? formato.tamanhoIlhota
        : Math.max(formato.tamanhoMinimoIlha, Math.round((terraDasIlhas * p) / somaPesos)),
    );

    for (const respeitarCota of [true, false]) {
      let cresceu = true;
      while (dono.size < formato.terra && cresceu) {
        cresceu = false;
        for (let i = 0; i < ilhas.length && dono.size < formato.terra; i++) {
          if ((respeitarCota || ehIlhota(i)) && ilhas[i]!.length >= cotas[i]!) continue;
          if (crescerIlha(i, ilhas, naRegiao, dono, rng, estilo)) cresceu = true;
        }
      }
    }
    if (!melhor || dono.size > melhor.size) melhor = dono;
    if (dono.size === formato.terra) break;
  }
  if (!melhor) throw new Error('mapaSemSementesViaveis');
  return melhor;
}

function criarCelulas(
  formato: DefinicaoMapa,
  ilhaDe: Map<string, number>,
): { terrenos: Terreno[]; mares: Mar[] } {
  const raiz3 = Math.sqrt(3);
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
    const ilha = ilhaDe.get(chave(c.q, c.r));
    if (ilha === undefined) mares.push({ ...celula, id: mares.length });
    else
      terrenos.push({
        ...celula,
        id: terrenos.length,
        ilha,
        ilhota: ilha >= formato.ilhas,
        tipo: 'deserto',
        numero: null,
        vizinhos: [],
      });
  }
  return { terrenos, mares };
}

function sortearTiposTerreno(
  formato: DefinicaoMapa,
  terrenos: Terreno[],
  rng: EstadoRng,
  estilo: DefinicaoEstiloMapa,
): void {
  const ouros = new Set<number>();
  for (const ilha of new Set(terrenos.filter((t) => t.ilhota).map((t) => t.ilha))) {
    const daIlhota = terrenos.filter((t) => t.ilha === ilha);
    ouros.add(daIlhota[Math.floor(sortear(rng) * daIlhota.length)]!.id);
  }
  const tipos: TipoTerreno[] = [];
  for (let i = 0; i < formato.desertos; i++) tipos.push('deserto');
  const basicos = terrenos.length - ouros.size - formato.desertos;
  const somaPesos = recursosBasicos.reduce((s, r) => s + formato.pesosTerreno[r], 0);
  const cotas = recursosBasicos.map((r) => {
    const exato = (basicos * formato.pesosTerreno[r]) / somaPesos;
    return { r, exato, n: Math.floor(exato) };
  });
  const sobra = basicos - cotas.reduce((s, c) => s + c.n, 0);
  [...cotas]
    .sort((a, b) => b.exato - b.n - (a.exato - a.n))
    .slice(0, sobra)
    .forEach((c) => {
      c.n++;
    });
  for (const c of cotas) for (let i = 0; i < c.n; i++) tipos.push(terrenoPorRecurso[c.r]);
  embaralhar(tipos, rng);
  for (const t of terrenos.filter((x) => x.ilhota)) {
    t.tipo = ouros.has(t.id)
      ? 'garimpo'
      : tipos.splice(
          tipos.findIndex((tipo) => tipo !== 'deserto'),
          1,
        )[0]!;
  }
  const desertos = new Set<number>();
  if (estilo.desertoJunto) {
    const daPrincipal = new Map(
      terrenos.filter((t) => t.ilha === 0).map((t) => [chave(t.q, t.r), t]),
    );
    const faixa: Terreno[] = [];
    const [dq, dr] = direcoes[Math.floor(sortear(rng) * direcoes.length)]!;
    let atual = [...daPrincipal.values()][Math.floor(sortear(rng) * daPrincipal.size)];
    while (atual && faixa.length < formato.desertos) {
      faixa.push(atual);
      daPrincipal.delete(chave(atual.q, atual.r));
      atual =
        daPrincipal.get(chave(atual.q + dq, atual.r + dr)) ??
        faixa
          .flatMap((t) => direcoes.map(([aq, ar]) => daPrincipal.get(chave(t.q + aq, t.r + ar))))
          .find((t) => t !== undefined);
    }
    for (const t of faixa) {
      t.tipo = 'deserto';
      desertos.add(t.id);
      tipos.splice(tipos.indexOf('deserto'), 1);
    }
  }
  for (const t of terrenos.filter((x) => !x.ilhota && !desertos.has(x.id))) t.tipo = tipos.pop()!;
}

function ligarVizinhos(terrenos: Terreno[]): void {
  const porCoordenada = new Map(terrenos.map((t) => [chave(t.q, t.r), t]));
  for (const t of terrenos) {
    for (const [dq, dr] of direcoes) {
      const vizinho = porCoordenada.get(chave(t.q + dq, t.r + dr));
      if (vizinho) t.vizinhos.push(vizinho.id);
    }
  }
}

function sortearNumeros(formato: DefinicaoMapa, terrenos: Terreno[], rng: EstadoRng): void {
  const produtores = terrenos.filter((t) => t.tipo !== 'deserto');
  const base = produtores.map(
    (_, i) => formato.sequenciaNumeros[i % formato.sequenciaNumeros.length]!,
  );
  const numeroForte = (n: number | null) => n !== null && formato.numerosFortes.includes(n);
  // O teto de tentativas é parte dos dados: o último sorteio é aceito mesmo com conflito.
  for (let tentativa = 0; tentativa < formato.tentativasNumeros; tentativa++) {
    const numeros = embaralhar([...base], rng);
    produtores.forEach((t, i) => {
      t.numero = numeros[i]!;
    });
    const conflito = produtores.some(
      (t) =>
        numeroForte(t.numero) &&
        (t.tipo === 'garimpo' || t.vizinhos.some((v) => numeroForte(terrenos[v]!.numero))),
    );
    if (!conflito) break;
  }
}

function sortearEntrepostos(
  formato: DefinicaoMapa,
  mares: Mar[],
  vertices: Record<string, Vertice>,
  arestas: Record<string, Aresta>,
  rng: EstadoRng,
): Entreposto[] {
  const entrepostos: Entreposto[] = [];
  const ocupados = new Set<string>();
  const costas = embaralhar(
    Object.values(arestas).filter((a) => a.terras === 1 && a.mar !== null),
    rng,
  );
  const recursos = embaralhar([...recursosBasicos], rng);
  for (const a of costas) {
    if (entrepostos.length >= formato.entrepostos) break;
    const perto = [a.a, a.b].some(
      (id) => ocupados.has(id) || vertices[id]!.vizinhos.some((v) => ocupados.has(v)),
    );
    if (perto) continue;
    const recurso = recursos[entrepostos.length % recursos.length]!;
    const mar = mares[a.mar!]!;
    const meioX = (vertices[a.a]!.x + vertices[a.b]!.x) / 2;
    const meioY = (vertices[a.a]!.y + vertices[a.b]!.y) / 2;
    entrepostos.push({
      id: entrepostos.length,
      recurso,
      vertices: [a.a, a.b],
      x: meioX + (mar.x - meioX) * formato.deslocamentoEntreposto,
      y: meioY + (mar.y - meioY) * formato.deslocamentoEntreposto,
    });
    for (const id of [a.a, a.b]) {
      ocupados.add(id);
      vertices[id]!.entreposto = recurso;
    }
  }
  return entrepostos;
}

/** Combinações dos dois dados que dão cada número (em 36). */
const chances = (n: number | null): number => (n === null ? 0 : 6 - Math.abs(7 - n));

/** Pontos que tocam três terrenos produtivos de recursos diferentes, com chance suficiente. */
export function contarPontosBons(
  geografia: Pick<Geografia, 'terrenos' | 'vertices'>,
  chanceMinima: number,
): number {
  let bons = 0;
  for (const v of Object.values(geografia.vertices)) {
    if (v.terrenos.length !== 3) continue;
    const ts = v.terrenos.map((id) => geografia.terrenos[id]!);
    if (ts.some((t) => t.numero === null)) continue;
    if (new Set(ts.map((t) => t.tipo)).size !== 3) continue;
    if (ts.reduce((s, t) => s + chances(t.numero), 0) >= chanceMinima) bons++;
  }
  return bons;
}

function gerarUma(
  formato: ReturnType<typeof planoDoMapa>,
  rng: EstadoRng,
  estilo: DefinicaoEstiloMapa,
  idEstilo: EstiloMapa,
): Geografia {
  const ilhaDe = gerarIlhas(formato, rng, estilo);
  const { terrenos, mares } = criarCelulas(formato, ilhaDe);
  sortearTiposTerreno(formato, terrenos, rng, estilo);
  ligarVizinhos(terrenos);
  sortearNumeros(formato, terrenos, rng);
  const { vertices, arestas } = montarTopologia(formato, terrenos, mares);
  const entrepostos = sortearEntrepostos(formato, mares, vertices, arestas, rng);
  return { formato: formato.id, estilo: idEstilo, terrenos, mares, vertices, arestas, entrepostos };
}

/**
 * Geografia independente do jogo: os IDs, a ordem e os sorteios preservam a arte publicada.
 * Sem `qualidade` (edições 1 a 3) o mapa é o primeiro sorteado, como sempre foi. Com ela,
 * os sorteios seguem no mesmo gerador até um mapa ter pontos bons suficientes.
 */
export function gerarGeografia(
  definicao: DefinicaoMapa,
  semente: number,
  idEstilo: EstiloMapa = 'marAberto',
  qualidade?: QualidadeMapa,
): Geografia {
  const publicado = resolverEstiloMapa(idEstilo);
  const estilo = { ...publicado, ...(qualidade?.ajustesEstilo[idEstilo] ?? {}) };
  const formato = planoDoMapa(definicao, publicado);
  const rng = criarRng(semente);
  if (!qualidade) return gerarUma(formato, rng, estilo, idEstilo);
  const minimo = qualidade.pontosBonsMinimos[definicao.id] ?? 0;
  let melhor: { geografia: Geografia; bons: number } | null = null;
  for (let tentativa = 0; tentativa < Math.max(1, qualidade.tentativas); tentativa++) {
    const geografia = gerarUma(formato, rng, estilo, idEstilo);
    const bons = contarPontosBons(geografia, qualidade.chanceMinima);
    if (!melhor || bons > melhor.bons) melhor = { geografia, bons };
    if (bons >= minimo) break;
  }
  return melhor!.geografia;
}
