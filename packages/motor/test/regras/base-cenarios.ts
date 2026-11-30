import { acoesLegais, aplicar, criarPartida } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { criarRng, sortear } from '../../src/aleatorio.js';
import type { Comando, Estado } from '../../src/tipos.js';

export function partida(jogadores = 3, semente = 17): Estado {
  return criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: [] },
      mapa: { id: 'medio' },
      jogadores: Array.from({ length: jogadores }, (_, id) => ({ id })),
    },
    { mapa: semente, jogo: 29 },
  );
}
export function jogar(
  estado: Estado,
  tipo: string,
  dados: Record<string, unknown> = {},
  id = estado.atual,
): Estado {
  const resultado = aplicar(estado, { jogador: id, tipo, ...dados } as Comando);
  if (!resultado.ok) throw new Error(`${tipo}: ${resultado.erro.codigo}`);
  return resultado.estado;
}
export function preparada(jogadores = 3): Estado {
  let estado = partida(jogadores);
  while (estado.fase === 'preparacao') {
    const acao = acoesLegais(estado, estado.atual).find((a) => a.tipo !== 'padrao')!;
    estado = jogar(
      estado,
      acao.tipo,
      Object.fromEntries(Object.entries(acao.alvos!).map(([k, valores]) => [k, valores[0]])),
    );
  }
  estado.fase = 'acoes';
  return estado;
}
export function sementeDados(soma: number): number {
  for (let semente = 0; semente < 10000; semente++) {
    const rng = criarRng(semente);
    if (2 + Math.floor(sortear(rng) * 6) + Math.floor(sortear(rng) * 6) === soma) return semente;
  }
  throw new Error('somaInalcancavel');
}
export function enriquecer(estado: Estado, id = estado.atual, quantidade = 30): void {
  estado.jogadores.find((j) => j.id === id)!.recursos = {
    pedra: quantidade,
    barro: quantidade,
    feno: quantidade,
    madeira: quantidade,
    ovelha: quantidade,
    ouro: quantidade,
  };
}
export function caminho(
  estado: Estado,
  tamanho: number,
  evitar = new Set<string>(),
): { vertices: string[]; arestas: string[] } {
  const geo = criarContexto(estado).geografia;
  function percorrer(
    vertice: string,
    vertices: string[],
    arestas: string[],
  ): { vertices: string[]; arestas: string[] } | null {
    if (arestas.length === tamanho) return { vertices, arestas };
    for (const id of geo.vertices[vertice]!.arestas) {
      const aresta = geo.arestas[id]!;
      if (!aresta.terra) continue;
      const outro = aresta.a === vertice ? aresta.b : aresta.a;
      if (vertices.includes(outro) || evitar.has(outro)) continue;
      const encontrado = percorrer(outro, [...vertices, outro], [...arestas, id]);
      if (encontrado) return encontrado;
    }
    return null;
  }
  for (const vertice of Object.keys(geo.vertices))
    if (!evitar.has(vertice)) {
      const resultado = percorrer(vertice, [vertice], []);
      if (resultado) return resultado;
    }
  throw new Error('caminhoIndisponivel');
}
