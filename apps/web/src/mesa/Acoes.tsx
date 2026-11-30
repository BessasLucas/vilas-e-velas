import type { AcaoLegal, Json } from '@vivelas/motor';
import type { VisaoDinamica } from '@vivelas/protocolo';
import { nomeAcao, nomeElemento, nomeRecurso, descreverRecursos } from '../textos';
import {
  mesaTextos as t,
  confirmarAcao,
  nomesCartas,
  nomesTecnologias,
  progressoDescarte,
  rotuloLugar,
  descreverLugar,
  rotuloParametro,
  tituloAcao,
} from '../textos/mesa';
import { lista, numero, objeto, parametroMapa, parametrosCompletos } from './dados';
import { IconeRecurso } from './Icones';

export function Custo({ custo }: { custo: Record<string, number> | undefined }) {
  return (
    <span className="custo">
      {custo && Object.entries(custo).some(([, n]) => n > 0) ? (
        Object.entries(custo)
          .filter(([, n]) => n > 0)
          .map(([r, n]) => (
            <span key={r} aria-label={`${nomeRecurso(r)}: ${n}`}>
              <IconeRecurso recurso={r} />
              <b>{n}</b>
            </span>
          ))
      ) : (
        <small>{t.semCusto}</small>
      )}
    </span>
  );
}
export function ListaAcoes({
  acoes,
  aoEscolher,
}: {
  acoes: AcaoLegal[];
  aoEscolher: (acao: AcaoLegal) => void;
}) {
  return (
    <div className="lista-acoes">
      {acoes.map((acao, i) => {
        const nome = tituloAcao(acao, nomeAcao(acao.tipo));
        return (
          <button
            key={`${acao.tipo}-${i}`}
            className="acao"
            data-acao={acao.tipo}
            data-detalhe={JSON.stringify(acao.alvos ?? {})}
            onClick={() => aoEscolher(acao)}
            disabled={acao.pagavel === false || !!acao.motivo}
          >
            <span>
              <strong>{nome}</strong>
              {acao.alvos?.dar && <small>{nomeRecurso(String(acao.alvos.dar[0]))}</small>}
              {acao.alvos?.tecnologia && (
                <small>{nomeElemento(String(acao.alvos.tecnologia[0]))}</small>
              )}
              {acao.pagavel === false && <small>{t.faltaRecursos}</small>}
            </span>
            <Custo custo={acao.custo} />
            <span aria-hidden="true">›</span>
          </button>
        );
      })}
    </div>
  );
}

export function formularioValido(acao: AcaoLegal, params: Record<string, Json>): boolean {
  if (!parametrosCompletos(acao, params)) return false;
  if (acao.tipo === 'descartar') {
    const valores = objeto(params.recursos),
      maximos = objeto(acao.limites?.maximos);
    return (
      Object.values(valores).reduce<number>((s, n) => s + numero(n), 0) ===
        acao.limites?.quantidade &&
      Object.entries(valores).every(
        ([r, n]) => Number.isInteger(n) && numero(n) >= 0 && numero(n) <= numero(maximos[r]),
      )
    );
  }
  if (acao.tipo === 'proporTroca') {
    const oferta = objeto(params.oferta),
      pedido = objeto(params.pedido),
      lim = acao.limites ?? {};
    const total = (mao: Record<string, Json>) =>
      Object.values(mao).reduce<number>((s, n) => s + numero(n), 0);
    return (
      total(oferta) >= numero(lim.minimoPorMao) &&
      total(pedido) >= numero(lim.minimoPorMao) &&
      Object.entries(oferta).every(
        ([r, n]) => numero(n) >= 0 && numero(n) <= numero(objeto(lim.ofertaMaxima)[r]),
      ) &&
      Object.entries(pedido).every(
        ([r, n]) =>
          numero(n) >= 0 &&
          numero(n) <= numero(lim.pedidoMaximo) &&
          (!lim.semSobreposicao || !numero(n) || !numero(oferta[r])),
      )
    );
  }
  return true;
}
function Quantidades({
  titulo,
  valor,
  maximos,
  alterar,
}: {
  titulo: string;
  valor: Record<string, Json>;
  maximos: Record<string, Json>;
  alterar: (valor: Record<string, Json>) => void;
}) {
  return (
    <fieldset className="quantidades">
      <legend>{titulo}</legend>
      {Object.entries(maximos).map(([r, maximo]) => (
        <div className="quantidade" key={r}>
          <span>
            <IconeRecurso recurso={r} />
            {nomeRecurso(r)}
          </span>
          <div>
            <button
              type="button"
              aria-label={`${t.diminuir} ${nomeRecurso(r)} ${titulo}`}
              disabled={!numero(valor[r])}
              onClick={() => alterar({ ...valor, [r]: Math.max(0, numero(valor[r]) - 1) })}
            >
              −
            </button>
            <output>{numero(valor[r])}</output>
            <button
              type="button"
              aria-label={`${t.aumentar} ${nomeRecurso(r)} ${titulo}`}
              disabled={numero(valor[r]) >= numero(maximo)}
              onClick={() => alterar({ ...valor, [r]: numero(valor[r]) + 1 })}
            >
              +
            </button>
          </div>
        </div>
      ))}
    </fieldset>
  );
}
interface Props {
  geografia?: import('./dados').Geografia;
  acao: AcaoLegal;
  params: Record<string, Json>;
  visao: VisaoDinamica;
  assento: number | null;
  nomes: Record<number, string>;
  alterar: (params: Record<string, Json>) => void;
  enviar: () => void;
  mostrarLugares: boolean;
}
export function FormularioAcao({
  geografia,
  acao,
  params,
  visao,
  assento,
  nomes,
  alterar,
  enviar,
  mostrarLugares,
}: Props) {
  const eu = visao.jogadores.find((j) => j.id === assento),
    mapa = parametroMapa(acao),
    proposta = objeto(objeto(visao.modulos.comercio).proposta);
  function rotulo(k: string, v: Json) {
    if (k === 'vitima' || k === 'parceiro') return nomes[Number(v)] ?? t.jogador;
    if (k === 'carta') {
      const carta = objeto(lista(eu?.cartas)[Number(v)]);
      return nomesCartas[String(carta.tipo)] ?? t.carta;
    }
    if (k === 'tecnologia') return nomesTecnologias[String(v)] ?? nomeElemento(String(v));
    if (k === mapa) return geografia ? descreverLugar(geografia, k, v) : rotuloLugar(v);
    if (k === 'aceita') return v ? t.aceitar : t.recusar;
    return nomeElemento(String(v));
  }
  return (
    <form
      id="formulario-acao"
      onSubmit={(e) => {
        e.preventDefault();
        if (formularioValido(acao, params)) enviar();
      }}
    >
      {acao.tipo === 'descartar' && (
        <>
          <p className="instrucao">
            {progressoDescarte(
              Object.values(objeto(params.recursos)).reduce<number>((s, n) => s + numero(n), 0),
              numero(acao.limites?.quantidade),
            )}
          </p>
          <Quantidades
            titulo={t.descarte}
            valor={objeto(params.recursos)}
            maximos={objeto(acao.limites?.maximos)}
            alterar={(v) => alterar({ ...params, recursos: v })}
          />
        </>
      )}
      {acao.tipo === 'proporTroca' && (
        <>
          <Quantidades
            titulo={t.suaOferta}
            valor={objeto(params.oferta)}
            maximos={objeto(acao.limites?.ofertaMaxima)}
            alterar={(v) => alterar({ ...params, oferta: v })}
          />
          <Quantidades
            titulo={t.seuPedido}
            valor={objeto(params.pedido)}
            maximos={Object.fromEntries(
              lista(acao.limites?.recursos).map((r) => [
                String(r),
                acao.limites?.pedidoMaximo ?? 0,
              ]),
            )}
            alterar={(v) => alterar({ ...params, pedido: v })}
          />
        </>
      )}
      {acao.tipo === 'responderTroca' && (
        <div className="oferta-troca">
          <p className="sobrelinha">{nomes[Number(proposta.de)]}</p>
          <div>
            <small>{t.oferta}</small>
            <strong>{descreverRecursos(proposta.oferta)}</strong>
          </div>
          <div>
            <small>{t.pedido}</small>
            <strong>{descreverRecursos(proposta.pedido)}</strong>
          </div>
          <p>
            {t.recursos}: {descreverRecursos(eu?.recursos)}
          </p>
          {!acao.alvos?.aceita?.includes(true) && <p>{t.trocaSemRecursos}</p>}
        </div>
      )}
      {Object.entries(acao.alvos ?? {})
        .filter(([k, valores]) => (k !== mapa || mostrarLugares) && valores.length > 0)
        .map(([k, valores]) => (
          <fieldset key={k} className="opcoes-parametro">
            <legend>{rotuloParametro(k)}</legend>
            {valores.length > 8 ? (
              <select
                aria-label={rotuloParametro(k)}
                value={params[k] === undefined ? '' : JSON.stringify(params[k])}
                onChange={(e) => {
                  if (e.target.value)
                    alterar({ ...params, [k]: JSON.parse(e.target.value) as Json });
                }}
              >
                <option value="">{t.selecionar}</option>
                {valores.map((v, i) => (
                  <option key={i} value={JSON.stringify(v)}>
                    {rotulo(k, v)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="opcoes-botoes">
                {valores.map((v, i) => (
                  <button
                    key={i}
                    type="button"
                    aria-pressed={params[k] === v}
                    className={params[k] === v ? 'escolhido' : ''}
                    data-parametro={k}
                    data-valor={JSON.stringify(v)}
                    onClick={() => alterar({ ...params, [k]: v })}
                  >
                    {['recurso', 'dar', 'receber'].includes(k) && (
                      <IconeRecurso recurso={String(v)} />
                    )}{' '}
                    {rotulo(k, v)}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        ))}
      {acao.custo && (
        <div className="custo-confirmacao">
          <span>{t.custo}</span>
          <Custo custo={acao.custo} />
        </div>
      )}
      {!mapa &&
        acao.tipo !== 'descartar' &&
        acao.tipo !== 'proporTroca' &&
        acao.tipo !== 'responderTroca' && (
          <p className="instrucao">{confirmarAcao(tituloAcao(acao, nomeAcao(acao.tipo)))}</p>
        )}
    </form>
  );
}
