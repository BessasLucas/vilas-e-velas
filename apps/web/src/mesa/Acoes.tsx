import { useId, useState } from 'react';
import { resolverRegras } from '@vivelas/conteudo';
import type { DefinicoesClassico } from '@vivelas/conteudo';
import type { AcaoLegal, Json } from '@vivelas/motor';
import type { SalaPublica, VisaoDinamica } from '@vivelas/protocolo';
import { nomeAcao, nomeElemento, nomeRecurso, descreverRecursos } from '../textos';
import {
  mesaTextos as t,
  confirmarAcao,
  nomesCartas,
  nomesPecas,
  nomesTecnologias,
  progressoDescarte,
  rotuloLugar,
  descreverLugar,
  tituloAcao,
} from '../textos/mesa';
import { lista, numero, objeto, parametroMapa } from './dados';
import { Brasao, IconeRecurso } from './Icones';
import { formularioValido } from './escolhas';
import { textoCarta, textoTecnologia } from '../textos/cartas';
import './cartas.css';
import { acoesDisponiveis } from './escolhas';
export { formularioValido } from './escolhas';
import {
  acoesTextos as a,
  conviteEscolha,
  motivoIndisponivel,
  rotuloEscolha,
} from '../textos/acoes';
import { fichaAcao, fichasTextos, simbolosGrupos } from '../textos/fichas';
import './acoes.css';

/** Com a mão, cada recurso do custo mostra se já está coberto ou se ainda falta. */
export function Custo({
  custo,
  mao,
}: {
  custo: Record<string, number> | undefined;
  mao?: Record<string, Json>;
}) {
  return (
    <span className="custo">
      {custo && Object.entries(custo).some(([, n]) => n > 0) ? (
        Object.entries(custo)
          .filter(([, n]) => n > 0)
          .map(([r, n]) => (
            <span
              key={r}
              aria-label={`${nomeRecurso(r)}: ${n}`}
              className={mao ? (numero(mao[r]) >= n ? 'coberto' : 'falta') : undefined}
            >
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
interface EntradaAcao {
  chave: string;
  nome: string;
  acao?: AcaoLegal;
  detalhe?: string;
  motivo?: string | null;
  abrir?: () => void;
  /** Peça, painel ou tipo que escolhe o símbolo, a recompensa e a caixa de leitura. */
  ficha?: string;
}

/** Qual ficha representa a ação recebida: a peça construída ou o próprio tipo. */
function fichaDe(acao: AcaoLegal): string {
  if (acao.tipo === 'construirLigacao') return acao.alvos?.peca?.[0] === 'barco' ? 'barco' : 'rota';
  const pecas: Record<string, string> = {
    construirCasa: 'casa',
    evoluir: 'cabecote',
    fortificar: 'bastiao',
  };
  return pecas[acao.tipo] ?? acao.tipo;
}

interface ContextoFicha {
  definicoes: DefinicoesClassico | null;
  comBando: boolean;
  mao?: Record<string, Json>;
}

function BotaoAcao({
  entrada,
  aoEscolher,
  contexto,
}: {
  entrada: EntradaAcao;
  aoEscolher: (acao: AcaoLegal) => void;
  contexto: ContextoFicha;
}) {
  const id = useId();
  const ficha = fichaAcao(
    entrada.ficha ?? entrada.acao?.tipo ?? entrada.chave,
    contexto.definicoes,
    contexto.comBando,
  );
  const bloqueada = !!entrada.motivo || (!entrada.acao && !entrada.abrir);
  return (
    <div className={`ficha-acao ${bloqueada ? 'bloqueada' : 'pronta'}`}>
      <button
        className="acao"
        data-acao={entrada.acao?.tipo}
        data-detalhe={entrada.acao ? JSON.stringify(entrada.acao.alvos ?? {}) : undefined}
        disabled={bloqueada}
        aria-describedby={ficha.dica ? id : undefined}
        onClick={() => (entrada.abrir ? entrada.abrir() : entrada.acao && aoEscolher(entrada.acao))}
      >
        <span className="acao-medalha" aria-hidden="true">
          {ficha.simbolo}
        </span>
        <span className="acao-texto">
          <span className="acao-titulo">
            <strong>{entrada.nome}</strong>
            {ficha.recompensa && <em className="acao-recompensa">{ficha.recompensa}</em>}
          </span>
          {entrada.detalhe && <small>{entrada.detalhe}</small>}
          {entrada.motivo && <small className="acao-motivo">{entrada.motivo}</small>}
        </span>
        {entrada.acao?.custo && (
          <Custo custo={entrada.acao.custo} {...(contexto.mao ? { mao: contexto.mao } : {})} />
        )}
        <span className="acao-indicador" aria-hidden="true">
          {bloqueada ? '🔒' : '›'}
        </span>
      </button>
      {ficha.dica && (
        <p className="acao-dica" role="tooltip" id={id}>
          <strong>
            {ficha.simbolo} {entrada.nome}
          </strong>
          {ficha.dica}
        </p>
      )}
    </div>
  );
}

/** O catálogo é apenas apresentação; só as entradas recebidas podem criar uma escolha. */
export function ListaAcoes({
  acoes: recebidas,
  aoEscolher,
  visao,
  assento,
  completa = true,
}: {
  acoes: AcaoLegal[];
  aoEscolher: (acao: AcaoLegal, parametros?: Record<string, Json>) => void;
  visao?: VisaoDinamica;
  assento?: number | null;
  completa?: boolean;
}) {
  const acoes = recebidas.filter(
    (acao) => !['padrao', 'rolar', 'encerrarTurno'].includes(acao.tipo),
  );
  const [sublista, setSublista] = useState<'banco' | 'contratos' | null>(null);
  const mao = objeto(visao?.jogadores.find((j) => j.id === assento)?.recursos);
  const contexto: ContextoFicha = {
    definicoes: visao ? resolverRegras(visao.regras).definicoes : null,
    comBando: !!visao?.modulos.bando,
    ...(visao ? { mao } : {}),
  };
  const botao = (item: EntradaAcao, chave: string | number = item.chave) => (
    <BotaoAcao key={chave} entrada={item} aoEscolher={aoEscolher} contexto={contexto} />
  );
  const bancos = acoes.filter((acao) => acao.tipo === 'trocarBanco');
  const entrada = (acao: AcaoLegal, i: number): EntradaAcao => ({
    chave: `${acao.tipo}-${i}`,
    nome: tituloAcao(acao, nomeAcao(acao.tipo)),
    acao,
    ficha: fichaDe(acao),
    motivo: motivoIndisponivel(acao, mao),
    ...(acao.alvos?.tecnologia ? { detalhe: nomeElemento(String(acao.alvos.tecnologia[0])) } : {}),
    ...(acao.alvos?.contrato ? { detalhe: a.contrato(acao.alvos.contrato[0]!) } : {}),
  });
  const voltar = () => setSublista(null);
  if (sublista === 'banco')
    return (
      <SeletorBanco
        acoes={bancos}
        mao={mao}
        recebidos={visao ? resolverRegras(visao.regras).definicoes.base.recebidosBanco : null}
        aoEscolher={aoEscolher}
        voltar={voltar}
      />
    );
  if (sublista === 'contratos')
    return (
      <div className="contratos-acoes">
        <button onClick={voltar}>{a.voltar}</button>
        <h3>{a.contratos}</h3>
        {lista(objeto(visao?.modulos.contratos).abertos).map((valor) => {
          const contrato = objeto(valor);
          const acao = acoes.find(
            (acao) =>
              acao.tipo === 'entregarContrato' && acao.alvos?.contrato?.includes(contrato.id!),
          );
          return (
            <article className="contrato" key={String(contrato.id)}>
              <strong>{a.contrato(contrato.id!)}</strong>
              <p>
                {t.entreposto} {String(contrato.entreposto)}
              </p>
              <RecursosDaOferta recursos={contrato.pedido} />
              {acao ? botao(entrada(acao, 0)) : <p>{a.semContrato}</p>}
            </article>
          );
        })}
      </div>
    );
  if (!completa)
    return <div className="lista-acoes">{acoes.map((acao, i) => botao(entrada(acao, i), i))}</div>;

  const construir = ['construirLigacao', 'construirCasa', 'evoluir', 'fortificar', 'moverBarco'];
  const defesa = ['recrutar', 'ativar', 'promover', 'moverSentinela', 'expulsarCavalaria'];
  const comercio = ['trocarBanco', 'proporTroca', 'entregarContrato'];
  const cartas = ['comprarCarta', 'jogarCarta'];
  const pesquisa = ['pesquisar', 'pesquisarTecnologia'];
  const agrupadas = new Set([...construir, ...defesa, ...comercio, ...cartas, ...pesquisa]);
  const porTipos = (tipos: string[]) =>
    acoes.filter((acao) => tipos.includes(acao.tipo)).map(entrada);
  const construcao = porTipos(construir);
  const catalogo = [
    { chave: 'rota', nome: nomesPecas.rota!, tipo: 'construirLigacao', peca: 'rota' },
    { chave: 'barco', nome: nomesPecas.barco!, tipo: 'construirLigacao', peca: 'barco' },
    { chave: 'casa', nome: nomesPecas.casa!, tipo: 'construirCasa' },
    { chave: 'cabecote', nome: nomesPecas.cabecote!, tipo: 'evoluir' },
    ...(visao?.modulos.bando
      ? [{ chave: 'bastiao', nome: nomesPecas.bastiao!, tipo: 'fortificar' }]
      : []),
  ];
  for (const item of catalogo) {
    if (
      !acoes.some(
        (acao) => acao.tipo === item.tipo && (!item.peca || acao.alvos?.peca?.includes(item.peca)),
      )
    )
      construcao.push({
        chave: item.chave,
        nome: item.nome,
        motivo: visao?.fase === 'rolar' ? a.antesDosDados : a.indisponivel(item.nome),
      });
  }
  const grupoCartas = porTipos(cartas);
  if (!acoes.some((acao) => acao.tipo === 'jogarCarta'))
    grupoCartas.push({ chave: 'jogarCarta', nome: nomeAcao('jogarCarta'), motivo: a.semCarta });
  if (!acoes.some((acao) => acao.tipo === 'comprarCarta'))
    grupoCartas.push({
      chave: 'comprarCarta',
      nome: nomeAcao('comprarCarta'),
      motivo: visao?.fase === 'rolar' ? a.antesDosDados : a.indisponivel(nomeAcao('comprarCarta')),
    });
  const grupoPesquisa = porTipos(pesquisa);
  if (!grupoPesquisa.length)
    grupoPesquisa.push({ chave: 'pesquisar', nome: nomeAcao('pesquisar'), motivo: a.semPesquisa });
  const grupos: { id: keyof typeof simbolosGrupos; nome: string; entradas: EntradaAcao[] }[] = [
    { id: 'construir', nome: a.construir, entradas: construcao },
    ...(visao?.modulos.bando
      ? [{ id: 'defesa' as const, nome: a.defesa, entradas: porTipos(defesa) }]
      : []),
    {
      id: 'comercio',
      nome: a.comercio,
      entradas: [
        {
          chave: 'banco',
          nome: a.banco,
          abrir: () => setSublista('banco'),
          motivo: bancos.length ? null : a.semOpcao,
        },
        ...porTipos(['proporTroca']),
        ...(visao?.modulos.contratos
          ? [{ chave: 'contratos', nome: a.contratos, abrir: () => setSublista('contratos') }]
          : []),
      ],
    },
    { id: 'cartas', nome: a.cartas, entradas: grupoCartas },
    { id: 'pesquisa', nome: a.pesquisa, entradas: grupoPesquisa },
    {
      id: 'decisao',
      nome: a.decisao,
      entradas: acoes.filter((acao) => !agrupadas.has(acao.tipo)).map(entrada),
    },
  ];
  const livre = (item: EntradaAcao) => !item.motivo && (!!item.acao || !!item.abrir);
  return (
    <div className="grupos-acoes">
      {grupos
        .filter((grupo) => grupo.entradas.length || grupo.id === 'defesa')
        .map((grupo) => {
          const prontas = grupo.entradas.filter(livre).length;
          return (
            <section
              className={`grupo-acoes ${prontas ? 'com-opcoes' : 'sem-opcoes'}`}
              key={grupo.id}
              data-grupo={grupo.id}
              aria-label={grupo.nome}
            >
              <header className="grupo-cabeca">
                <span className="grupo-simbolo" aria-hidden="true">
                  {simbolosGrupos[grupo.id]}
                </span>
                <h3>{grupo.nome}</h3>
                {grupo.entradas.length > 0 && (
                  <small className="grupo-contagem">
                    {prontas
                      ? fichasTextos.disponiveis(prontas, grupo.entradas.length)
                      : fichasTextos.nenhumaDisponivel}
                  </small>
                )}
              </header>
              <div className="lista-acoes">
                {grupo.entradas
                  .sort((x, y) => Number(!livre(x)) - Number(!livre(y)))
                  .map((item) => botao(item))}
                {!grupo.entradas.length && <p>{a.semOpcao}</p>}
              </div>
            </section>
          );
        })}
    </div>
  );
}

function SeletorBanco({
  acoes,
  mao,
  recebidos,
  aoEscolher,
  voltar,
}: {
  acoes: AcaoLegal[];
  mao: Record<string, Json>;
  recebidos: number | null;
  aoEscolher: (acao: AcaoLegal, parametros?: Record<string, Json>) => void;
  voltar: () => void;
}) {
  const [dar, setDar] = useState<string | null>(null);
  const acao = acoes.find((opcao) => opcao.alvos?.dar?.includes(dar));
  return (
    <div className="seletor-banco">
      <button onClick={voltar}>{a.voltar}</button>
      <h3>{a.banco}</h3>
      <fieldset>
        <legend>{a.escolherEntrega}</legend>
        <div className="recursos-banco">
          {acoes.map((opcao) => {
            const recurso = String(opcao.alvos?.dar?.[0]);
            const motivo = motivoIndisponivel(opcao, mao);
            return (
              <button
                key={recurso}
                type="button"
                disabled={!!motivo}
                aria-pressed={dar === recurso}
                onClick={() => {
                  setDar(recurso);
                }}
              >
                <IconeRecurso recurso={recurso} />
                <strong>{nomeRecurso(recurso)}</strong>
                <small>
                  {a.taxa(
                    numero(opcao.limites?.taxa ?? Object.values(opcao.custo ?? {})[0]),
                    recebidos,
                  )}
                </small>
                {motivo && <small>{motivo}</small>}
              </button>
            );
          })}
        </div>
      </fieldset>
      {acao && (
        <fieldset>
          <legend>{a.escolherRecebimento}</legend>
          <div className="recursos-banco">
            {acao.alvos?.receber?.map((recurso) => (
              <button
                key={String(recurso)}
                type="button"
                onClick={() => aoEscolher(acao, { dar: dar!, receber: recurso })}
              >
                <IconeRecurso recurso={String(recurso)} />
                {nomeRecurso(String(recurso))}
              </button>
            ))}
          </div>
        </fieldset>
      )}
    </div>
  );
}

function RecursosDaOferta({ recursos }: { recursos: Json | undefined }) {
  return (
    <strong className="recursos-da-oferta">
      {Object.entries(objeto(recursos))
        .filter(([, n]) => numero(n) > 0)
        .map(([recurso, quantidade]) => (
          <span key={recurso}>
            <IconeRecurso recurso={recurso} />
            {numero(quantidade)} {nomeRecurso(recurso)}
          </span>
        ))}
    </strong>
  );
}

/** Os parceiros e o encerramento são oferecidos apenas pelas ações recebidas. */
export function NegociacaoTroca({
  visao,
  acoes,
  assentos,
  nomes,
  bloqueado,
  enviar,
}: {
  visao: VisaoDinamica;
  acoes: AcaoLegal[];
  assentos: SalaPublica['assentos'];
  nomes: Record<number, string>;
  bloqueado: boolean;
  enviar: (acao: AcaoLegal, parametros?: Record<string, Json>) => void;
}) {
  const proposta = objeto(objeto(visao.modulos.comercio).proposta);
  const respostas = objeto(proposta.respostas);
  const rivais = visao.jogadores.map((j) => numero(j.id)).filter((id) => id !== proposta.de);
  const disponiveis = acoesDisponiveis(acoes);
  const encerrar = disponiveis.find((acao) => acao.tipo === 'cancelarTroca');
  const fechamentos = disponiveis.filter((acao) => acao.tipo === 'fecharTroca');
  const todosRecusaram = rivais.length > 0 && rivais.every((id) => respostas[id] === false);
  return (
    <div className="negociacao-troca">
      <div className="detalhes-negociacao">
        <div className="oferta-negociacao">
          <div>
            <small>{a.entrego}</small>
            <RecursosDaOferta recursos={proposta.oferta} />
          </div>
          <div>
            <small>{a.recebo}</small>
            <RecursosDaOferta recursos={proposta.pedido} />
          </div>
        </div>
        <ul className="respostas-rivais" aria-live="polite">
          {rivais.map((id) => {
            const assento = assentos.find((s) => s.assento === id);
            return (
              <li className="resposta-rival" key={id}>
                <Brasao
                  indice={id}
                  cor={assento?.cor ?? '#e8d4a8'}
                  {...(assento?.brasao ? { nome: assento.brasao } : {})}
                />
                <strong>{nomes[id] ?? t.jogador}</strong>
                <span>
                  {respostas[id] === true
                    ? a.aceitou
                    : respostas[id] === false
                      ? a.recusou
                      : a.aguardandoResposta}
                </span>
              </li>
            );
          })}
        </ul>
        <p role="status">
          {todosRecusaram ? a.todosRecusaram : fechamentos.length ? a.comAceite : a.semAceite}
        </p>
      </div>
      <div className="decisoes-negociacao">
        {fechamentos.flatMap((acao) =>
          (acao.alvos?.parceiro ?? []).map((parceiro) => (
            <button
              key={String(parceiro)}
              className="primario"
              data-acao="fecharTroca"
              data-jogador={String(parceiro)}
              disabled={bloqueado}
              onClick={() => enviar(acao, { parceiro })}
            >
              {a.fecharCom(nomes[Number(parceiro)] ?? t.jogador)}
            </button>
          )),
        )}
        {encerrar && (
          <button data-acao="cancelarTroca" disabled={bloqueado} onClick={() => enviar(encerrar)}>
            {a.encerrarNegociacao}
          </button>
        )}
      </div>
    </div>
  );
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
  assentos?: SalaPublica['assentos'];
  responderTroca?: (aceita: boolean) => void;
  bloqueado?: boolean;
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
  assentos,
  responderTroca,
  bloqueado = false,
}: Props) {
  const eu = visao.jogadores.find((j) => j.id === assento),
    mapa = parametroMapa(acao),
    proposta = objeto(objeto(visao.modulos.comercio).proposta);
  const proponente = assentos?.find((p) => p.assento === proposta.de);
  const podeAceitar = acao.alvos?.aceita?.includes(true) ?? false;
  /** O poder da carta ou da tecnologia, para escolher sabendo o que cada uma faz. */
  function detalhe(k: string, v: Json): string {
    const base = resolverRegras(visao.regras).definicoes.base;
    if (k === 'carta')
      return textoCarta(String(objeto(lista(eu?.cartas)[Number(v)]).tipo), base).poder;
    if (k === 'tecnologia') return textoTecnologia(String(v), base).poder;
    return '';
  }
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
        <>
          <div className="oferta-troca">
            <div className="oferta-proponente">
              <Brasao
                indice={numero(proposta.de)}
                cor={proponente?.cor ?? '#e8d4a8'}
                {...(proponente?.brasao ? { nome: proponente.brasao } : {})}
              />
              <p className="sobrelinha">{a.propostaDe(nomes[numero(proposta.de)] ?? t.jogador)}</p>
            </div>
            <div>
              <small>{t.oferta}</small>
              <RecursosDaOferta recursos={proposta.oferta} />
            </div>
            <div>
              <small>{t.pedido}</small>
              <RecursosDaOferta recursos={proposta.pedido} />
            </div>
            <p>
              {t.recursos}: {descreverRecursos(eu?.recursos)}
            </p>
          </div>
          <div className="respostas-troca">
            <button
              type="button"
              data-parametro="aceita"
              data-valor="false"
              disabled={bloqueado}
              onClick={() => responderTroca?.(false)}
            >
              {a.recusar}
            </button>
            <button
              type="button"
              className="primario"
              data-parametro="aceita"
              data-valor="true"
              disabled={bloqueado || !podeAceitar}
              aria-describedby={!podeAceitar ? 'motivo-aceitar-troca' : undefined}
              onClick={() => responderTroca?.(true)}
            >
              {a.aceitar}
            </button>
          </div>
          {!podeAceitar && (
            <p className="motivo-troca" id="motivo-aceitar-troca">
              {a.semRecursosTroca}
            </p>
          )}
        </>
      )}
      {acao.tipo === 'trocarBanco' && (
        <div className="resumo-banco">
          <span>
            {a.entrego} <Custo custo={acao.custo} />
          </span>
          <span aria-hidden="true">→</span>
          <span>
            {a.recebo} {resolverRegras(visao.regras).definicoes.base.recebidosBanco}{' '}
            {params.receber ? (
              <>
                <IconeRecurso recurso={String(params.receber)} />
                {nomeRecurso(String(params.receber))}
              </>
            ) : (
              a.escolherRecebimento
            )}
          </span>
        </div>
      )}
      {Object.entries(acao.alvos ?? {})
        .filter(
          ([k, valores]) =>
            k !== 'aceita' &&
            (k !== mapa || mostrarLugares) &&
            valores.length > 0 &&
            !(valores.length === 1 && ['peca', 'origem', 'dar'].includes(k)),
        )
        .map(([k, valores]) => (
          <fieldset key={k} className="opcoes-parametro">
            <legend>{rotuloEscolha(k, acao.tipo)}</legend>
            {valores.length > 8 ? (
              <select
                aria-label={rotuloEscolha(k, acao.tipo)}
                value={params[k] === undefined ? '' : JSON.stringify(params[k])}
                onChange={(e) => {
                  if (e.target.value)
                    alterar({ ...params, [k]: JSON.parse(e.target.value) as Json });
                }}
              >
                <option value="">{conviteEscolha(k, acao.tipo)}</option>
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
                    className={`${params[k] === v ? 'escolhido' : ''} ${detalhe(k, v) ? 'com-detalhe' : ''}`}
                    data-parametro={k}
                    data-valor={JSON.stringify(v)}
                    onClick={() => alterar({ ...params, [k]: v })}
                  >
                    {['recurso', 'dar', 'receber'].includes(k) && (
                      <IconeRecurso recurso={String(v)} />
                    )}{' '}
                    {rotulo(k, v)}
                    {detalhe(k, v) && <small className="opcao-detalhe">{detalhe(k, v)}</small>}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        ))}
      {acao.custo && acao.tipo !== 'trocarBanco' && (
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
