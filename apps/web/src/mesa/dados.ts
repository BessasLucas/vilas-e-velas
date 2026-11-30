import type { AcaoLegal, Json, Visao } from '@vivelas/motor';
export type Geografia = Visao['geografia'];
export function objeto(valor: Json | undefined): Record<string, Json> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? valor : {};
}
export function lista(valor: Json | undefined): Json[] {
  return Array.isArray(valor) ? valor : [];
}
export function numero(valor: Json | undefined): number {
  return typeof valor === 'number' ? valor : 0;
}
export function parametrosIniciais(acao: AcaoLegal): Record<string, Json> {
  return Object.fromEntries(
    Object.entries(acao.alvos ?? {})
      .filter(([, v]) => v.length === 1)
      .map(([k, v]) => [k, v[0]!]),
  );
}
export function parametroMapa(acao: AcaoLegal): string | null {
  return ['destino', 'vertice', 'aresta', 'terreno'].find((k) => acao.alvos?.[k]?.length) ?? null;
}
export function parametrosCompletos(acao: AcaoLegal, params: Record<string, Json>): boolean {
  return Object.entries(acao.alvos ?? {}).every(([k, v]) =>
    v.some((x) => JSON.stringify(x) === JSON.stringify(params[k])),
  );
}
export function pontoAlvo(
  geo: Geografia,
  parametro: string,
  valor: Json,
): { x: number; y: number } | null {
  if (parametro === 'terreno') {
    const t = geo.terrenos.find((t) => t.id === valor);
    return t ? { x: t.x, y: t.y * 0.72 } : null;
  }
  const id = String(valor);
  const v = geo.vertices[id];
  if (v) return { x: v.x, y: v.y * 0.72 };
  const a = geo.arestas[id];
  if (!a) return null;
  const va = geo.vertices[a.a],
    vb = geo.vertices[a.b];
  return va && vb ? { x: (va.x + vb.x) / 2, y: (va.y + vb.y) * 0.36 } : null;
}
export interface AlvoTela {
  id: string;
  x: number;
  y: number;
  segmento?: { a: { x: number; y: number }; b: { x: number; y: number } };
}
/** Desempate em pixels de tela, independente da escala do mundo. */
export function escolherAlvo(
  alvos: AlvoTela[],
  x: number,
  y: number,
): { tipo: 'alvo'; alvo: AlvoTela } | { tipo: 'aproximar' } | null {
  const proximos = alvos
    .map((alvo) => {
      if (!alvo.segmento) return { alvo, d: Math.hypot(alvo.x - x, alvo.y - y) };
      const { a, b } = alvo.segmento;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const comprimento = dx * dx + dy * dy;
      const fracao = comprimento
        ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / comprimento))
        : 0;
      return { alvo, d: Math.hypot(x - a.x - fracao * dx, y - a.y - fracao * dy) };
    })
    .filter(({ alvo, d }) =>
      alvo.segmento ? d <= 22 : Math.abs(alvo.x - x) <= 22 && Math.abs(alvo.y - y) <= 22,
    )
    .sort((a, b) => a.d - b.d);
  if (!proximos[0]) return null;
  if (proximos[1] && proximos[1].d - proximos[0].d < 6) return { tipo: 'aproximar' };
  return { tipo: 'alvo', alvo: proximos[0].alvo };
}
