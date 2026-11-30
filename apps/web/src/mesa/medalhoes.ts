/** Apresentação das combinações dos dados definidos pelo conjunto de regras. */
export function combinacoesNumero(
  numero: number | null,
  dados: { quantidade: number; faces: number },
): number {
  if (numero === null) return 0;
  let somas = new Map([[0, 1]]);
  for (let dado = 0; dado < dados.quantidade; dado++) {
    const seguintes = new Map<number, number>();
    for (const [soma, quantidade] of somas) {
      for (let face = 1; face <= dados.faces; face++) {
        seguintes.set(soma + face, (seguintes.get(soma + face) ?? 0) + quantidade);
      }
    }
    somas = seguintes;
  }
  return somas.get(numero) ?? 0;
}
