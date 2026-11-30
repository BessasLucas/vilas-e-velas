import type { VisaoDinamica } from '@vivelas/protocolo';
import type { Geografia } from './dados';

export interface PontoMapa {
  x: number;
  y: number;
}
export interface Camera extends PontoMapa {
  escala: number;
}
export interface AreaLivre extends PontoMapa {
  largura: number;
  altura: number;
}

export function projetarPonto(ponto: PontoMapa, camera: Camera): PontoMapa {
  return { x: ponto.x * camera.escala + camera.x, y: ponto.y * camera.escala + camera.y };
}

export function larguraHexagono(geografia: Geografia): number {
  const vertices = geografia.terrenos[0]?.vertices.map((id) => geografia.vertices[id]!) ?? [];
  return vertices.length
    ? Math.max(...vertices.map((v) => v.x)) - Math.min(...vertices.map((v) => v.x))
    : 100;
}

/** Um hexágono legível, independentemente do tamanho total do arquipélago. */
export function escalaUtil(geografia: Geografia): number {
  return 100 / larguraHexagono(geografia);
}

export function centroRegiaoUtil(
  geografia: Geografia,
  visao: VisaoDinamica,
  assento: number | null,
): PontoMapa {
  const territorio = Object.entries(visao.construcoes)
    .filter(([, construcao]) => construcao.dono === assento)
    .map(([id]) => geografia.vertices[id])
    .filter((v) => !!v);
  if (visao.fase !== 'preparacao' && territorio.length) {
    const grupos = new Map<number | string, typeof territorio>();
    for (const vertice of territorio) {
      const ilha =
        geografia.terrenos.find((t) => vertice.terrenos.includes(t.id))?.ilha ?? vertice.id;
      grupos.set(ilha, [...(grupos.get(ilha) ?? []), vertice]);
    }
    const principal = [...grupos.values()].sort((a, b) => b.length - a.length)[0]!;
    const centro = {
      x: principal.reduce((s, v) => s + v.x, 0) / principal.length,
      y: principal.reduce((s, v) => s + v.y * 0.72, 0) / principal.length,
    };
    // Centrar numa construção real evita mar vazio entre ilhas ou entre Casas dispersas.
    const ancora = [...principal].sort(
      (a, b) =>
        Math.hypot(a.x - centro.x, a.y * 0.72 - centro.y) -
        Math.hypot(b.x - centro.x, b.y * 0.72 - centro.y),
    )[0]!;
    return { x: ancora.x, y: ancora.y * 0.72 };
  }
  const ilhas = new Map<number, Geografia['terrenos']>();
  for (const terreno of geografia.terrenos.filter((t) => !t.ilhota)) {
    ilhas.set(terreno.ilha, [...(ilhas.get(terreno.ilha) ?? []), terreno]);
  }
  const maior = [...ilhas.values()].sort((a, b) => b.length - a.length)[0] ?? geografia.terrenos;
  return {
    x: maior.reduce((s, t) => s + t.x, 0) / (maior.length || 1),
    y: maior.reduce((s, t) => s + t.y * 0.72, 0) / (maior.length || 1),
  };
}

export function cameraRegiaoUtil(
  geografia: Geografia,
  visao: VisaoDinamica,
  assento: number | null,
  area: AreaLivre,
): Camera {
  const centro = centroRegiaoUtil(geografia, visao, assento);
  const escala = escalaUtil(geografia);
  return {
    x: area.x + area.largura / 2 - centro.x * escala,
    y: area.y + area.altura / 2 - centro.y * escala,
    escala,
  };
}

export function cameraArquipelago(geografia: Geografia, area: AreaLivre): Camera {
  const vertices = Object.values(geografia.vertices);
  const minX = Math.min(...vertices.map((v) => v.x)),
    maxX = Math.max(...vertices.map((v) => v.x)),
    minY = Math.min(...vertices.map((v) => v.y * 0.72)),
    maxY = Math.max(...vertices.map((v) => v.y * 0.72));
  const escala = Math.min((area.largura - 32) / (maxX - minX), (area.altura - 32) / (maxY - minY));
  return {
    x: area.x + area.largura / 2 - ((minX + maxX) * escala) / 2,
    y: area.y + area.altura / 2 - ((minY + maxY) * escala) / 2,
    escala,
  };
}

export function ampliarCamera(camera: Camera, escala: number, toque: PontoMapa): Camera {
  const proporcao = escala / camera.escala;
  return {
    x: toque.x - (toque.x - camera.x) * proporcao,
    y: toque.y - (toque.y - camera.y) * proporcao,
    escala,
  };
}

/** Usa a distância real entre vizinhos: uma ampliação fixa pode continuar ambígua. */
export function aproximarAlvos(
  camera: Camera,
  toque: PontoMapa,
  alvos: PontoMapa[],
  escalaMinima: number,
): Camera {
  const proximos = alvos.filter((alvo) => {
    const tela = projetarPonto(alvo, camera);
    return Math.hypot(tela.x - toque.x, tela.y - toque.y) <= 66;
  });
  let distancia = Infinity;
  for (const [i, a] of proximos.entries()) {
    for (const b of proximos.slice(i + 1)) {
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0) distancia = Math.min(distancia, d);
    }
  }
  // 44 px do alvo e 8 px de respiro entre escolhas vizinhas.
  const escala = Math.max(camera.escala * 1.65, escalaMinima, 52 / distancia);
  return ampliarCamera(camera, escala, toque);
}

/** Mantém peça e anel fora da folha, do título, da narração e dos controles. */
export function revelarAlvo(camera: Camera, alvo: PontoMapa, area: AreaLivre): Camera {
  const p = projetarPonto(alvo, camera);
  const margemX = Math.min(44, area.largura / 2);
  const minX = area.x + margemX,
    maxX = area.x + area.largura - margemX,
    minY = area.y + Math.min(48, area.altura / 2),
    maxY = area.y + area.altura - Math.min(36, area.altura / 2);
  const x = Math.max(minX, Math.min(maxX, p.x)),
    y = Math.max(minY, Math.min(maxY, p.y));
  return { ...camera, x: camera.x + x - p.x, y: camera.y + y - p.y };
}

/** Reserva apenas as faixas ocupadas por controles visíveis dentro da área acima da folha. */
export function descontarSobreposicoes(
  area: AreaLivre,
  elementos: Partial<Record<'titulo' | 'controles' | 'narracao', AreaLivre>>,
): AreaLivre {
  const esquerda = area.x;
  let topo = area.y,
    direita = area.x + area.largura,
    baixo = area.y + area.altura;
  const toca = (r: AreaLivre) =>
    r.x < direita && r.x + r.largura > esquerda && r.y < baixo && r.y + r.altura > topo;
  const titulo = elementos.titulo,
    controles = elementos.controles,
    narracao = elementos.narracao;
  if (titulo && toca(titulo)) topo = Math.min(baixo, titulo.y + titulo.altura + 12);
  if (controles && toca(controles)) direita = Math.max(esquerda, controles.x - 12);
  if (narracao && toca(narracao)) baixo = Math.max(topo, narracao.y - 12);
  return { x: esquerda, y: topo, largura: direita - esquerda, altura: baixo - topo };
}
