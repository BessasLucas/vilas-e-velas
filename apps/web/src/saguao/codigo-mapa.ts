/** O código representa a semente pública inteira, sem truncamento ou colisões. */
export function codigoDoMapa(semente: number): string {
  return semente.toString(36).toUpperCase();
}
export function sementeDoCodigo(codigo: string): number | null {
  const limpo = codigo.trim();
  if (!/^[0-9a-z]{1,7}$/i.test(limpo)) return null;
  const semente = Number.parseInt(limpo, 36);
  return semente <= 0xffffffff ? semente : null;
}
export function sortearSementeMapa(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0]!;
}
/** Preto/branco oferecem ao menos 4,5:1 sobre qualquer cor da paleta. */
export function contrasteDoBrasao(cor: string): string {
  const canais = [1, 3, 5].map((inicio) => {
    const valor = Number.parseInt(cor.slice(inicio, inicio + 2), 16) / 255;
    return valor <= 0.04045 ? valor / 12.92 : ((valor + 0.055) / 1.055) ** 2.4;
  });
  const luminancia = 0.2126 * canais[0]! + 0.7152 * canais[1]! + 0.0722 * canais[2]!;
  return luminancia > 0.179 ? '#000000' : '#ffffff';
}
