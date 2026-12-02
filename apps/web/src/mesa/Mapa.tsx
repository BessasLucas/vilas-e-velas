import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as EventoPonteiro } from 'react';
import type { AcaoLegal, EventoVisivel, Json } from '@vivelas/motor';
import type { SalaPublica, VisaoDinamica } from '@vivelas/protocolo';
import { CORES_ASSENTOS, recursoPorTerreno, resolverMapa, resolverRegras } from '@vivelas/conteudo';
import { densidadeImagem, pecaSrc, terrenoSrc } from './arte';
import { escolherAlvo, objeto, parametroMapa, pontoAlvo } from './dados';
import type { Geografia } from './dados';
import {
  ampliarCamera,
  aproximarAlvos,
  cameraArquipelago,
  cameraRegiaoUtil,
  escalaUtil,
  projetarPonto,
  revelarAlvo,
  descontarSobreposicoes,
} from './camera';
import type { AreaLivre, Camera } from './camera';
import { combinacoesNumero } from './medalhoes';
import { lugaresDisponiveis } from './escolhas';
import {
  mesaTextos as t,
  descricaoPorto,
  nomesTerrenos,
  descreverLugar,
  territorioDescricao,
} from '../textos/mesa';
import { nomeRecurso, nomeElemento } from '../textos';
import { DesenhoPorto, FormaRecurso, SimboloBrasao, nomesBrasoes } from './Icones';
import './mapa.css';

export interface LugarMapa {
  parametro: string;
  valor: Json;
  acao?: AcaoLegal;
  opcoes?: AcaoLegal[];
}
export interface InformacaoMapa {
  titulo: string;
  descricao: string;
  imagem?: string;
}
interface Propriedades {
  geografia: Geografia;
  visao: VisaoDinamica;
  sala: SalaPublica | null;
  assento?: number | null;
  areaLivre?: AreaLivre;
  controlesEm?: HTMLElement | null;
  focoNumero?: { numero: number; pedido: number } | null;
  acao: AcaoLegal | null;
  acoes: AcaoLegal[];
  selecionado: Record<string, Json>;
  eventos: EventoVisivel[];
  aoSelecionar: (lugar: LugarMapa) => void;
  aoInformar: (info: InformacaoMapa) => void;
  aoCancelar: () => void;
}
export function Mapa({
  geografia: g,
  visao,
  sala,
  assento = null,
  areaLivre,
  controlesEm,
  focoNumero,
  acao,
  acoes,
  selecionado,
  eventos,
  aoSelecionar,
  aoInformar,
  aoCancelar,
}: Propriedades) {
  const recipiente = useRef<HTMLDivElement>(null),
    svg = useRef<SVGSVGElement>(null),
    tituloMapa = useRef<HTMLDivElement>(null),
    controles = useRef<HTMLDivElement>(null);
  const [sobreposicoes, setSobreposicoes] = useState<
    Partial<Record<'titulo' | 'controles' | 'narracao', AreaLivre>>
  >({});
  const [tamanho, setTamanho] = useState({ w: 375, h: 540 });
  const [camera, setCamera] = useState<Camera>(() =>
    cameraRegiaoUtil(g, visao, assento, areaLivre ?? { x: 0, y: 0, largura: 375, altura: 540 }),
  );
  const cameraAtual = useRef(camera);
  cameraAtual.current = camera;
  const [aviso, setAviso] = useState(false);
  const [verTudo, setVerTudo] = useState(false);
  const temporizadorAviso = useRef<ReturnType<typeof setTimeout> | null>(null);
  const movimentos = useRef(new Map<number, { x: number; y: number }>());
  const inicio = useRef({ x: 0, y: 0, tempo: 0, moveu: false, longo: false });
  const velocidade = useRef({ x: 0, y: 0 });
  const quadro = useRef(0),
    longo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const livre = descontarSobreposicoes(
    areaLivre ?? { x: 0, y: 0, largura: tamanho.w, altura: tamanho.h },
    sobreposicoes,
  );
  const areaAnterior = useRef(livre);
  const escalaDeTrabalho = escalaUtil(g);
  const visaoGeral = verTudo || camera.escala < escalaDeTrabalho * 0.6;
  const contextoAtual = useRef({ g, visao, assento, livre });
  contextoAtual.current = { g, visao, assento, livre };
  // Fotografias repetidas da mesma geografia não desfazem um gesto de aproximação.
  const identidadeMapa = JSON.stringify(g.terrenos.map((t) => [t.id, t.x, t.y, t.tipo, t.numero]));
  useLayoutEffect(() => {
    const el = recipiente.current;
    if (!el) return;
    const elementos = {
      titulo: tituloMapa.current,
      controles: controlesEm ? null : controles.current,
      narracao: el.parentElement?.querySelector('.narracao'),
    };
    const medir = () => {
      const retangulo = el.getBoundingClientRect();
      const proximas: typeof sobreposicoes = {};
      for (const [nome, elemento] of Object.entries(elementos)) {
        const r = elemento?.getBoundingClientRect();
        if (r?.width && r.height)
          proximas[nome as keyof typeof sobreposicoes] = {
            x: r.left - retangulo.left,
            y: r.top - retangulo.top,
            largura: r.width,
            altura: r.height,
          };
      }
      setSobreposicoes((atual) =>
        JSON.stringify(atual) === JSON.stringify(proximas) ? atual : proximas,
      );
    };
    const obs = new ResizeObserver((entradas) => {
      const entrada = entradas.find((e) => e.target === el);
      if (entrada) {
        const { width: w, height: h } = entrada.contentRect;
        if (w && h) setTamanho((atual) => (atual.w === w && atual.h === h ? atual : { w, h }));
      }
      medir();
    });
    obs.observe(el);
    for (const elemento of Object.values(elementos)) if (elemento) obs.observe(elemento);
    medir();
    return () => obs.disconnect();
  }, [identidadeMapa, controlesEm]);
  useEffect(() => {
    const { g, visao, assento, livre } = contextoAtual.current;
    areaAnterior.current = livre;
    setCamera(cameraRegiaoUtil(g, visao, assento, livre));
    setVerTudo(false);
  }, [identidadeMapa]);
  useEffect(() => {
    const anterior = areaAnterior.current;
    const dx = livre.x + livre.largura / 2 - anterior.x - anterior.largura / 2;
    const dy = livre.y + livre.altura / 2 - anterior.y - anterior.altura / 2;
    areaAnterior.current = livre;
    // Redimensionar ou abrir a folha conserva o zoom e o deslocamento feitos pelo jogador.
    if (dx || dy) setCamera((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
  }, [livre.x, livre.y, livre.largura, livre.altura]);
  const emFundacao = visao.fase === 'preparacao';
  const fundacaoAnterior = useRef(emFundacao);
  useEffect(() => {
    if (fundacaoAnterior.current && !emFundacao) {
      setCamera(cameraRegiaoUtil(g, visao, assento, livre));
      setVerTudo(false);
    }
    fundacaoAnterior.current = emFundacao;
  }, [emFundacao, g, visao, assento, livre]);
  useEffect(() => {
    if (!focoNumero) return;
    const { g, visao, assento, livre } = contextoAtual.current;
    const terrenos = g.terrenos.filter(
      (t) =>
        t.numero === focoNumero.numero &&
        t.vertices.some((id) => visao.construcoes[id]?.dono === assento),
    );
    if (!terrenos.length) return;
    const xs = terrenos.map((t) => t.x),
      ys = terrenos.map((t) => t.y * 0.72);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs);
    const minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const escala = Math.max(
      0.15,
      Math.min(
        escalaUtil(g),
        (livre.largura - 16) / (maxX - minX + 116),
        (livre.altura - 16) / (maxY - minY + 84),
      ),
    );
    cancelAnimationFrame(quadro.current);
    setVerTudo(false);
    setCamera({
      escala,
      x: livre.x + livre.largura / 2 - ((minX + maxX) / 2) * escala,
      y: livre.y + livre.altura / 2 - ((minY + maxY) / 2) * escala,
    });
    svg.current?.focus({ preventScroll: true });
  }, [focoNumero]);
  useEffect(
    () => () => {
      cancelAnimationFrame(quadro.current);
      if (longo.current) clearTimeout(longo.current);
      if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
    },
    [],
  );
  const parametro = acao ? parametroMapa(acao) : null;
  const alvos = useMemo(() => lugaresDisponiveis(g, acoes, acao), [g, acoes, acao]);
  const alvosTela = alvos.map((a) => {
    const aresta = g.arestas[String(a.valor)];
    const segmento = aresta
      ? {
          a: projetarPonto(
            { x: g.vertices[aresta.a]!.x, y: g.vertices[aresta.a]!.y * 0.72 },
            camera,
          ),
          b: projetarPonto(
            { x: g.vertices[aresta.b]!.x, y: g.vertices[aresta.b]!.y * 0.72 },
            camera,
          ),
        }
      : undefined;
    return {
      ...a,
      ...projetarPonto(a, camera),
      ...(segmento ? { segmento } : {}),
    };
  });
  const brasao = (id: number) =>
    sala?.assentos.find((a) => a.assento === id)?.brasao ?? nomesBrasoes[id % 6]!;
  const cor = (id: number) =>
    sala?.assentos.find((a) => a.assento === id)?.cor ??
    CORES_ASSENTOS[id % CORES_ASSENTOS.length]!;
  const alvoSelecionado =
    parametro && selecionado[parametro] !== undefined
      ? pontoAlvo(g, parametro, selecionado[parametro]!)
      : null;
  const alvoX = alvoSelecionado?.x,
    alvoY = alvoSelecionado?.y;
  useEffect(() => {
    if (alvoX === undefined || alvoY === undefined) return;
    cancelAnimationFrame(quadro.current);
    setVerTudo(false);
    setCamera((c) => {
      const alvo = { x: alvoX, y: alvoY };
      const aproximada =
        c.escala < escalaDeTrabalho
          ? ampliarCamera(c, escalaDeTrabalho, projetarPonto(alvo, c))
          : c;
      return revelarAlvo(aproximada, alvo, livre);
    });
  }, [
    alvoX,
    alvoY,
    livre.x,
    livre.y,
    livre.largura,
    livre.altura,
    escalaDeTrabalho,
    tamanho.w,
    tamanho.h,
  ]);
  const tipoPrevia =
    typeof selecionado.peca === 'string'
      ? selecionado.peca
      : acao?.tipo === 'colocarCasaInicial' || acao?.tipo === 'construirCasa'
        ? 'casa'
        : ['evoluir', 'fortificar', 'melhorarCasa', 'construirCabecote'].includes(acao?.tipo ?? '')
          ? 'cabecote'
          : acao?.tipo === 'moverBarco'
            ? 'barco'
            : acao?.tipo === 'moverCavalaria'
              ? 'cavalaria'
              : null;
  const zoom = (fator: number, x = tamanho.w / 2, y = tamanho.h / 2) => {
    cancelAnimationFrame(quadro.current);
    setVerTudo(false);
    setCamera((c) => {
      const s = Math.min(4, Math.max(0.15, c.escala * fator));
      return ampliarCamera(c, s, { x, y });
    });
  };
  function aproximar(toque: { x: number; y: number }, ambiguidade: boolean) {
    cancelAnimationFrame(quadro.current);
    setVerTudo(false);
    setCamera((c) => {
      const aproximada = aproximarAlvos(c, toque, alvos, escalaDeTrabalho);
      const mundo = { x: (toque.x - c.x) / c.escala, y: (toque.y - c.y) / c.escala };
      return revelarAlvo(aproximada, mundo, livre);
    });
    if (ambiguidade) {
      setAviso(true);
      if (temporizadorAviso.current) clearTimeout(temporizadorAviso.current);
      temporizadorAviso.current = setTimeout(() => setAviso(false), 2400);
    }
  }
  const local = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  function inspecionar(x: number, y: number) {
    const c = cameraAtual.current;
    const mundo = { x: (x - c.x) / c.escala, y: (y - c.y) / c.escala };
    const sentinelas = objeto(objeto(visao.modulos.bando).sentinelas);
    const sentinela = Object.entries(sentinelas).find(([id]) => {
      const v = g.vertices[id];
      return v && Math.hypot(v.x - mundo.x, v.y * 0.72 - mundo.y) < 18 / c.escala;
    });
    if (sentinela) {
      const s = objeto(sentinela[1]);
      aoInformar({
        titulo: t.sentinelas,
        descricao: `${sala?.assentos.find((a) => a.assento === s.dono)?.nome ?? t.jogador} · ${t.nivel} ${s.nivel} · ${s.ativa ? t.ativa : t.inativa}`,
      });
      return;
    }
    const ligacao = Object.entries(visao.ligacoes).find(([id, l]) => {
      const p = pontoAlvo(g, 'aresta', id);
      return l.peca && p && Math.hypot(p.x - mundo.x, p.y - mundo.y) < 16 / c.escala;
    });
    if (ligacao) {
      const l = ligacao[1];
      aoInformar({
        titulo: nomeElemento(l.peca ?? ''),
        descricao: sala?.assentos.find((a) => a.assento === l.dono)?.nome ?? t.jogador,
        imagem: pecaSrc(l.peca ?? 'rota', l.dono ?? 0),
      });
      return;
    }
    const terreno = [...g.terrenos].sort(
      (a, b) =>
        Math.hypot(a.x - mundo.x, a.y * 0.72 - mundo.y) -
        Math.hypot(b.x - mundo.x, b.y * 0.72 - mundo.y),
    )[0];
    const porto = g.entrepostos.find(
      (p) => Math.hypot(p.x - mundo.x, p.y * 0.72 - mundo.y) < 25 / c.escala,
    );
    if (porto) {
      aoInformar({
        titulo: `${t.entreposto} de ${nomeRecurso(porto.recurso)}`,
        descricao: descricaoPorto(nomeRecurso(porto.recurso), taxaPorto),
      });
      return;
    }
    const vertice = Object.values(g.vertices).find(
      (v) =>
        visao.construcoes[v.id] && Math.hypot(v.x - mundo.x, v.y * 0.72 - mundo.y) < 19 / c.escala,
    );
    if (vertice) {
      const c = visao.construcoes[vertice.id]!;
      aoInformar({
        titulo: t.construcao,
        descricao: `${sala?.assentos.find((a) => a.assento === c.dono)?.nome ?? t.jogador} · ${t.nivel} ${c.nivel}`,
        imagem: pecaSrc(c.nivel > 1 ? 'cabecote' : 'casa', c.dono),
      });
      return;
    }
    if (terreno && Math.hypot(terreno.x - mundo.x, terreno.y * 0.72 - mundo.y) < 58) {
      aoInformar({
        titulo: nomesTerrenos[terreno.tipo] ?? t.terreno,
        descricao: territorioDescricao(
          nomesTerrenos[terreno.tipo] ?? t.terreno,
          terreno.numero,
          terreno.tipo,
        ),
        imagem: terrenoSrc(terreno.tipo, 2),
      });
      return;
    }
    aoCancelar();
  }
  function descer(e: EventoPonteiro<SVGSVGElement>) {
    cancelAnimationFrame(quadro.current);
    const p = local(e);
    movimentos.current.set(e.pointerId, p);
    svg.current?.setPointerCapture(e.pointerId);
    inicio.current = {
      ...p,
      tempo: performance.now(),
      moveu: movimentos.current.size > 1,
      longo: false,
    };
    velocidade.current = { x: 0, y: 0 };
    if (longo.current) clearTimeout(longo.current);
    if (movimentos.current.size === 1)
      longo.current = setTimeout(() => {
        if (!inicio.current.moveu) {
          inicio.current.longo = true;
          inspecionar(p.x, p.y);
        }
      }, 550);
  }
  function mover(e: EventoPonteiro<SVGSVGElement>) {
    const anterior = movimentos.current.get(e.pointerId);
    if (!anterior) return;
    const p = local(e),
      outros = [...movimentos.current.entries()].filter(([id]) => id !== e.pointerId);
    const dx = p.x - anterior.x,
      dy = p.y - anterior.y;
    if (Math.hypot(p.x - inicio.current.x, p.y - inicio.current.y) > 5) {
      inicio.current.moveu = true;
      if (longo.current) clearTimeout(longo.current);
    }
    if (outros[0]) {
      const o = outros[0][1];
      const distancia = Math.hypot(anterior.x - o.x, anterior.y - o.y);
      if (distancia > 0)
        zoom(Math.hypot(p.x - o.x, p.y - o.y) / distancia, (p.x + o.x) / 2, (p.y + o.y) / 2);
      inicio.current.moveu = true;
    } else if (inicio.current.moveu) {
      setCamera((c) => ({ ...c, x: c.x + dx, y: c.y + dy }));
      velocidade.current = { x: dx, y: dy };
    }
    movimentos.current.set(e.pointerId, p);
  }
  function soltar(e: EventoPonteiro<SVGSVGElement>) {
    if (longo.current) clearTimeout(longo.current);
    movimentos.current.delete(e.pointerId);
    if (e.type === 'pointercancel' || inicio.current.longo) return;
    if (!inicio.current.moveu && movimentos.current.size === 0) {
      const p = local(e);
      if (visaoGeral) {
        aproximar(p, false);
        return;
      }
      const escolha = escolherAlvo(alvosTela, p.x, p.y);
      if (escolha?.tipo === 'aproximar') {
        aproximar(p, true);
      } else if (escolha?.tipo === 'alvo') {
        const alvo = alvos.find((a) => a.id === escolha.alvo.id);
        if (alvo) aoSelecionar(alvo);
      } else inspecionar(p.x, p.y);
    } else if (
      movimentos.current.size === 0 &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      let v = { ...velocidade.current };
      const animar = () => {
        v = { x: v.x * 0.87, y: v.y * 0.87 };
        if (Math.hypot(v.x, v.y) < 0.4) return;
        setCamera((c) => ({ ...c, x: c.x + v.x, y: c.y + v.y }));
        quadro.current = requestAnimationFrame(animar);
      };
      quadro.current = requestAnimationFrame(animar);
    }
  }
  const poligono = (vertices: string[]) =>
    vertices
      .map((id) => {
        const v = g.vertices[id]!;
        return `${v.x},${v.y * 0.72}`;
      })
      .join(' ');
  const cavalaria = objeto(visao.modulos.cavalaria).terreno;
  const novasPecas = new Set(
    eventos.flatMap((e) =>
      'vertice' in e.dados
        ? [String(e.dados.vertice)]
        : 'aresta' in e.dados
          ? [String(e.dados.aresta)]
          : 'destino' in e.dados
            ? [String(e.dados.destino)]
            : [],
    ),
  );
  const dadosRolados = [...eventos].reverse().find((e) => e.tipo === 'dadosRolados');
  const produziu = new Set(
    eventos
      .filter((e) => e.tipo === 'recursosProduzidos')
      .flatMap((e) => (e.tipo === 'recursosProduzidos' ? e.dados.terrenos : [])),
  );
  const densidade = densidadeImagem(116 * camera.escala, 128, globalThis.devicePixelRatio || 1);
  const dados = useMemo(
    () => resolverRegras(visao.regras).definicoes.base.dados,
    [visao.regras.id, visao.regras.versao],
  );
  const taxaPorto = useMemo(
    () => resolverRegras(visao.regras).definicoes.base.taxas.entreposto,
    [visao.regras.id, visao.regras.versao],
  );
  const numerosFortes = useMemo(() => resolverMapa(visao.mapa).numerosFortes, [visao.mapa.id]);
  const escolhendoBarco =
    selecionado.peca === 'barco' ||
    (selecionado.peca === undefined &&
      acao?.alvos?.peca?.length === 1 &&
      acao.alvos.peca[0] === 'barco') ||
    acao?.tipo === 'moverBarco';
  const controlesZoom = (
    <div className="mapa-controles" ref={controles}>
      <button aria-label={t.afastar} onClick={() => zoom(1 / 1.4)}>
        −
      </button>
      <button aria-label={t.aproximar} onClick={() => zoom(1.4)}>
        +
      </button>
    </div>
  );
  return (
    <div
      className="mapa"
      ref={recipiente}
      data-camera-escala={camera.escala}
      data-camera-x={camera.x}
      data-camera-y={camera.y}
      data-visao-geral={visaoGeral}
    >
      <div className="mapa-titulo" ref={tituloMapa}>
        <span>✦</span>
        <div>
          <small>{t.arquipelago}</small>
          <strong>{visao.fase === 'preparacao' ? t.fundacao : t.marca}</strong>
        </div>
      </div>
      <svg
        ref={svg}
        className="mapa-svg"
        viewBox={`0 0 ${tamanho.w} ${tamanho.h}`}
        role="group"
        aria-label={t.mapa}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          const passos: Record<string, [number, number]> = {
            ArrowLeft: [40, 0],
            ArrowRight: [-40, 0],
            ArrowUp: [0, 40],
            ArrowDown: [0, -40],
          };
          const passo = passos[e.key];
          if (passo) {
            e.preventDefault();
            cancelAnimationFrame(quadro.current);
            setCamera((c) => ({ ...c, x: c.x + passo[0], y: c.y + passo[1] }));
          } else if (['+', '=', '-'].includes(e.key)) {
            e.preventDefault();
            zoom(e.key === '-' ? 1 / 1.4 : 1.4);
          } else if (e.key === '0') {
            e.preventDefault();
            cancelAnimationFrame(quadro.current);
            setCamera(
              visaoGeral ? cameraRegiaoUtil(g, visao, assento, livre) : cameraArquipelago(g, livre),
            );
            setVerTudo(!visaoGeral);
          } else if (e.key === 'Escape') aoCancelar();
        }}
        onPointerDown={descer}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onWheel={(e) => {
          const p = local(e);
          zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
        }}
      >
        <image
          className="mar-continuo"
          href={terrenoSrc('mar', 3)}
          width={tamanho.w}
          height={tamanho.h}
          preserveAspectRatio="xMidYMid slice"
          pointerEvents="none"
        />
        <defs>
          {[...new Set(g.terrenos.map((t) => t.tipo))].map((tipo) => (
            <pattern
              id={`textura-${tipo}`}
              key={tipo}
              width="116"
              height="116"
              patternUnits="userSpaceOnUse"
            >
              <image
                href={terrenoSrc(tipo, densidade)}
                width="116"
                height="116"
                preserveAspectRatio="xMidYMid slice"
              />
            </pattern>
          ))}
        </defs>
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.escala})`}>
          <g
            className={`grade-navegavel ${escolhendoBarco ? 'escolhendo-barco' : ''}`}
            pointerEvents="none"
          >
            {Object.values(g.arestas)
              .filter((a) => a.agua)
              .map((a) => (
                <line
                  key={a.id}
                  x1={g.vertices[a.a]!.x}
                  y1={g.vertices[a.a]!.y * 0.72}
                  x2={g.vertices[a.b]!.x}
                  y2={g.vertices[a.b]!.y * 0.72}
                />
              ))}
          </g>
          {g.terrenos.map((terreno) => (
            <g
              key={terreno.id}
              className={produziu.has(terreno.id) ? 'terreno-produzindo' : undefined}
            >
              <polygon
                data-terreno={terreno.id}
                points={poligono(terreno.vertices)}
                fill={`url(#textura-${terreno.tipo})`}
                stroke="#ead8ad"
                strokeWidth="1.5"
              />
              {terreno.id === cavalaria && (
                <polygon
                  points={poligono(terreno.vertices)}
                  fill="#61234055"
                  stroke="#ffe0a0"
                  strokeWidth="3"
                  strokeDasharray="7 3"
                />
              )}
            </g>
          ))}
        </g>
        {g.terrenos.map((terreno) => {
          const escalaMedalhao = Math.min(1.25, camera.escala / escalaDeTrabalho);
          const x = terreno.x * camera.escala + camera.x,
            y = terreno.y * 0.72 * camera.escala + camera.y + 13 * escalaMedalhao;
          const recurso = recursoPorTerreno[terreno.tipo];
          const probabilidade = combinacoesNumero(terreno.numero, dados);
          return (
            <g
              key={terreno.id}
              transform={`translate(${x} ${y}) scale(${escalaMedalhao})`}
              className={`medalhao ${numerosFortes.includes(terreno.numero ?? 0) ? 'frequente' : ''} ${terreno.numero === null ? 'deserto' : ''} ${terreno.id === cavalaria ? 'ocupado' : ''} ${terreno.numero === focoNumero?.numero ? 'numero-consultado' : ''}`}
              data-numero={terreno.numero ?? undefined}
              aria-label={territorioDescricao(
                nomesTerrenos[terreno.tipo] ?? t.terreno,
                terreno.numero,
                terreno.tipo,
              )}
            >
              <circle r="18" />
              <circle r="15.5" className="aro" />
              {terreno.numero !== null ? (
                <>
                  <text y="4">{terreno.numero}</text>
                  {recurso && (
                    <g transform="translate(0 -11) scale(.5)">
                      <FormaRecurso recurso={recurso} />
                    </g>
                  )}
                  <g className="probabilidade" aria-hidden="true">
                    {Array.from({ length: probabilidade }, (_, indice) => (
                      <circle
                        key={indice}
                        cx={(indice - (probabilidade - 1) / 2) * 4}
                        cy="11"
                        r="1.3"
                      />
                    ))}
                  </g>
                </>
              ) : (
                <g className="simbolo-deserto" aria-hidden="true">
                  <circle cx="5" cy="-6" r="3" />
                  <path d="M-11 6Q-5-5 1 4Q7-1 12 6M-11 9H12" />
                </g>
              )}
              {produziu.has(terreno.id) && (
                <text className="colheita" y="-22">
                  ✦
                </text>
              )}
              {terreno.id === cavalaria && (
                <g transform="translate(0 -33)">
                  <PeaoLadrao />
                </g>
              )}
            </g>
          );
        })}
        {g.entrepostos.map((p) => (
          <g
            key={p.id}
            transform={`translate(${p.x * camera.escala + camera.x} ${p.y * 0.72 * camera.escala + camera.y}) scale(${Math.min(1, camera.escala / escalaDeTrabalho)})`}
            className="porto"
            data-porto={p.id}
          >
            <DesenhoPorto recurso={p.recurso} taxa={taxaPorto} />
          </g>
        ))}
        <g transform={`translate(${camera.x} ${camera.y}) scale(${camera.escala})`}>
          {Object.entries(visao.ligacoes).map(([id, l]) => {
            const a = g.arestas[id];
            if (!a || l.dono === null || !l.peca) return null;
            const va = g.vertices[a.a]!,
              vb = g.vertices[a.b]!;
            return (
              <g
                className={`peca-colocada ${novasPecas.has(id) ? 'peca-surgindo' : ''}`}
                key={id}
                data-ligacao={id}
                data-peca={l.peca}
                data-dono={l.dono}
              >
                <DesenhoLigacao
                  peca={l.peca}
                  dono={l.dono}
                  cor={cor(l.dono)}
                  densidade={densidade}
                  a={{ x: va.x, y: va.y * 0.72 }}
                  b={{ x: vb.x, y: vb.y * 0.72 }}
                />
              </g>
            );
          })}
          {Object.entries(visao.construcoes).map(([id, c]) => {
            const v = g.vertices[id];
            if (!v) return null;
            const s = Math.max(0.7, Math.min(1.15, 1 / camera.escala));
            return (
              <g
                className={`peca-colocada ${novasPecas.has(id) ? 'peca-surgindo' : ''}`}
                key={id}
                data-construcao={id}
                data-dono={c.dono}
                transform={`translate(${v.x} ${v.y * 0.72}) scale(${s})`}
              >
                <ellipse cy="3" rx="16" ry="7" fill={cor(c.dono)} stroke="#fff3cd" />
                <image
                  href={pecaSrc(c.nivel > 1 ? 'cabecote' : 'casa', c.dono, densidade)}
                  x="-22"
                  y="-33"
                  width="44"
                  height="38"
                />
                <g transform="translate(17 -25) scale(.55)" color="#fff3ce">
                  <circle r="15" fill={cor(c.dono)} stroke="#132820" strokeWidth="3" />
                  <SimboloBrasao nome={brasao(c.dono)} />
                </g>
                {c.nivel > 2 && (
                  <text className="marca-jogador" x="-14" y="-27">
                    ♜
                  </text>
                )}
              </g>
            );
          })}
          {Object.entries(objeto(objeto(visao.modulos.bando).sentinelas)).map(([id, d]) => {
            const v = g.vertices[id],
              s = objeto(d);
            return v ? (
              <g key={id} transform={`translate(${v.x} ${v.y * 0.72})`}>
                <path
                  d="M-11-22H11V-8L0 2-11-8Z"
                  fill={cor(Number(s.dono))}
                  stroke="#ffe8b5"
                  strokeWidth="2"
                />
                <text className="sentinela-nivel" y="-7">
                  {String(s.nivel)}
                  {s.ativa ? '✦' : ''}
                </text>
              </g>
            ) : null;
          })}
        </g>
        {!visaoGeral &&
          alvosTela.map((a) => {
            const escolhido = parametro && selecionado[parametro] === a.valor;
            const acessibilidade = {
              tabIndex: 0,
              role: 'button',
              'aria-label': descreverLugar(g, a.parametro, a.valor),
              'data-alvo': a.id,
              onKeyDown: (e: React.KeyboardEvent<SVGElement>) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  aoSelecionar(a);
                }
              },
            };
            if (a.segmento) {
              const linha = {
                x1: a.segmento.a.x,
                y1: a.segmento.a.y,
                x2: a.segmento.b.x,
                y2: a.segmento.b.y,
              };
              return (
                <g key={a.id} className={`alvo-aresta ${escolhido ? 'selecionado' : ''}`}>
                  <line {...linha} className="alvo-aresta-contorno" />
                  <line {...linha} className="alvo-aresta-luz" data-aresta-alvo={a.valor} />
                  <rect
                    {...acessibilidade}
                    x={Math.min(linha.x1, linha.x2) - 22}
                    y={Math.min(linha.y1, linha.y2) - 22}
                    width={Math.abs(linha.x2 - linha.x1) + 44}
                    height={Math.abs(linha.y2 - linha.y1) + 44}
                    fill="transparent"
                    stroke="none"
                  />
                </g>
              );
            }
            return (
              <g
                key={a.id}
                transform={`translate(${a.x} ${a.y})`}
                className={`alvo-mapa ${escolhido ? 'selecionado' : ''}`}
              >
                <circle r={escolhido ? 10 : 5} />
                <rect
                  x="-22"
                  y="-22"
                  width="44"
                  height="44"
                  fill="transparent"
                  stroke="none"
                  {...acessibilidade}
                />
              </g>
            );
          })}
        {alvoSelecionado && !visaoGeral && (
          <g
            transform={`translate(${projetarPonto(alvoSelecionado, camera).x} ${projetarPonto(alvoSelecionado, camera).y})`}
            className="previa-mapa"
            data-previa={tipoPrevia ?? acao?.tipo}
            data-mapa-foco={`${parametro}:${String(parametro ? selecionado[parametro] : '')}`}
            color={cor(assento ?? visao.atual)}
            pointerEvents="none"
          >
            <circle className="anel-fundo" r="27" />
            <circle className="anel-selecao" r="25" />
            {tipoPrevia === 'cavalaria' && <PeaoLadrao />}
            {tipoPrevia && !['rota', 'barco', 'cavalaria'].includes(tipoPrevia) && (
              <image
                href={pecaSrc(tipoPrevia, assento ?? visao.atual, densidade)}
                x="-22"
                y="-34"
                width="44"
                height="42"
              />
            )}
            {acao?.tipo === 'fortificar' && (
              <text className="marca-jogador" x="-14" y="-27">
                ♜
              </text>
            )}
            {tipoPrevia &&
              ['rota', 'barco'].includes(tipoPrevia) &&
              (() => {
                const aresta = g.arestas[String(parametro ? selecionado[parametro] : '')];
                if (!aresta) return null;
                const a = projetarPonto(
                  { x: g.vertices[aresta.a]!.x, y: g.vertices[aresta.a]!.y * 0.72 },
                  camera,
                );
                const b = projetarPonto(
                  { x: g.vertices[aresta.b]!.x, y: g.vertices[aresta.b]!.y * 0.72 },
                  camera,
                );
                const centro = projetarPonto(alvoSelecionado, camera);
                return (
                  <DesenhoLigacao
                    peca={tipoPrevia}
                    dono={assento ?? visao.atual}
                    cor={cor(assento ?? visao.atual)}
                    densidade={densidade}
                    a={{ x: a.x - centro.x, y: a.y - centro.y }}
                    b={{ x: b.x - centro.x, y: b.y - centro.y }}
                  />
                );
              })()}
            {tipoPrevia && ['casa', 'cabecote'].includes(tipoPrevia) && (
              <g transform="translate(22 -22) scale(.6)" color="#fff3ce">
                <circle
                  r="15"
                  fill={cor(assento ?? visao.atual)}
                  stroke="#fff3ce"
                  strokeWidth="2"
                />
                <SimboloBrasao nome={brasao(assento ?? visao.atual)} />
              </g>
            )}
          </g>
        )}
      </svg>
      {dadosRolados?.tipo === 'dadosRolados' && (
        <div
          className="dados-evento"
          role="status"
          aria-label={`${t.dado}: ${dadosRolados.dados.dados.join(' · ')}`}
        >
          {dadosRolados.dados.dados.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
      )}
      {controlesEm ? createPortal(controlesZoom, controlesEm) : controlesZoom}
      {aviso && (
        <p className="mapa-aviso" role="status">
          {t.aproxime}
        </p>
      )}
    </div>
  );
}

function PeaoLadrao() {
  return (
    <g className="peao-ladrao" aria-hidden="true">
      <path
        d="M-7 12Q-8 8-4 3L-3-2H3L4 3Q8 8 7 12Z"
        fill="#283c32"
        stroke="#f6e5bd"
        strokeWidth="1.5"
      />
      <circle cy="-5" r="4.5" fill="#283c32" stroke="#f6e5bd" strokeWidth="1.5" />
    </g>
  );
}

/** A estrada usa a arte derivada de estrada.webp; o brasão pertence somente às construções. */
function DesenhoLigacao({
  peca,
  dono,
  cor,
  densidade,
  a,
  b,
}: {
  peca: string;
  dono: number;
  cor: string;
  densidade: 1 | 2 | 3;
  a: { x: number; y: number };
  b: { x: number; y: number };
}) {
  const x = (a.x + b.x) / 2,
    y = (a.y + b.y) / 2;
  const comprimento = Math.hypot(b.x - a.x, b.y - a.y);
  const angulo = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
  if (peca === 'barco')
    return (
      <g transform={`translate(${x} ${y})`}>
        <ellipse
          className="marca-barco"
          cx="0"
          cy="4"
          rx="18"
          ry="6"
          fill={cor}
          stroke="#fff3ce"
          strokeWidth="1.5"
        />
        <image
          className="arte-barco"
          href={pecaSrc('barco', dono, densidade)}
          x="-23"
          y="-35"
          width="46"
          height="46"
        />
      </g>
    );
  return (
    <g transform={`translate(${x} ${y}) rotate(${angulo})`}>
      <line
        x1={-comprimento / 2}
        x2={comprimento / 2}
        y1="0"
        y2="0"
        stroke="#13251f"
        strokeWidth="9"
        strokeLinecap="round"
      />
      <image
        className="arte-rota"
        href={pecaSrc('rota', dono, densidade)}
        x={-comprimento / 2}
        y="-4"
        width={comprimento}
        height="8"
        preserveAspectRatio="none"
      />
      <line
        className="filete-jogador"
        x1={-comprimento / 2}
        x2={comprimento / 2}
        y1="3"
        y2="3"
        stroke={cor}
        strokeWidth="1.5"
        strokeDasharray={[undefined, '9 3', '2 3', '10 3 2 3', '4 3', '12 3 4 3'][dono % 6]}
        strokeLinecap="round"
      />
    </g>
  );
}
