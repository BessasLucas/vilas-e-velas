export type Densidade = 1 | 2 | 3;
export type FormatoImagem = 'webp' | 'avif';
export type CategoriaArte = 'terrenos' | 'pecas' | 'marcos' | 'recursos';

/** A resolução acompanha os pixels que a imagem ocupa, sem carregar a biblioteca inteira. */
export function densidadeImagem(
  larguraNaTela: number,
  larguraBase: number,
  densidadeTela = 1,
): Densidade {
  const proporcao = (larguraNaTela * densidadeTela) / larguraBase;
  return proporcao > 2 ? 3 : proporcao > 1 ? 2 : 1;
}

export function arteSrc(
  categoria: CategoriaArte,
  nome: string,
  densidade: Densidade = 1,
  formato: FormatoImagem = 'webp',
): string {
  return `/arte/${categoria}/${nome}@${densidade}x.${formato}`;
}

export function pecaSrc(
  tipo: string,
  assento: number | null = null,
  densidade: Densidade = 1,
): string {
  const colorida = assento !== null && ['casa', 'cabecote', 'barco', 'rota'].includes(tipo);
  return arteSrc('pecas', colorida ? `${tipo}-${assento}` : tipo, densidade);
}

export function terrenoSrc(
  tipo: string,
  densidade: Densidade = 1,
  formato: FormatoImagem = 'webp',
): string {
  return arteSrc('terrenos', tipo, densidade, formato);
}

export function arteSrcSet(
  categoria: CategoriaArte,
  nome: string,
  formato: FormatoImagem = 'webp',
): string {
  return ([1, 2, 3] as const)
    .map((densidade) => `${arteSrc(categoria, nome, densidade, formato)} ${densidade}x`)
    .join(', ');
}

export const arte = {
  selo: '/arte/selo.svg',
  vale: '/arte/vale@1x.webp',
  valeSrcSet: '/arte/vale@1x.webp 480w, /arte/vale@2x.webp 960w, /arte/vale@3x.webp 1440w',
} as const;
