import { useId, useLayoutEffect, useRef, useState } from 'react';
import { resolverRegras } from '@vivelas/conteudo';
import type { Recurso, Tecnologia, TipoCarta } from '@vivelas/conteudo';
import type { AcaoLegal, Json } from '@vivelas/motor';
import type { EstadoMesa } from '../armazem';
import { descreverRecursos, nomeRecurso } from '../textos';
import { baralho, detalhesDevelop, detalhesPesquisa, detalhesRecurso } from '../textos/baralho';
import { situacaoCarta, textoCarta, textoTecnologia } from '../textos/cartas';
import { coresRecursos, IconeRecurso } from './Icones';
import { lista, numero, objeto } from './dados';
import './baralho.css';

const recursos: readonly Recurso[] = ['feno', 'pedra', 'ovelha', 'madeira', 'barro', 'ouro'];
const artesDevelop: Record<TipoCarta, string> = {
  safraExtra: 'safra-extra',
  ventoForte: 'vento-forte',
  pedagio: 'pedagio',
  pepita: 'pepita',
  mutirao: 'mutirao',
  reliquia: 'reliquia',
};

function Arte({ arquivo }: { arquivo: string }) {
  return (
    <img
      className="baralho-arte"
      src={`/arte/cartas/${arquivo}.webp`}
      alt=""
      width={640}
      height={960}
      loading="lazy"
      decoding="async"
    />
  );
}

function donoDaMao(estado: EstadoMesa) {
  return estado.visao?.jogadores.find((jogador) => jogador.id === estado.assento);
}

export function MaoIlustrada({
  estado,
  aoConsultar,
  desabilitada = false,
}: {
  estado: EstadoMesa;
  aoConsultar: (recurso: string) => void;
  desabilitada?: boolean;
}) {
  const eu = donoDaMao(estado);
  if (!eu) return null;
  const quantidades = objeto(eu.recursos);
  return (
    <div className="mao-ilustrada" role="group" aria-label={baralho.recursos}>
      {recursos.map((recurso) => {
        const nome = nomeRecurso(recurso);
        const quantidade = numero(quantidades[recurso]);
        return (
          <button
            key={recurso}
            type="button"
            className="baralho-recurso"
            data-recurso={recurso}
            aria-label={baralho.abrirRecurso(nome, quantidade)}
            aria-haspopup="dialog"
            disabled={desabilitada}
            style={{ borderBottomColor: coresRecursos[recurso] }}
            onClick={() => aoConsultar(recurso)}
          >
            <Arte arquivo={recurso} />
            <span className="baralho-contagem" aria-hidden="true">
              <IconeRecurso recurso={recurso} />
              <b>{quantidade}</b>
            </span>
            <span className="baralho-recurso-nome">{nome}</span>
          </button>
        );
      })}
    </div>
  );
}

interface Confirmacao {
  acao: AcaoLegal;
  parametros: Record<string, Json>;
}
interface Face {
  id: string;
  arte: string;
  nome: string;
  poder: string;
  detalhes: string[];
  categoria: string;
  situacao?: string;
  quantidade?: number;
  novas?: number;
  custo?: string;
  cinza?: boolean;
  verbo?: 'jogar' | 'pesquisar' | undefined;
  confirmacao?: Confirmacao | undefined;
}
type TipoColecao = 'develops' | 'pesquisas';
interface PropsColecao {
  estado: EstadoMesa;
  tipo: TipoColecao | null;
  recurso: string | null;
  aoFechar: () => void;
  aoEscolher: (acao: AcaoLegal, parametros?: Record<string, Json>) => void;
}

const disponivel = (acao: AcaoLegal | undefined) =>
  acao !== undefined && acao.pagavel !== false && !acao.motivo;

function formarFaces(estado: EstadoMesa, tipo: TipoColecao | null, recurso: Recurso | null) {
  const visao = estado.visao!;
  const eu = donoDaMao(estado);
  const definicoes = resolverRegras(visao.regras).definicoes;
  const { base } = definicoes;
  if (recurso) {
    const nome = nomeRecurso(recurso);
    const quantidade = numero(objeto(eu?.recursos)[recurso]);
    const face: Face = {
      id: recurso,
      arte: recurso,
      nome,
      categoria: baralho.recurso,
      poder: baralho.suaQuantidade(nome, quantidade),
      detalhes: detalhesRecurso(recurso, base.taxas.ouro),
    };
    return [face];
  }
  if (tipo === 'pesquisas') {
    return (Object.keys(base.tecnologias) as Tecnologia[]).map((id): Face => {
      const { nome, poder } = textoTecnologia(id, base);
      const adquirida = lista(eu?.tecnologias).includes(id);
      const acao = estado.acoes.find(
        (item) => item.tipo === 'pesquisar' && item.alvos?.tecnologia?.includes(id),
      );
      return {
        id,
        arte: id,
        nome,
        poder,
        categoria: baralho.pesquisaPermanente,
        detalhes: detalhesPesquisa(id, definicoes, !!visao.modulos.bando),
        situacao: adquirida
          ? baralho.adquirida
          : disponivel(acao)
            ? baralho.disponivel
            : acao?.pagavel === false
              ? baralho.faltaRecursos
              : baralho.indisponivel,
        cinza: !adquirida,
        custo: descreverRecursos(acao?.custo ?? base.tecnologias[id].custo),
        verbo: adquirida ? undefined : 'pesquisar',
        confirmacao:
          acao && disponivel(acao) && !adquirida
            ? { acao, parametros: { tecnologia: id } }
            : undefined,
      };
    });
  }

  const mao = lista(eu?.cartas).map(objeto);
  const acoes = estado.acoes.filter((acao) => acao.tipo === 'jogarCarta' && disponivel(acao));
  const jaJogou = visao.atual === estado.assento && !!objeto(visao.modulos.cartas).cartaJogada;
  return (Object.keys(base.cartas) as TipoCarta[]).map((id): Face => {
    const { nome, poder } = textoCarta(id, base);
    const passiva = base.cartas[id].passiva;
    const copias = mao.flatMap((carta, indice) => (carta.tipo === id ? [{ carta, indice }] : []));
    const quantidade = copias.length;
    const novas = passiva ? 0 : copias.filter(({ carta }) => carta.turno === visao.turno).length;
    const elegivel = passiva
      ? undefined
      : copias.find(({ indice }) => acoes.some((acao) => acao.alvos?.carta?.includes(indice)));
    const acao = elegivel && acoes.find((acao) => acao.alvos?.carta?.includes(elegivel.indice));
    const situacao = !quantidade
      ? baralho.ausente
      : passiva
        ? situacaoCarta.passiva
        : acao
          ? situacaoCarta.podeJogar
          : novas === quantidade
            ? situacaoCarta.proximoTurno
            : jaJogou
              ? situacaoCarta.jaJogou
              : situacaoCarta.foraDaVez;
    return {
      id,
      arte: artesDevelop[id],
      nome,
      poder,
      categoria: passiva ? baralho.cartaPassiva : baralho.develops,
      detalhes: detalhesDevelop(id, passiva),
      situacao,
      quantidade,
      novas,
      cinza: !quantidade,
      verbo: quantidade && !passiva ? 'jogar' : undefined,
      confirmacao: acao && elegivel ? { acao, parametros: { carta: elegivel.indice } } : undefined,
    };
  });
}

export function ColecaoCartas(props: PropsColecao) {
  const { estado, tipo, recurso, aoFechar } = props;
  const pedido = tipo ?? recurso;
  const sessao = estado.visao ? `${estado.sala?.id ?? ''}:${estado.assento}` : null;
  const anterior = useRef(sessao);
  const [bloqueada, bloquear] = useState(false);
  useLayoutEffect(() => {
    const mudouSessao = anterior.current !== sessao;
    anterior.current = sessao;
    if (!pedido) bloquear(false);
    else if (mudouSessao) {
      bloquear(true);
      aoFechar();
    }
  }, [aoFechar, pedido, sessao]);
  const recursoValido = recursos.find((item) => item === recurso) ?? null;
  if ((!tipo && !recursoValido) || !sessao || bloqueada || !donoDaMao(estado)) return null;
  return <DialogoBaralho key={pedido} {...props} recursoValido={recursoValido} />;
}

function DialogoBaralho({
  estado,
  tipo,
  aoFechar,
  aoEscolher,
  recursoValido,
}: PropsColecao & { recursoValido: Recurso | null }) {
  const idTitulo = useId();
  const idSituacao = useId();
  const dialogo = useRef<HTMLDialogElement>(null);
  const voltar = useRef<HTMLButtonElement>(null);
  const faceAnterior = useRef<HTMLElement>(null);
  const [consulta, consultar] = useState<string | null>(null);
  const faces = formarFaces(estado, tipo, recursoValido);
  const face = faces.find((item) => item.id === (recursoValido ?? consulta));
  const titulo = tipo === 'pesquisas' ? baralho.pesquisas : baralho.develops;

  useLayoutEffect(() => {
    const atual = dialogo.current!;
    const origem = document.activeElement;
    atual.showModal();
    return () => {
      atual.close();
      if (
        document.activeElement === document.body &&
        origem instanceof HTMLElement &&
        origem.isConnected
      )
        origem.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const alvo = face ? voltar.current : (faceAnterior.current ?? voltar.current);
    alvo?.focus({ preventScroll: true });
  }, [face?.id]);

  function voltarUmNivel() {
    if (consulta && !recursoValido) consultar(null);
    else aoFechar();
  }

  const conectado = estado.conexao === 'conectado';
  const podeConfirmar = !!face?.confirmacao && conectado && !estado.enviando && !estado.obrigatoria;
  return (
    <dialog
      ref={dialogo}
      className="baralho-dialogo"
      aria-labelledby={idTitulo}
      onCancel={(evento) => {
        evento.preventDefault();
        voltarUmNivel();
      }}
    >
      {tipo && (
        <section className="baralho-colecao" hidden={!!face}>
          <header className="baralho-cabecalho">
            <h2 id={face ? undefined : idTitulo}>{titulo}</h2>
            <button ref={face ? undefined : voltar} type="button" onClick={aoFechar}>
              {baralho.voltarJogo}
            </button>
          </header>
          <div className="baralho-grade">
            {faces.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`baralho-face${item.cinza ? ' baralho-ausente' : ''}`}
                aria-label={[
                  item.nome,
                  item.quantidade === undefined ? null : baralho.naMao(item.quantidade),
                  item.situacao,
                  item.custo ? baralho.custo(item.custo) : null,
                ]
                  .filter(Boolean)
                  .join(', ')}
                onClick={(evento) => {
                  faceAnterior.current = evento.currentTarget;
                  consultar(item.id);
                }}
              >
                <span className="baralho-face-titulo">
                  <strong>{item.nome}</strong>
                  {item.quantidade !== undefined && <b>{item.quantidade}</b>}
                </span>
                <Arte arquivo={item.arte} />
                {item.custo && <span className="baralho-custo">{baralho.custo(item.custo)}</span>}
                <span className="baralho-situacao">{item.situacao}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {face && (
        <section key={face.id} className="baralho-consulta">
          <header className="baralho-consulta-cabecalho">
            <p>{face.categoria}</p>
            <h2 id={idTitulo}>{face.nome}</h2>
          </header>
          <div className="baralho-pintura">
            <Arte arquivo={face.arte} />
          </div>
          <div className="baralho-texto">
            <p className="baralho-poder">{face.poder}</p>
            {face.custo && <p className="baralho-custo">{baralho.custo(face.custo)}</p>}
            {face.situacao && (
              <div id={idSituacao} className="baralho-situacao" role="status">
                {face.quantidade !== undefined && (
                  <p>
                    {baralho.naMao(face.quantidade)}
                    {face.novas ? ` · ${baralho.recemCompradas(face.novas)}` : ''}
                  </p>
                )}
                <p>{face.confirmacao && !conectado ? baralho.reconectando : face.situacao}</p>
              </div>
            )}
            <details>
              <summary>{baralho.detalhe}</summary>
              {face.detalhes.map((detalhe) => (
                <p key={detalhe}>{detalhe}</p>
              ))}
            </details>
          </div>
          <footer className="baralho-consulta-acoes">
            <button ref={voltar} type="button" onClick={voltarUmNivel}>
              {recursoValido
                ? baralho.voltarJogo
                : tipo === 'pesquisas'
                  ? baralho.voltarPesquisas
                  : baralho.voltarDevelops}
            </button>
            {face.verbo && (
              <button
                type="button"
                className="baralho-confirmar"
                aria-label={
                  face.verbo === 'jogar'
                    ? baralho.jogarNome(face.nome)
                    : baralho.pesquisarNome(face.nome)
                }
                aria-describedby={idSituacao}
                disabled={!podeConfirmar}
                onClick={() => {
                  if (!podeConfirmar || !face.confirmacao) return;
                  aoEscolher(face.confirmacao.acao, face.confirmacao.parametros);
                  aoFechar();
                }}
              >
                {face.verbo === 'jogar' ? baralho.jogar : baralho.pesquisar}
              </button>
            )}
          </footer>
        </section>
      )}
    </dialog>
  );
}
