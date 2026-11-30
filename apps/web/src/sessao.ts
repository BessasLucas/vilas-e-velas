export interface ReferenciaOnline {
  id: string;
  codigo: string;
  identidadeDev?: string;
}

/** O armazenamento é uma dica de navegação; identidade e assento são reconfirmados pelo servidor. */
export function lerReferenciaOnline(
  serializada: string | null,
  convite: string | null,
  desenvolvimento: boolean,
): ReferenciaOnline | null {
  try {
    const referencia: unknown = JSON.parse(serializada ?? 'null');
    if (!referencia || typeof referencia !== 'object') return null;
    const valor = referencia as Record<string, unknown>;
    if (typeof valor.id !== 'string' || typeof valor.codigo !== 'string') return null;
    if (
      !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(valor.id) ||
      !/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/.test(valor.codigo)
    )
      return null;
    if (convite && convite !== valor.codigo) return null;
    return {
      id: valor.id,
      codigo: valor.codigo,
      ...(desenvolvimento &&
      typeof valor.identidadeDev === 'string' &&
      /^[a-zA-Z0-9._-]{1,80}$/.test(valor.identidadeDev)
        ? { identidadeDev: valor.identidadeDev }
        : {}),
    };
  } catch {
    return null;
  }
}
