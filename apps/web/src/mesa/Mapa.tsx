import { useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as EventoPonteiro } from 'react';
import type { AcaoLegal, EventoVisivel, Json } from '@vivelas/motor';
import type { SalaPublica, VisaoDinamica } from '@vivelas/protocolo';
import { arteSrc, densidadeImagem, pecaSrc, terrenoSrc } from './arte';
import { escolherAlvo, objeto, parametroMapa, pontoAlvo } from './dados';
import type { Geografia } from './dados';
import {
  mesaTextos as t,
  nomesTerrenos,
  descreverLugar,
  territorioDescricao,
} from '../textos/mesa';
import { nomeRecurso, nomeElemento } from '../textos';
import { SimboloBrasao, nomesBrasoes } from './Icones';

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
  acao: AcaoLegal | null;
  acoes: AcaoLegal[];
  selecionado: Record<string, Json>;
  eventos: EventoVisivel[];
  aoSelecionar: (lugar: LugarMapa) => void;
  aoInformar: (info: InformacaoMapa) => void;
  aoCancelar: () => void;
}
interface Camera {
  x: number;
  y: number;
  escala: number;
}

export function Mapa({
  geografia: g,
  visao,
  sala,
  acao,
  acoes,
  selecionado,
  eventos,
  aoSelecionar,
  aoInformar,
  aoCancelar,
}: Propriedades) {
  const recipiente = useRef<HTMLDivElement>(null),
    svg = useRef<SVGSVGElement>(null);
  const [tamanho, setTamanho] = useState({ w: 375, h: 540 });
  const [camera, setCamera] = useState<Camera>({ x: 187, y: 270, escala: 0.65 });
  const cameraAtual = useRef(camera);
  cameraAtual.current = camera;
  const [aviso, setAviso] = useState(false);
  const movimentos = useRef(new Map<number, { x: number; y: number }>());
  const inicio = useRef({ x: 0, y: 0, tempo: 0, moveu: false, longo: false });
  const velocidade = useRef({ x: 0, y: 0 });
  const quadro = useRef(0),
    longo = useRef<ReturnType<typeof setTimeout> | null>(null);
  const limites = useMemo(() => {
    const vs = Object.values(g.vertices).filter((v) => v.terrenos.length);
    return {
      minX: Math.min(...vs.map((v) => v.x)) - 48,
      maxX: Math.max(...vs.map((v) => v.x)) + 48,
      minY: Math.min(...vs.map((v) => v.y * 0.72)) - 42,
      maxY: Math.max(...vs.map((v) => v.y * 0.72)) + 42,
    };
  }, [g]);
  const enquadrada = (w: number, h: number): Camera => {
    const escala = Math.min(w / (limites.maxX - limites.minX), h / (limites.maxY - limites.minY));
    return {
      x: w / 2 - ((limites.minX + limites.maxX) * escala) / 2,
      y: h / 2 - ((limites.minY + limites.maxY) * escala) / 2,
      escala,
    };
  };
  useEffect(() => {
    const el = recipiente.current;
    if (!el) return;
    const obs = new ResizeObserver(([entrada]) => {
      if (!entrada) return;
      const { width: w, height: h } = entrada.contentRect;
      setTamanho({ w, h });
      setCamera(enquadrada(w, h));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [g]); // A geografia só muda ao entrar em outra partida.
  useEffect(
    () => () => {
      cancelAnimationFrame(quadro.current);
      if (longo.current) clearTimeout(longo.current);
    },
    [],
  );
  const parametro = acao ? parametroMapa(acao) : null;
  const alvos = useMemo(() => {
    const candidatas = acao
      ? [acao]
      : acoes.filter((a) => a.pagavel !== false && !a.motivo && parametroMapa(a));
    const mapa = new Map<string, LugarMapa & { x: number; y: number; id: string }>();
    for (const a of candidatas) {
      const p = parametroMapa(a);
      if (!p) continue;
      for (const valor of a.alvos?.[p] ?? []) {
        const pos = pontoAlvo(g, p, valor);
        if (pos) {
          const id = `${p}:${String(valor)}`;
          const existente = mapa.get(id);
          mapa.set(id, {
            ...pos,
            id,
            parametro: p,
            valor,
            acao: a,
            opcoes: [...(existente?.opcoes ?? []), a],
          });
        }
      }
    }
    return [...mapa.values()];
  }, [acao, acoes, g]);
  const alvosTela = alvos.map((a) => ({
    ...a,
    x: a.x * camera.escala + camera.x,
    y: a.y * camera.escala + camera.y,
  }));
  const brasao = (id: number) =>
    sala?.assentos.find((a) => a.assento === id)?.brasao ?? nomesBrasoes[id % 6]!;
  const cor = (id: number) => sala?.assentos.find((a) => a.assento === id)?.cor ?? '#e8d4a8';
  const zoom = (fator: number, x = tamanho.w / 2, y = tamanho.h / 2) => {
    setCamera((c) => {
      const s = Math.min(4, Math.max(0.3, c.escala * fator)),
        r = s / c.escala;
      return { x: x - (x - c.x) * r, y: y - (y - c.y) * r, escala: s };
    });
  };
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
      aoInformar({ titulo: t.entreposto, descricao: nomeRecurso(porto.recurso) });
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
        descricao: territorioDescricao(nomesTerrenos[terreno.tipo] ?? t.terreno, terreno.numero),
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
      const p = local(e),
        escolha = escolherAlvo(alvosTela, p.x, p.y);
      if (escolha?.tipo === 'aproximar') {
        zoom(1.65, p.x, p.y);
        setAviso(true);
        setTimeout(() => setAviso(false), 1800);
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
  return (
    <div className="mapa" ref={recipiente}>
      <div className="mapa-titulo">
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
        onPointerDown={descer}
        onPointerMove={mover}
        onPointerUp={soltar}
        onPointerCancel={soltar}
        onWheel={(e) => {
          const p = local(e);
          zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
        }}
      >
        <defs>
          {[...new Set(g.terrenos.map((t) => t.tipo)), 'mar'].map((tipo) => (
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
          {g.mares.map((m) => (
            <polygon
              key={`m${m.id}`}
              points={poligono(m.vertices)}
              fill="url(#textura-mar)"
              stroke="#8bb5ae"
              strokeOpacity=".28"
              strokeWidth="1"
            />
          ))}
          {g.terrenos.map((terreno) => (
            <g
              key={terreno.id}
              className={produziu.has(terreno.id) ? 'terreno-produzindo' : undefined}
            >
              <polygon
                points={poligono(terreno.vertices)}
                fill={`url(#textura-${terreno.tipo})`}
                stroke="#ead8ad"
                strokeWidth="1.5"
              />
              <image
                href={arteSrc('marcos', `${terreno.tipo}-${terreno.id % 2 ? 'b' : 'a'}`, densidade)}
                x={terreno.x - 25}
                y={terreno.y * 0.72 - 30}
                width="50"
                height="37"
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
          {Object.entries(visao.ligacoes).map(([id, l]) => {
            const a = g.arestas[id];
            if (!a || l.dono === null || !l.peca) return null;
            const va = g.vertices[a.a]!,
              vb = g.vertices[a.b]!,
              x = (va.x + vb.x) / 2,
              y = (va.y + vb.y) * 0.36;
            return (
              <g className={novasPecas.has(id) ? 'peca-surgindo' : undefined} key={id}>
                <line
                  x1={va.x}
                  y1={va.y * 0.72}
                  x2={vb.x}
                  y2={vb.y * 0.72}
                  stroke="#15231f"
                  strokeWidth="8"
                />
                <line
                  x1={va.x}
                  y1={va.y * 0.72}
                  x2={vb.x}
                  y2={vb.y * 0.72}
                  stroke={cor(l.dono)}
                  strokeWidth="5"
                  strokeDasharray={
                    [undefined, '9 3', '2 3', '10 3 2 3', '4 3', '12 3 4 3'][l.dono % 6]
                  }
                />
                {l.peca === 'rota' && (
                  <image
                    href={pecaSrc('rota', l.dono, densidade)}
                    x={-Math.hypot(vb.x - va.x, (vb.y - va.y) * 0.72) / 2}
                    y={-9}
                    width={Math.hypot(vb.x - va.x, (vb.y - va.y) * 0.72)}
                    height={18}
                    transform={`translate(${x} ${y}) rotate(${(Math.atan2((vb.y - va.y) * 0.72, vb.x - va.x) * 180) / Math.PI})`}
                    preserveAspectRatio="none"
                  />
                )}
                {l.peca === 'barco' && (
                  <image
                    href={pecaSrc('barco', l.dono, densidade)}
                    x={x - 20}
                    y={y - 27}
                    width="40"
                    height="40"
                  />
                )}
                <g
                  transform={`translate(${x + (l.peca === 'barco' ? 12 : 0)} ${y}) scale(${0.35 / camera.escala})`}
                  color="#fff3ce"
                >
                  <circle r="14" fill={cor(l.dono)} stroke="#10251c" strokeWidth="2" />
                  <SimboloBrasao nome={brasao(l.dono)} />
                </g>
              </g>
            );
          })}
          {Object.entries(visao.construcoes).map(([id, c]) => {
            const v = g.vertices[id];
            if (!v) return null;
            const s = Math.max(0.7, Math.min(1.15, 1 / camera.escala));
            return (
              <g
                className={novasPecas.has(id) ? 'peca-surgindo' : undefined}
                key={id}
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
        {g.terrenos.map((terreno) => {
          const x = terreno.x * camera.escala + camera.x,
            y = terreno.y * 0.72 * camera.escala + camera.y + 10;
          return (
            <g
              key={terreno.id}
              transform={`translate(${x} ${y})`}
              className={`medalhao ${terreno.id === cavalaria ? 'ocupado' : ''}`}
            >
              <circle r="15" />
              <circle r="12.5" className="aro" />
              <text y="5">{terreno.numero ?? '–'}</text>
              {produziu.has(terreno.id) && (
                <text className="colheita" y="-22">
                  ✦
                </text>
              )}
              {terreno.id === cavalaria && (
                <image
                  href={arteSrc('pecas', 'cavalaria', densidade)}
                  x="-30"
                  y="-45"
                  width="60"
                  height="25"
                />
              )}
            </g>
          );
        })}
        {g.entrepostos.map((p) => (
          <g
            key={p.id}
            transform={`translate(${p.x * camera.escala + camera.x} ${p.y * 0.72 * camera.escala + camera.y})`}
            className="porto"
          >
            <path d="M-13-13H13V13H-13Z" />
            <text y="5">⚓</text>
          </g>
        ))}
        {alvosTela.map((a) => {
          const escolhido = parametro && selecionado[parametro] === a.valor;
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
                tabIndex={0}
                role="button"
                aria-label={descreverLugar(g, a.parametro, a.valor)}
                data-alvo={a.id}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    aoSelecionar(a);
                  }
                }}
              />
            </g>
          );
        })}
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
      <div className="mapa-controles">
        <button aria-label={t.afastar} onClick={() => zoom(1 / 1.4)}>
          −
        </button>
        <button
          aria-label={t.enquadrar}
          onClick={() => setCamera(enquadrada(tamanho.w, tamanho.h))}
        >
          ⌖
        </button>
        <button aria-label={t.aproximar} onClick={() => zoom(1.4)}>
          +
        </button>
      </div>
      {aviso && (
        <p className="mapa-aviso" role="status">
          {t.aproxime}
        </p>
      )}
    </div>
  );
}
