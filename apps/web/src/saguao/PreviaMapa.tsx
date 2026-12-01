import { useEffect, useId, useRef, useState } from 'react';
import type { EstiloMapa } from '@vivelas/conteudo';
import { descricoesEstilosMapa, nomeElemento } from '../textos/index.js';
import { textosPreparacao as t } from '../textos/preparacao.js';
import { codigoDoMapa, sementeDoCodigo, sortearSementeMapa } from './codigo-mapa.js';
import type { GeografiaPrevia, PedidoPrevia } from './previa-geracao.js';

export const estilosPreparacao: readonly (EstiloMapa | 'sorteado')[] = [
  'sorteado',
  'marAberto',
  'terraFirme',
  'ilhasIrmas',
  'cordilheira',
  'passagem',
  'sertao',
];
const cores: Record<string, string> = {
  floresta: '#46743b',
  barreiro: '#bc714f',
  campina: '#d1b548',
  pasto: '#a4bb69',
  pedreira: '#92959b',
  garimpo: '#f0c754',
  deserto: '#d5c6a0',
};
function hexagono(x: number, y: number, raio: number): string {
  return Array.from({ length: 6 }, (_, indice) => {
    const angulo = ((indice * 60 - 30) * Math.PI) / 180;
    return `${x + raio * Math.cos(angulo)},${y + raio * Math.sin(angulo)}`;
  }).join(' ');
}

export function DesenhoPrevia({ geografia }: { geografia: GeografiaPrevia }) {
  const primeira = geografia.terrenos[0]!;
  const vertice = geografia.vertices[primeira.vertices[0]!]!;
  const raio = Math.hypot(vertice.x - primeira.x, vertice.y - primeira.y);
  const celulas = [...geografia.terrenos, ...geografia.mares];
  const xs = celulas.map((celula) => celula.x),
    ys = celulas.map((celula) => celula.y);
  const minimoX = Math.min(...xs) - raio,
    minimoY = Math.min(...ys) - raio;
  const largura = Math.max(...xs) + raio - minimoX,
    altura = Math.max(...ys) + raio - minimoY;
  return (
    <svg role="img" aria-label={t.previa} viewBox={`${minimoX} ${minimoY} ${largura} ${altura}`}>
      {geografia.mares.map((mar) => (
        <polygon key={`m${mar.id}`} points={hexagono(mar.x, mar.y, raio)} fill="#173e48" />
      ))}
      {geografia.terrenos.map((terreno) => (
        <g key={terreno.id}>
          <polygon
            points={hexagono(terreno.x, terreno.y, raio)}
            fill={cores[terreno.tipo]}
            stroke="#e1d3a3"
            strokeWidth="1"
          />
          {terreno.numero !== null && (
            <text
              x={terreno.x}
              y={terreno.y + 8}
              textAnchor="middle"
              fill="#15251c"
              fontSize="24"
              fontWeight="700"
            >
              {terreno.numero}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function PreviaMapa({
  mapa,
  estilo,
  sementeMapa,
  alterar,
  editavel = true,
  aoValidar,
}: PedidoPrevia & {
  alterar: (valor: Partial<Pick<PedidoPrevia, 'estilo' | 'sementeMapa'>>) => void;
  editavel?: boolean;
  aoValidar?: (valido: boolean) => void;
}) {
  const id = useId();
  const campoCodigo = useRef<HTMLInputElement>(null);
  const [codigo, setCodigo] = useState(codigoDoMapa(sementeMapa));
  const [resultado, setResultado] = useState<{
    chave: string;
    geografia?: GeografiaPrevia;
    erro?: boolean;
  } | null>(null);
  const chave = `${mapa}/${estilo}/${sementeMapa}`;
  useEffect(() => {
    // Uma fotografia atrasada da sala não pode interromper um código ainda sendo digitado.
    if (editavel && document.activeElement === campoCodigo.current) return;
    setCodigo(codigoDoMapa(sementeMapa));
    campoCodigo.current?.setCustomValidity('');
  }, [sementeMapa, editavel]);
  useEffect(() => {
    let worker: Worker | undefined;
    let cancelado = false;
    // Encerrar o Worker anterior cancela também uma geração grande ultrapassada.
    const espera = setTimeout(() => {
      try {
        worker = new Worker(new URL('./previa.worker.ts', import.meta.url), { type: 'module' });
        worker.onmessage = (
          evento: MessageEvent<{ geografia?: GeografiaPrevia; erro?: boolean }>,
        ) => {
          if (!cancelado) setResultado({ chave, ...evento.data });
          worker?.terminate();
        };
        worker.onerror = () => {
          if (!cancelado) setResultado({ chave, erro: true });
          worker?.terminate();
        };
        worker.postMessage({ mapa, estilo, sementeMapa });
      } catch {
        if (!cancelado) setResultado({ chave, erro: true });
      }
    }, 120);
    return () => {
      cancelado = true;
      clearTimeout(espera);
      worker?.terminate();
    };
  }, [chave, mapa, estilo, sementeMapa]);
  const atual = resultado?.chave === chave ? resultado : null;
  const codigoValido = sementeDoCodigo(codigo) !== null;
  useEffect(() => {
    aoValidar?.(codigoValido);
  }, [codigoValido, aoValidar]);
  return (
    <section className="preparacao-mapa" aria-label={t.previa}>
      <label>
        {t.estilo}
        <select
          value={estilo}
          disabled={!editavel}
          aria-describedby={`${id}-estilo`}
          onChange={(evento) => alterar({ estilo: evento.target.value as PedidoPrevia['estilo'] })}
        >
          {estilosPreparacao.map((item) => (
            <option key={item} value={item}>
              {nomeElemento(item)}
            </option>
          ))}
        </select>
      </label>
      <p id={`${id}-estilo`} className="preparacao-ajuda">
        {estilo === 'sorteado' ? t.surpresa : descricoesEstilosMapa[estilo]}
      </p>
      <div
        className="preparacao-desenho"
        aria-busy={!atual}
        data-codigo-mapa={codigoDoMapa(sementeMapa)}
        data-estilo-mapa={atual?.geografia?.estilo ?? estilo}
      >
        {atual?.geografia ? (
          <DesenhoPrevia geografia={atual.geografia} />
        ) : (
          <p role="status">{atual?.erro ? t.falhaPrevia : t.preparando}</p>
        )}
      </div>
      {atual?.geografia && estilo === 'sorteado' && (
        <p className="preparacao-ajuda">
          {nomeElemento(atual.geografia.estilo)} · {descricoesEstilosMapa[atual.geografia.estilo]}
        </p>
      )}
      <div className="preparacao-codigo">
        <label>
          {t.codigo}
          <input
            ref={campoCodigo}
            required
            value={codigo}
            readOnly={!editavel}
            maxLength={7}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={!codigoValido}
            aria-describedby={`${id}-codigo`}
            onChange={(evento) => {
              const valor = evento.target.value.toUpperCase();
              setCodigo(valor);
              const semente = sementeDoCodigo(valor);
              evento.currentTarget.setCustomValidity(semente === null ? t.codigoInvalido : '');
              if (semente !== null) alterar({ sementeMapa: semente });
            }}
          />
        </label>
        {editavel && (
          <button type="button" onClick={() => alterar({ sementeMapa: sortearSementeMapa() })}>
            {t.sortear}
          </button>
        )}
      </div>
      <p id={`${id}-codigo`} className="preparacao-ajuda" role={codigoValido ? undefined : 'alert'}>
        {codigoValido ? t.codigoAjuda : t.codigoInvalido}
      </p>
    </section>
  );
}
