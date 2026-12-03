import type { EstadoMesa } from '../armazem';
import { descreverRecursos, nomeElemento, narrarEvento } from '../textos';
import { mesaTextos as t, prazoContrato, premioContrato } from '../textos/mesa';
import { acoesTextos } from '../textos/acoes';
import { resumosTextos } from '../textos/resumos';
import { lista, numero, objeto } from './dados';
import { CartaVisual, cartasDaMao, tecnologiasDaMao } from './Cartas';
import { Brasao } from './Icones';
import { metaVitoria, origemDosPontos, pontosEmDisputa } from './pontos';
import { disputaTextos, parcelaLeitura, parcelasTextos, pontosTextos } from '../textos/pontos';

/**
 * Placar: total contra a meta, de onde vem cada ponto e o que ainda está em disputa.
 * A origem só usa o que a visão mostra; Relíquias dos rivais ficam ocultas até o fim.
 */
export function Placar({ estado }: { estado: EstadoMesa }) {
  const visao = estado.visao;
  if (!visao) return null;
  const meta = metaVitoria(visao);
  const nomeDe = (id: number) =>
    id === estado.assento
      ? t.voce
      : (estado.sala?.assentos.find((a) => a.assento === id)?.nome ?? t.jogador);
  return (
    <div className="placar">
      <p className="placar-meta">
        <strong>{pontosTextos.meta(meta)}</strong>
        <span>{pontosTextos.metaRegra(meta)}</span>
      </p>
      {visao.jogadores.map((j) => {
        const id = numero(j.id),
          a = estado.sala?.assentos.find((a) => a.assento === id);
        const origem = origemDosPontos(visao, id);
        const pontos = numero(j.pontosFinais ?? j.pontosTotais ?? j.pontos);
        const comPontos = origem.parcelas.filter((p) => p.total > 0);
        return (
          <div
            key={id}
            className={`jogador-placar ${id === visao.atual ? 'da-vez' : ''}`}
            data-jogador={id}
          >
            <div className="placar-cabeca">
              <Brasao indice={id} nome={a?.brasao ?? 'ancora'} cor={a?.cor ?? '#e8d4a8'} />
              <div>
                <strong>
                  {a?.nome ?? t.jogador}
                  {id === estado.assento && <small> · {t.voce}</small>}
                </strong>
                {visao.fase === 'fim' && numero(j.pontosFinais) > numero(j.pontos) && (
                  <small>
                    {resumosTextos.revelados(numero(j.pontosFinais) - numero(j.pontos))}
                  </small>
                )}
                <small>
                  {numero(j.totalRecursos)} {t.recursosRival} · {numero(j.totalCartas)}{' '}
                  {t.cartasRival}
                </small>
              </div>
              <b aria-label={pontosTextos.deMeta(pontos, meta)}>
                {pontos}
                <small>/{meta}</small>
              </b>
            </div>
            <div className="placar-barra" aria-hidden="true">
              <span style={{ width: `${Math.min(100, (pontos / meta) * 100)}%` }} />
            </div>
            <ul className="placar-origem" aria-label={pontosTextos.origem}>
              {comPontos.map((p) => {
                const texto = parcelasTextos[p.chave];
                const aviso = p.emRisco
                  ? p.chave === 'maiorRede'
                    ? pontosTextos.podeSerTomado
                    : pontosTextos.emRisco
                  : undefined;
                return (
                  <li
                    key={p.chave}
                    data-parcela={p.chave}
                    className={p.emRisco ? 'em-risco' : ''}
                    aria-label={`${parcelaLeitura(texto.nome, p.quantidade, p.porUnidade, p.total)}${aviso ? `. ${aviso}` : ''}`}
                    title={aviso}
                  >
                    <span aria-hidden="true">{texto.simbolo}</span>
                    <span aria-hidden="true">{texto.nome}</span>
                    <b aria-hidden="true">+{p.total}</b>
                  </li>
                );
              })}
              {!comPontos.length && <li className="vazio">{pontosTextos.semPontos}</li>}
            </ul>
            {origem.ocultas !== null && origem.ocultas > 0 && (
              <small className="placar-ocultas">{pontosTextos.ocultas(origem.ocultas)}</small>
            )}
          </div>
        );
      })}
      <section className="placar-disputa" aria-label={pontosTextos.emDisputa}>
        <h3>{pontosTextos.emDisputa}</h3>
        <ul>
          {pontosEmDisputa(visao).map((d) => (
            <li key={d.chave} data-disputa={d.chave}>
              <span aria-hidden="true">{parcelasTextos[d.chave].simbolo}</span>
              <p>
                {d.chave === 'maiorRede'
                  ? disputaTextos.maiorRede(
                      d.pontos,
                      d.dono === null ? null : nomeDe(d.dono),
                      d.detalhes,
                    )
                  : d.chave === 'defensor'
                    ? disputaTextos.defensor(d.pontos, d.detalhes)
                    : disputaTextos.contratos(d.pontos, d.detalhes)}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
export function Diario({ estado }: { estado: EstadoMesa }) {
  const nomes = Object.fromEntries(estado.sala?.assentos.map((a) => [a.assento, a.nome]) ?? []);
  return (
    <ol className="diario">
      {[...estado.eventos].reverse().map((e) => (
        <li key={e.n}>
          <small>
            {t.turno} {e.turno}
          </small>
          <p>{narrarEvento(e, nomes)}</p>
        </li>
      ))}
      {!estado.eventos.length && <li>{t.semEventos}</li>}
    </ol>
  );
}
export function MaoDetalhada({ estado }: { estado: EstadoMesa }) {
  const cartas = cartasDaMao(estado),
    tecnologias = tecnologiasDaMao(estado);
  return (
    <div className="mao-detalhada">
      <p>{t.seguros}</p>
      <h3>{t.cartasDeAcao}</h3>
      {cartas.length ? (
        <ul className="cartas-grade">
          {cartas.map((c) => (
            <li key={c.indice}>
              <CartaVisual texto={c.texto} tipo={c.tipo} situacao={c.situacao} pronta={c.pronta} />
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.cartasVazias}</p>
      )}
      <h3>{t.tecnologias}</h3>
      {tecnologias.length ? (
        <ul className="cartas-grade">
          {tecnologias.map((texto, i) => (
            <li key={i}>
              <CartaVisual texto={texto} tipo="tecnologia" />
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.tecnologiasVazias}</p>
      )}
    </div>
  );
}
export function Modulos({ estado }: { estado: EstadoMesa }) {
  const v = estado.visao;
  if (!v) return null;
  const bando = objeto(v.modulos.bando),
    contratos = lista(objeto(v.modulos.contratos).abertos);
  return (
    <div className="modulos">
      {v.modulos.bando && (
        <section>
          <h3>{t.bando}</h3>
          <p>
            {t.prazo}: {numero(bando.passo)} ·{' '}
            {bando.dado
              ? `${t.dado}: ${nomeElemento(String(bando.dado))}`
              : acoesTextos.aguardandoDado}
          </p>
          <p>
            {t.sentinelas}: {Object.keys(objeto(bando.sentinelas)).length}
          </p>
        </section>
      )}
      {v.modulos.contratos && (
        <section>
          <h3>{t.contratos}</h3>
          {contratos.map((c) => {
            const d = objeto(c),
              premio = objeto(d.premio);
            return (
              <article className="contrato" key={numero(d.id)}>
                <strong>
                  {t.contrato} {numero(d.id)} · {t.entreposto} {numero(d.entreposto)}
                </strong>
                <p>{descreverRecursos(d.pedido)}</p>
                <small>
                  {t.premio}: {premioContrato(numero(premio.pontos), numero(premio.ouro))} ·{' '}
                  {prazoContrato(numero(d.prazo))}
                </small>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}
