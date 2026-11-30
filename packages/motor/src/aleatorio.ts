/** Estado serializável do mulberry32; só a cópia de trabalho é avançada. */
export interface EstadoRng {
  estado: number;
}

export function criarRng(semente: number): EstadoRng {
  return { estado: semente >>> 0 };
}

/** Primitiva interna: avança o gerador da transação, nunca o estado recebido pela API. */
export function sortear(rng: EstadoRng): number {
  const a = (rng.estado + 0x6d2b79f5) | 0;
  rng.estado = a >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Fisher–Yates na lista de trabalho; mesma ordem de consumo do gerador original. */
export function embaralhar<T>(lista: T[], rng: EstadoRng): T[] {
  for (let i = lista.length - 1; i > 0; i--) {
    const j = Math.floor(sortear(rng) * (i + 1));
    const anterior = lista[i]!;
    lista[i] = lista[j]!;
    lista[j] = anterior;
  }
  return lista;
}
