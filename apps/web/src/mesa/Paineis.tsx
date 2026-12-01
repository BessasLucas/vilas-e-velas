import type { EstadoMesa } from '../armazem';
import { descreverRecursos, nomeElemento, narrarEvento } from '../textos';
import { mesaTextos as t, nomesCartas, nomesTecnologias, prazoContrato } from '../textos/mesa';
import { acoesTextos } from '../textos/acoes';
import { resumosTextos } from '../textos/resumos';
import { lista, numero, objeto } from './dados';
import { Brasao } from './Icones';

export function Placar({ estado }: { estado: EstadoMesa }) {
  return (
    <div className="placar">
      {estado.visao?.jogadores.map((j) => {
        const id = numero(j.id),
          a = estado.sala?.assentos.find((a) => a.assento === id);
        return (
          <div key={id} className={`jogador-placar ${id === estado.visao?.atual ? 'da-vez' : ''}`}>
            <Brasao indice={id} nome={a?.brasao ?? 'ancora'} cor={a?.cor ?? '#e8d4a8'} />
            <div>
              <strong>
                {a?.nome ?? t.jogador}
                {id === estado.assento && <small> · {t.voce}</small>}
              </strong>
              {estado.visao?.fase === 'fim' && numero(j.pontosFinais) > numero(j.pontos) && (
                <small>{resumosTextos.revelados(numero(j.pontosFinais) - numero(j.pontos))}</small>
              )}
              <small>
                {numero(j.totalRecursos)} {t.recursosRival} · {numero(j.totalCartas)}{' '}
                {t.cartasRival}
              </small>
            </div>
            <b>
              {numero(j.pontosFinais ?? j.pontosTotais ?? j.pontos)}
              <small>{t.pontos}</small>
            </b>
          </div>
        );
      })}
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
  const eu = estado.visao?.jogadores.find((j) => j.id === estado.assento);
  return (
    <div className="mao-detalhada">
      <p>{t.seguros}</p>
      <h3>{t.cartas}</h3>
      {lista(eu?.cartas).length ? (
        <ul>
          {lista(eu?.cartas).map((c, i) => (
            <li key={i}>{nomesCartas[String(objeto(c).tipo)] ?? t.carta}</li>
          ))}
        </ul>
      ) : (
        <p>{t.cartasVazias}</p>
      )}
      <h3>{t.tecnologias}</h3>
      {lista(eu?.tecnologias).length ? (
        <ul>
          {lista(eu?.tecnologias).map((c, i) => (
            <li key={i}>{nomesTecnologias[String(c)] ?? nomeElemento(String(c))}</li>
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
                  {t.premio}: {numero(premio.pontos)} {t.pontos} ·{' '}
                  {descreverRecursos({ ouro: numero(premio.ouro) })} ·{' '}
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
