import type { CSSProperties } from 'react';
import type { Json } from '@vivelas/motor';
import type { EstadoMesa } from '../armazem';
import { mesaTextos } from '../textos/mesa';
import { resumosTextos as t } from '../textos/resumos';
import { Brasao } from './Icones';
import { lista, numero, objeto } from './dados';
import { metaVitoria, origemDosPontos } from './pontos';
import { parcelasTextos } from '../textos/pontos';

/** A série é pública. Só a última amostra usa os pontos revelados pelo motor no fim. */
export function seriePontos(estado: EstadoMesa): number[][] {
  const visao = estado.visao;
  if (!visao) return [];
  const historia = lista(objeto(visao.modulos.estatisticas).historicoPontos).map((amostra) =>
    visao.jogadores.map((_, indice) => numero(lista(amostra)[indice])),
  );
  return [
    ...historia,
    visao.jogadores.map((jogador) =>
      numero(visao.fase === 'fim' ? (jogador.pontosFinais ?? jogador.pontos) : jogador.pontos),
    ),
  ];
}

/**
 * A rolagem mais recente: a do turno em curso, ou a última que passou pelos eventos.
 * O motor apaga os dados ao encerrar o turno, e a mesa continua mostrando o que saiu.
 */
export function ultimaRolagem(
  estado: EstadoMesa,
): { jogador: number | null; dados: number[]; soma: number; anterior: boolean } | null {
  const atuais = lista(objeto(estado.visao?.modulos.producao).dados).map(numero);
  const soma = (dados: number[]) => dados.reduce((a, b) => a + b, 0);
  if (atuais.length)
    return {
      jogador: estado.visao?.atual ?? null,
      dados: atuais,
      soma: soma(atuais),
      anterior: false,
    };
  const evento = [...estado.eventos].reverse().find((e) => e.tipo === 'dadosRolados');
  const dados = evento ? lista(objeto(evento.dados).dados).map(numero) : [];
  if (!evento || !dados.length) return null;
  // Rolagem de um turno que já acabou: continua à vista, esmaecida, até a próxima.
  return {
    jogador: numero(objeto(evento.dados).jogador),
    dados,
    soma: soma(dados),
    anterior: evento.turno !== estado.visao?.turno,
  };
}

const facesDado = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export function UltimosDados({ estado }: { estado: EstadoMesa }) {
  const rolagem = ultimaRolagem(estado);
  if (!rolagem) return null;
  const quem =
    estado.sala?.assentos.find((a) => a.assento === rolagem.jogador)?.nome ?? mesaTextos.jogador;
  return (
    <span
      className="ultimos-dados"
      role="img"
      aria-label={t.ultimosDados(quem, rolagem.dados, rolagem.soma)}
      title={t.ultimosDados(quem, rolagem.dados, rolagem.soma)}
      data-soma={rolagem.soma}
      data-anterior={rolagem.anterior || undefined}
    >
      {rolagem.dados.map((d, i) => (
        <i key={i} aria-hidden="true">
          {facesDado[d] ?? d}
        </i>
      ))}
      <b aria-hidden="true">{rolagem.soma}</b>
    </span>
  );
}

/**
 * A ordem sorteada nos dados, à vista durante toda a fundação. Sem isso os bots fundam em
 * segundos, a frase do sorteio some da narração e parece que o jogador sempre começa.
 */
/** Todas as rolagens que a mesa recebeu, da mais recente para a mais antiga. */
export function historicoDados(estado: EstadoMesa) {
  return [...estado.eventos]
    .filter((e) => e.tipo === 'dadosRolados')
    .reverse()
    .map((e) => {
      const dados = lista(objeto(e.dados).dados).map(numero);
      return {
        n: e.n,
        turno: e.turno,
        jogador: numero(objeto(e.dados).jogador),
        dados,
        soma: dados.reduce((a, b) => a + b, 0),
      };
    });
}

/**
 * Placar dos dados sobre o mapa: a rolagem atual em destaque, de quem foi, e as rolagens
 * das rodadas anteriores, para ninguém perder o número que saiu.
 */
export function PlacarDados({ estado }: { estado: EstadoMesa }) {
  const atual = ultimaRolagem(estado);
  if (!atual) return null;
  const anteriores = historicoDados(estado)
    .filter((r, i) => i > 0 || r.turno !== estado.visao?.turno || atual.anterior)
    .slice(atual.anterior ? 1 : 0, (atual.anterior ? 1 : 0) + 6);
  const assento = (id: number | null) => estado.sala?.assentos.find((a) => a.assento === id);
  const nome = (id: number | null) =>
    id === estado.assento ? mesaTextos.voce : (assento(id)?.nome ?? mesaTextos.jogador);
  return (
    <section
      className="placar-dados"
      aria-label={t.placarDados}
      data-anterior={atual.anterior || undefined}
      data-soma={atual.soma}
    >
      <div
        className="placar-atual"
        role="img"
        aria-label={t.rolouAgora(nome(atual.jogador), atual.dados, atual.soma)}
      >
        <span className="placar-dados-faces" aria-hidden="true">
          {atual.dados.map((d, i) => (
            <i key={i}>{facesDado[d] ?? d}</i>
          ))}
        </span>
        <b aria-hidden="true">{atual.soma}</b>
        <small aria-hidden="true" style={{ borderColor: assento(atual.jogador)?.cor ?? '#ecd29c' }}>
          {nome(atual.jogador)}
        </small>
      </div>
      {anteriores.length > 0 && (
        <ol className="placar-historico">
          {anteriores.map((r) => (
            <li
              key={r.n}
              data-soma={r.soma}
              style={{ borderColor: assento(r.jogador)?.cor ?? '#ecd29c' }}
              aria-label={t.rolagemAnterior(nome(r.jogador), r.soma, r.turno)}
            >
              {r.soma}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function OrdemSorteada({ estado }: { estado: EstadoMesa }) {
  const visao = estado.visao;
  const preparacao = objeto(visao?.modulos.preparacao);
  const rodadas = lista(objeto(preparacao.sorteio).rodadas).map((r) => lista(r).map(objeto));
  if (!visao || visao.fase !== 'preparacao' || !rodadas.length) return null;
  const nome = (id: number) =>
    id === estado.assento
      ? mesaTextos.voce
      : (estado.sala?.assentos.find((a) => a.assento === id)?.nome ?? mesaTextos.jogador);
  const soma = (r: Record<string, Json>) =>
    lista(r.dados).reduce<number>((s, d) => s + numero(d), 0);
  const ordem = lista(preparacao.ordem).map(numero).slice(0, visao.jogadores.length);
  const vencedor = numero(objeto(preparacao.sorteio).primeiro);
  const ultimaRodada = rodadas.at(-1)!;
  const somaVencedor = soma(ultimaRodada.find((r) => numero(r.jogador) === vencedor) ?? {});
  const descrever = (rodada: Record<string, Json>[]) =>
    rodada.map((r) => `${nome(numero(r.jogador))} ${soma(r)}`).join(', ');
  return (
    <section className="ordem-sorteada" aria-label={t.ordemSorteada}>
      <strong>{t.ordemSorteada}</strong>
      <p className="ordem-vencedor">{t.quemComeca(nome(vencedor), somaVencedor)}</p>
      <ol>
        {ordem.map((id, i) => {
          const assento = estado.sala?.assentos.find((a) => a.assento === id);
          return (
            <li
              key={id}
              data-jogador={id}
              className={id === estado.assento ? 'eu' : ''}
              aria-label={t.posicaoNaMesa(nome(id), i + 1)}
            >
              <b aria-hidden="true">{t.posicao(i + 1)}</b>
              <Brasao
                indice={id}
                nome={assento?.brasao ?? 'ancora'}
                cor={assento?.cor ?? '#ecd29c'}
              />
              <span aria-hidden="true">{nome(id)}</span>
            </li>
          );
        })}
      </ol>
      <p>{t.dadosDeCada(descrever(rodadas[0]!))}</p>
      {rodadas.slice(1).map((rodada, i) => (
        <p key={i}>
          {t.desempate(
            rodada.map((r) => nome(numero(r.jogador))),
            descrever(rodada),
          )}
        </p>
      ))}
    </section>
  );
}

export function EstatisticaDados({ estado }: { estado: EstadoMesa }) {
  const rolagens = lista(objeto(estado.visao?.modulos.estatisticas).rolagens).map(numero);
  const total = rolagens.reduce((soma, quantidade) => soma + quantidade, 0);
  const teto = Math.max(1, ...rolagens);
  return (
    <section className="estatistica-dados" aria-label={t.dados}>
      <h3>{t.dados}</h3>
      <p>{t.rolagens(total)}</p>
      <ol className="barras-dados">
        {rolagens.map((quantidade, indice) => (
          <li key={indice} aria-label={t.soma(indice + 2, quantidade)}>
            <b aria-hidden="true">{quantidade}</b>
            <span className="trilho-dados" aria-hidden="true">
              <span style={{ height: `${(quantidade / teto) * 100}%` }} />
            </span>
            <span aria-hidden="true">{indice + 2}</span>
          </li>
        ))}
      </ol>
      {!total && <p className="dados-vazios">{t.dadosVazios}</p>}
    </section>
  );
}

const tracos = ['', '9 4', '2 4', '9 3 2 3', '4 4', '12 3 4 3'];
export function GraficoPontos({ estado }: { estado: EstadoMesa }) {
  const visao = estado.visao;
  if (!visao) return null;
  const serie = seriePontos(estado);
  const teto = Math.max(1, ...serie.flat());
  const primeiroTurno = Math.max(1, visao.turno - serie.length + 1);
  const pontoX = (indice: number) => 26 + (indice / Math.max(1, serie.length - 1)) * 282;
  const pontoY = (pontos: number) => 122 - (pontos / teto) * 100;
  return (
    <section className="evolucao-pontos" aria-label={t.evolucao}>
      <h3>{t.evolucao}</h3>
      <svg viewBox="0 0 334 150" role="img" aria-label={t.grafico}>
        <path d="M26 20V122H308" className="eixo-pontos" />
        <text x="20" y="26" textAnchor="end">
          {teto}
        </text>
        <text x="20" y="126" textAnchor="end">
          0
        </text>
        <text x="26" y="145">
          {serie.length > 1 ? primeiroTurno : t.final}
        </text>
        {serie.length > 1 && (
          <text x="308" y="145" textAnchor="end">
            {t.final}
          </text>
        )}
        {visao.jogadores.map((jogador, indice) => {
          const assento = estado.sala?.assentos.find((a) => a.assento === jogador.id);
          const cor = assento?.cor ?? '#ecd29c';
          return (
            <g key={numero(jogador.id)} data-serie-jogador={numero(jogador.id)}>
              <polyline
                fill="none"
                stroke="#e8e1cb"
                strokeWidth="4.5"
                strokeDasharray={tracos[indice % tracos.length]}
                points={serie
                  .map((amostra, i) => `${pontoX(i)},${pontoY(amostra[indice]!)}`)
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke={cor}
                strokeWidth="2.5"
                strokeDasharray={tracos[indice % tracos.length]}
                points={serie
                  .map((amostra, i) => `${pontoX(i)},${pontoY(amostra[indice]!)}`)
                  .join(' ')}
              />
              <circle
                cx={pontoX(serie.length - 1)}
                cy={pontoY(serie.at(-1)![indice]!)}
                r="3.5"
                fill={cor}
                stroke="#f8f2e1"
              />
            </g>
          );
        })}
      </svg>
      <ul className="legenda-pontos">
        {visao.jogadores.map((jogador, indice) => {
          const id = numero(jogador.id),
            assento = estado.sala?.assentos.find((a) => a.assento === id);
          return (
            <li key={id}>
              <Brasao
                indice={id}
                cor={assento?.cor ?? '#ecd29c'}
                nome={assento?.brasao ?? 'ancora'}
              />
              <span>{assento?.nome ?? mesaTextos.jogador}</span>
              <svg viewBox="0 0 30 8" aria-hidden="true">
                <path
                  d="M0 4H30"
                  stroke={assento?.cor ?? '#ecd29c'}
                  strokeWidth="3"
                  strokeDasharray={tracos[indice % tracos.length]}
                />
              </svg>
            </li>
          );
        })}
      </ul>
      <p>{t.pontosRevelados}</p>
      <details className="valores-pontos">
        <summary>{t.tabelaPontos}</summary>
        <div className="tabela-pontos">
          <table>
            <caption>{t.evolucao}</caption>
            <thead>
              <tr>
                <th scope="col">{t.turno}</th>
                {visao.jogadores.map((j) => (
                  <th scope="col" key={numero(j.id)}>
                    {estado.sala?.assentos.find((a) => a.assento === j.id)?.nome ??
                      mesaTextos.jogador}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {serie.map((amostra, indice) => (
                <tr key={indice}>
                  <th scope="row">
                    {indice === serie.length - 1 ? t.final : primeiroTurno + indice}
                  </th>
                  {amostra.map((pontos, jogador) => (
                    <td key={jogador}>{pontos}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function ResumoJogadores({
  estado,
  aoAbrir,
  bloqueado,
}: {
  estado: EstadoMesa;
  aoAbrir: () => void;
  bloqueado: boolean;
}) {
  const jogadores = estado.visao?.jogadores ?? [];
  const meta = estado.visao ? metaVitoria(estado.visao) : 0;
  const donoRede = objeto(estado.visao?.modulos.pontuacao).donoRede;
  const resumo = jogadores.map((jogador) => {
    const id = numero(jogador.id),
      assento = estado.sala?.assentos.find((a) => a.assento === id);
    return {
      id,
      assento,
      pontos: numero(jogador.pontos),
      recursos: numero(jogador.totalRecursos),
      cartas: numero(jogador.totalCartas),
      vez: estado.visao?.atual === id,
      ausente: estado.presenca.some((p) => p.assento === id && !assento?.bot && !p.conectado),
      rede: donoRede === id,
      origem: estado.visao
        ? origemDosPontos(estado.visao, id).parcelas.filter((p) => p.total > 0)
        : [],
    };
  });
  return (
    <button
      className="resumo-jogadores"
      onClick={aoAbrir}
      disabled={bloqueado}
      aria-label={`${t.faixa}. ${resumo.map((j) => t.resumoJogador(j.assento?.nome ?? mesaTextos.jogador, j.pontos, j.recursos, j.cartas, j.vez, j.ausente)).join('; ')}`}
      data-quantidade={jogadores.length}
      style={{ '--jogadores': jogadores.length } as CSSProperties}
    >
      {resumo.map((j) => (
        <span
          key={j.id}
          className={`resumo-jogador ${j.vez ? 'da-vez' : ''} ${j.ausente ? 'ausente' : ''}`}
          data-jogador={j.id}
        >
          <span className="resumo-identidade">
            <Brasao
              indice={j.id}
              nome={j.assento?.brasao ?? 'ancora'}
              cor={j.assento?.cor ?? '#ecd29c'}
            />
            <b>
              {j.pontos}
              <small>/{meta}</small>
            </b>
            {j.rede && (
              <span className="resumo-titulo" title={t.donoRede} aria-hidden="true">
                🛤️
              </span>
            )}
          </span>
          {j.origem.length > 0 && (
            <span className="resumo-origem" aria-hidden="true">
              {j.origem.map((p) => (
                <span key={p.chave} className={p.emRisco ? 'em-risco' : ''}>
                  {parcelasTextos[p.chave].simbolo}
                  {p.total}
                </span>
              ))}
            </span>
          )}
          <span className="resumo-mao">
            <span>
              {j.recursos} <small>{t.recursoCurto}</small>
            </span>
            <span>
              {j.cartas} <small>{t.cartaCurta}</small>
            </span>
          </span>
          {j.vez && (
            <span className="resumo-vez" aria-hidden="true">
              ▸
            </span>
          )}
          {j.ausente && (
            <span className="resumo-ausente" aria-hidden="true">
              ×
            </span>
          )}
        </span>
      ))}
    </button>
  );
}
