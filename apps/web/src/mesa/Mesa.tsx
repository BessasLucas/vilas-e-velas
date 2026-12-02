import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { AcaoLegal, Json } from '@vivelas/motor';
import { useMesa } from '../armazem';
import type { Armazem } from '../armazem';
import { nomeAcao, nomeFase, nomeRecurso, narrarEvento, fraseErro } from '../textos';
import {
  mesaTextos as t,
  confirmarAcao,
  descreverLugar,
  contadorRecurso,
  ganhou,
  tempoRestante,
  tituloAcao,
  vezDe,
  esperandoJogador,
  instrucaoPendente,
} from '../textos/mesa';
import { Mapa } from './Mapa';
import type { InformacaoMapa, LugarMapa } from './Mapa';
import { Custo, FormularioAcao, ListaAcoes, NegociacaoTroca, formularioValido } from './Acoes';
import { acoesTextos as a } from '../textos/acoes';
import { Diario, MaoDetalhada, Modulos, Placar } from './Paineis';
import {
  EstatisticaDados,
  GraficoPontos,
  OrdemSorteada,
  ResumoJogadores,
  UltimosDados,
} from './Resumos';
import { resumosTextos } from '../textos/resumos';
import { Brasao, IconeRecurso, Marca } from './Icones';
import { numero, objeto, parametroMapa } from './dados';
import { acoesDisponiveis, iniciarEscolha, selecionarLugar, comandoDaEscolha } from './escolhas';
import './mesa.css';
import './resumos.css';

type Painel = '' | 'acoes' | 'placar' | 'historico' | 'mao' | 'lugares' | 'informacao';
export function Mesa({ armazem, aoSair }: { armazem: Armazem; aoSair: () => void }) {
  const estado = useMesa(armazem),
    v = estado.visao,
    g = estado.geografia;
  const [opcoesLugar, setOpcoesLugar] = useState<LugarMapa | null>(null);
  const [folhaAmpliada, setFolhaAmpliada] = useState(false);
  const [trocaRecolhida, setTrocaRecolhida] = useState(false);
  const inicioArraste = useRef<number | null>(null);
  const arrastouFolha = useRef(false);
  const [painel, setPainel] = useState<Painel>(''),
    [info, setInfo] = useState<InformacaoMapa | null>(null),
    [agora, setAgora] = useState(Date.now());
  const palco = useRef<HTMLElement>(null),
    folha = useRef<HTMLElement>(null);
  const [areaLivre, setAreaLivre] = useState<{
    x: number;
    y: number;
    largura: number;
    altura: number;
  }>();
  const titulo = useRef<HTMLHeadingElement>(null),
    fim = useRef<HTMLElement>(null);
  const escolha = estado.escolha,
    acao = escolha?.acao ?? null,
    params = escolha?.parametros ?? {};
  const mapa = acao ? parametroMapa(acao) : null,
    completa = acao ? formularioValido(acao, params) : false;
  const nomes = Object.fromEntries(estado.sala?.assentos.map((a) => [a.assento, a.nome]) ?? []);
  const eu = v?.jogadores.find((j) => j.id === estado.assento),
    mao = objeto(eu?.recursos);
  const obrigatoria = estado.obrigatoria;
  const proposta = objeto(objeto(v?.modulos.comercio).proposta);
  const acoes = acoesDisponiveis(estado.acoes);
  const encerrarTroca = acoes.find((acao) => acao.tipo === 'cancelarTroca');
  const parceiros = acoes
    .filter((acao) => acao.tipo === 'fecharTroca')
    .flatMap((acao) => (acao.alvos?.parceiro ?? []).map((parceiro) => ({ acao, parceiro })));
  const negociando =
    v?.fase === 'troca' &&
    proposta.de === estado.assento &&
    (!!encerrarTroca || parceiros.length > 0);
  const respostaDireta = obrigatoria?.tipo === 'responderTroca' || acao?.tipo === 'responderTroca';
  const trocaPendente = negociando || respostaDireta;
  const obrigatoriaPainel = !!obrigatoria && !parametroMapa(obrigatoria);
  const painelEfetivo = obrigatoria && painel !== 'lugares' ? '' : painel;
  const selecionando = !!acao && !!mapa;
  const confirmando = selecionando && completa;
  const aberta =
    !(trocaPendente && trocaRecolhida) &&
    (!!painel || obrigatoriaPainel || (!!acao && !mapa) || confirmando);
  const animacao = estado.animacoes[0];
  const bloqueado = estado.enviando || estado.conexao !== 'conectado';
  useLayoutEffect(() => {
    const mapa = palco.current,
      painel = folha.current;
    if (!mapa || !painel) return;
    const medir = () => {
      const m = mapa.getBoundingClientRect(),
        p = painel.getBoundingClientRect();
      if (!m.width || !m.height) return;
      const sobrepoe = aberta && p.left < m.right && p.right > m.left && p.top < m.bottom;
      const resumo = mapa.querySelector('.resumo-jogadores')?.getBoundingClientRect();
      const topoLivre = resumo && resumo.height ? Math.max(0, resumo.bottom - m.top + 8) : 0;
      const proxima = {
        x: 0,
        y: topoLivre,
        largura: m.width,
        altura: Math.max(0, (sobrepoe ? Math.max(m.top, p.top) : m.bottom) - m.top - topoLivre),
      };
      setAreaLivre((atual) =>
        atual &&
        atual.largura === proxima.largura &&
        atual.altura === proxima.altura &&
        atual.y === proxima.y
          ? atual
          : proxima,
      );
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(mapa);
    observador.observe(painel);
    return () => observador.disconnect();
  }, [aberta, !!v]);
  useEffect(() => {
    if (v?.fase === 'fim') fim.current?.querySelector('button')?.focus();
  }, [v?.fase]);
  useEffect(() => {
    const id = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!animacao) return;
    const id = setTimeout(
      () => armazem.consumirAnimacoes(1),
      matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 180
        : animacao.tipo === 'dadosRolados' || animacao.tipo === 'recursosProduzidos'
          ? 900
          : 450,
    );
    return () => clearTimeout(id);
  }, [animacao, armazem]);
  useEffect(() => {
    if (obrigatoria) {
      setPainel('');
      setInfo(null);
      setOpcoesLugar(null);
    }
    setTrocaRecolhida(false);
  }, [obrigatoria?.tipo, v?.fase, v?.turno]);
  useEffect(() => {
    setOpcoesLugar(null);
  }, [estado.n]);
  useEffect(() => {
    if (v?.fase === 'preparacao' && !estado.enviando && !escolha && estado.acoes[0]) {
      const a = estado.acoes[0];
      armazem.escolher(iniciarEscolha(a, { aguardarLugar: true }));
    }
  }, [v?.fase, estado.n, estado.acoes, estado.enviando, escolha, armazem]);
  useEffect(() => {
    if (aberta && !selecionando) titulo.current?.focus();
    if (!aberta) setFolhaAmpliada(false);
  }, [aberta, obrigatoria?.tipo]);
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.key === 'Escape' && trocaPendente) {
        setTrocaRecolhida(true);
        return;
      }
      if (e.key === 'Escape' && !obrigatoria) {
        setPainel('');
        setInfo(null);
        armazem.escolher(null);
      }
    }
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [armazem, obrigatoria, trocaPendente]);
  if (!v || !g)
    return (
      <main className="carregando">
        <Marca />
        <p role="status">{t.preparando}</p>
        <button onClick={aoSair}>{t.sair}</button>
      </main>
    );
  const prazo =
    estado.prazos.find((p) => p.jogador === estado.assento) ??
    estado.prazos.find((p) => p.jogador === v.atual) ??
    estado.prazos[0];
  const esperandoProponente =
    v.fase === 'troca' &&
    proposta.de !== estado.assento &&
    typeof objeto(proposta.respostas)[estado.assento ?? -1] === 'boolean';
  const descartePendente = Object.keys(objeto(objeto(v.modulos.cavalaria).descartes))[0];
  const esperaId = esperandoProponente
    ? numero(proposta.de)
    : (prazo?.jogador ??
      (v.fase === 'descartar' && descartePendente !== undefined
        ? Number(descartePendente)
        : v.atual));
  const minhaVez =
    !!obrigatoria || estado.acoes.some((a) => a.tipo !== 'responderTroca' && a.tipo !== 'padrao');
  const jogadorDaVez = estado.sala?.assentos.find(
    (a) => a.assento === (minhaVez ? estado.assento : esperaId),
  );
  const rolar = estado.acoes.find((a) => a.tipo === 'rolar'),
    encerrar = estado.acoes.find((a) => a.tipo === 'encerrarTurno');
  const ultimo = animacao ?? estado.eventos.at(-1);
  const frase = ultimo ? narrarEvento(ultimo, nomes) : t.instrucaoFundacao;
  const etapa = objeto(v.modulos.preparacao).etapa;
  const faseAtual = nomeFase(
    prazo?.tipo ?? (v.fase === 'preparacao' && typeof etapa === 'string' ? etapa : v.fase),
  );
  const principalNegociacao =
    parceiros.length === 1
      ? a.fecharCom(nomes[Number(parceiros[0]!.parceiro)] ?? t.jogador)
      : parceiros.length > 1
        ? a.escolherParceiro
        : a.encerrarNegociacao;
  const rivais = v.jogadores.filter((j) => j.id !== proposta.de);
  const todosRecusaram =
    rivais.length > 0 && rivais.every((j) => objeto(proposta.respostas)[numero(j.id)] === false);
  const fase = respostaDireta
    ? a.propostaDe(nomes[numero(proposta.de)] ?? t.jogador)
    : negociando
      ? todosRecusaram
        ? a.recusasNaBarra
        : principalNegociacao
      : esperandoProponente
        ? a.aguardandoProponente(nomes[esperaId] ?? t.jogador)
        : obrigatoria
          ? nomeAcao(obrigatoria.tipo)
          : faseAtual;
  function alterar(parametros: Record<string, Json>) {
    if (acao) armazem.escolher({ tipo: acao.tipo, acao, parametros });
  }
  function escolher(a: AcaoLegal, parametros?: Record<string, Json>) {
    const iniciada = iniciarEscolha(a, { aguardarLugar: true });
    if (parametros) iniciada.parametros = { ...iniciada.parametros, ...parametros };
    armazem.escolher(opcoesLugar ? selecionarLugar(iniciada, opcoesLugar) : iniciada);
    setOpcoesLugar(null);
    setPainel('');
  }
  function enviar() {
    const comando = comandoDaEscolha(escolha, estado.assento);
    if (!comando || bloqueado) return;
    if (!armazem.enviar(comando)) return;
    setPainel('');
  }
  function enviarDireto(a: AcaoLegal, parametros?: Record<string, Json>) {
    const escolha = iniciarEscolha(a);
    if (parametros) escolha.parametros = { ...escolha.parametros, ...parametros };
    const comando = comandoDaEscolha(escolha, estado.assento);
    if (!comando || bloqueado) return;
    if (!armazem.enviar(comando)) return;
    setPainel('');
  }
  function responderTroca(aceita: boolean) {
    if (!acao || acao.tipo !== 'responderTroca' || bloqueado) return;
    const comando = comandoDaEscolha(
      { tipo: acao.tipo, acao, parametros: { aceita } },
      estado.assento,
    );
    if (comando) armazem.enviar(comando);
  }
  function selecionar(lugar: LugarMapa) {
    if (!acao && (lugar.opcoes?.length ?? 0) > 1) {
      setOpcoesLugar(lugar);
      setPainel('acoes');
      return;
    }
    const proxima = selecionarLugar(escolha, lugar);
    if (!proxima) return;
    armazem.escolher(proxima);
    setPainel('');
  }
  function fechar() {
    setOpcoesLugar(null);
    setPainel('');
    setInfo(null);
    if (trocaPendente) setTrocaRecolhida(true);
    if (!obrigatoria) armazem.escolher(null);
  }
  function retomarTroca() {
    setTrocaRecolhida(false);
    titulo.current?.focus();
  }
  const principal =
    trocaPendente && trocaRecolhida
      ? a.retomarNegociacao
      : negociando
        ? principalNegociacao
        : acao
          ? completa
            ? acao.tipo === 'descartar'
              ? t.confirmarDescarte
              : confirmarAcao(tituloAcao(acao, nomeAcao(acao.tipo)))
            : instrucaoPendente(acao, params)
          : rolar
            ? t.rolar
            : encerrar
              ? t.encerrar
              : t.planejar;
  const titre = negociando
    ? a.negociacao
    : painel === 'informacao'
      ? (info?.titulo ?? t.informacao)
      : painel === 'historico'
        ? t.historico
        : painel === 'placar'
          ? t.placar
          : painelEfetivo === 'mao'
            ? t.cartas
            : acao
              ? tituloAcao(acao, nomeAcao(acao.tipo))
              : t.acoes;
  const faseTitulo = obrigatoria
    ? t.instrucaoEscolha
    : v.fase === 'preparacao'
      ? t.fundacao
      : minhaVez
        ? t.instrucaoAcoes
        : vezDe(nomes[esperaId] ?? t.jogador, fase);
  const espera = !minhaVez && !acao;
  return (
    <main
      className="mesa"
      data-fase={v.fase}
      data-evento={estado.n}
      data-assento={estado.assento}
      data-pendencia={JSON.stringify({
        obrigatoria: estado.obrigatoria,
        prazos: estado.prazos,
        preparacao: v.modulos.preparacao ?? null,
      })}
      data-acoes={JSON.stringify(estado.acoes)}
      data-ultimo-comando={JSON.stringify(estado.ultimoComando)}
      data-ultimo-evento={JSON.stringify(estado.eventos.at(-1) ?? null)}
    >
      <header className="barra-mesa" inert={v.fase === 'fim'}>
        <button className="marca-mesa" aria-label={t.sair} onClick={aoSair}>
          <Marca />
          <span>{t.marca}</span>
        </button>
        {trocaPendente ? (
          <button className="vez" aria-label={a.retomarNegociacao} onClick={retomarTroca}>
            <strong>{t.suaVez}</strong>
            <small>{fase}</small>
          </button>
        ) : (
          <div className="vez">
            <strong>{minhaVez ? t.suaVez : (nomes[esperaId] ?? t.jogador)}</strong>
            <small>{fase}</small>
          </div>
        )}
        <UltimosDados estado={estado} />
        <span
          className="relogio"
          aria-label={
            prazo
              ? `${t.prazo} ${tempoRestante(Math.max(0, Math.ceil((prazo.venceEm - agora) / 1000)))}`
              : t.conectado
          }
        >
          {prazo ? tempoRestante(Math.max(0, Math.ceil((prazo.venceEm - agora) / 1000))) : '∞'}
        </span>
        <button
          aria-label={t.placar}
          disabled={!!obrigatoria}
          onClick={() => setPainel(painel === 'placar' ? '' : 'placar')}
        >
          <Brasao
            indice={jogadorDaVez?.assento ?? esperaId}
            cor={jogadorDaVez?.cor ?? '#e8d4a8'}
            nome={jogadorDaVez?.brasao ?? 'ancora'}
          />
        </button>
      </header>
      {estado.conexao !== 'conectado' && (
        <div className="conexao" role="status">
          {t[estado.conexao]}
        </div>
      )}
      <section ref={palco} className="palco" inert={v.fase === 'fim'}>
        <ResumoJogadores
          estado={estado}
          aoAbrir={() => setPainel('placar')}
          bloqueado={!!obrigatoria}
        />
        <Mapa
          assento={estado.assento}
          {...(areaLivre ? { areaLivre } : {})}
          geografia={g}
          visao={v}
          sala={estado.sala}
          acao={acao}
          acoes={estado.acoes}
          selecionado={params}
          eventos={animacao ? [animacao] : []}
          aoSelecionar={selecionar}
          aoInformar={(i) => {
            if (obrigatoria) return;
            armazem.escolher(null);
            setInfo(i);
            setPainel('informacao');
          }}
          aoCancelar={() => {
            if (!obrigatoria) {
              armazem.escolher(null);
              setPainel('');
            }
          }}
        />
        <OrdemSorteada estado={estado} />
        <button
          className="narracao"
          disabled={!!obrigatoria}
          onClick={() => setPainel('historico')}
          aria-label={`${t.historico}: ${frase}`}
        >
          <span aria-hidden="true">✧</span>
          <span aria-live="polite">{frase}</span>
          <b aria-hidden="true">›</b>
        </button>
      </section>
      <aside
        ref={folha}
        className={`folha-mesa ${aberta ? 'aberta' : ''} ${!acao && !obrigatoria && (painel === 'acoes' || painel === '') ? 'folha-acoes' : ''} ${trocaPendente ? 'folha-troca' : ''} ${trocaPendente && trocaRecolhida ? 'troca-recolhida' : ''} ${folhaAmpliada ? 'ampliada' : ''} ${selecionando && !aberta ? 'recolhida' : ''}`}
        aria-label={titre}
        inert={v.fase === 'fim'}
      >
        <button
          className="puxador"
          aria-label={folhaAmpliada ? t.recolherFolha : t.ampliarFolha}
          aria-expanded={folhaAmpliada}
          onClick={(e) => {
            if (!arrastouFolha.current || e.detail === 0) setFolhaAmpliada((atual) => !atual);
            arrastouFolha.current = false;
          }}
          onPointerDown={(e) => {
            arrastouFolha.current = false;
            inicioArraste.current = e.clientY;
            e.currentTarget.setPointerCapture?.(e.pointerId);
          }}
          onPointerUp={(e) => {
            if (
              inicioArraste.current !== null &&
              Math.abs(e.clientY - inicioArraste.current) > 24
            ) {
              arrastouFolha.current = true;
              setFolhaAmpliada(e.clientY < inicioArraste.current);
              if (trocaPendente && e.clientY > inicioArraste.current) fechar();
              e.preventDefault();
            }
            inicioArraste.current = null;
          }}
          onPointerCancel={() => {
            inicioArraste.current = null;
          }}
        >
          <span aria-hidden="true" />
        </button>
        <header className="folha-cabecalho">
          <div>
            <p className="sobrelinha">{faseTitulo}</p>
            <h2 ref={titulo} tabIndex={-1}>
              {titre}
            </h2>
          </div>
          {(!obrigatoria || trocaPendente) && (
            <button aria-label={t.fechar} onClick={fechar}>
              ×
            </button>
          )}
        </header>
        <div className="folha-conteudo">
          {painelEfetivo === 'historico' ? (
            <>
              <EstatisticaDados estado={estado} />
              <Diario estado={estado} />
            </>
          ) : painelEfetivo === 'placar' ? (
            <>
              <Placar estado={estado} />
              <EstatisticaDados estado={estado} />
              <Modulos estado={estado} />
            </>
          ) : painelEfetivo === 'mao' ? (
            <MaoDetalhada estado={estado} />
          ) : painelEfetivo === 'informacao' && info ? (
            <div className="informacao-mapa">
              {info.imagem && <img src={info.imagem} alt="" />}
              <p>{info.descricao}</p>
              <button onClick={() => setPainel('')}>{t.manterMapa}</button>
            </div>
          ) : estado.enviando ? (
            <p role="status">{t.aguardandoServidor}</p>
          ) : negociando ? (
            <NegociacaoTroca
              visao={v}
              acoes={estado.acoes}
              assentos={estado.sala?.assentos ?? []}
              nomes={nomes}
              bloqueado={bloqueado}
              enviar={enviarDireto}
            />
          ) : acao ? (
            <>
              {selecionando && (
                <div className="instrucao-lugar">
                  <p>{confirmando ? t.selecao : t.escolherNoMapa}</p>
                  {confirmando && <strong>{descreverLugar(g, mapa!, params[mapa!]!)}</strong>}
                  {!confirmando && (
                    <button onClick={() => setPainel(painel === 'lugares' ? '' : 'lugares')}>
                      {t.escolherNaLista}
                    </button>
                  )}
                </div>
              )}
              <FormularioAcao
                geografia={g}
                acao={acao}
                params={params}
                visao={v}
                assento={estado.assento}
                nomes={nomes}
                alterar={alterar}
                enviar={enviar}
                responderTroca={responderTroca}
                assentos={estado.sala?.assentos ?? []}
                bloqueado={bloqueado}
                mostrarLugares={painel === 'lugares'}
              />
              {confirmando && (
                <div className="cartao-confirmacao">
                  <Custo custo={acao.custo} />
                  <button
                    onClick={() => {
                      const p = { ...params };
                      delete p[mapa!];
                      alterar(p);
                    }}
                  >
                    {t.trocarLugar}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <ListaAcoes
                acoes={
                  opcoesLugar?.opcoes ??
                  estado.acoes.filter((a) => a.tipo !== 'rolar' && a.tipo !== 'encerrarTurno')
                }
                aoEscolher={escolher}
                visao={v}
                assento={estado.assento}
                completa={!opcoesLugar}
              />
              {!estado.acoes.length && <p>{t.avisoPlanejamento}</p>}
              <nav className="atalhos-paineis">
                <button onClick={() => setPainel('mao')}>{t.cartas}</button>
                <button onClick={() => setPainel('historico')}>{t.historico}</button>
                <button onClick={() => setPainel('placar')}>{t.placar}</button>
              </nav>
              <Modulos estado={estado} />
            </>
          )}
          <div className="placar-fixo">
            <h3>{t.placar}</h3>
            <Placar estado={estado} />
          </div>
        </div>
      </aside>
      <footer className="comando-mesa" inert={v.fase === 'fim'}>
        {selecionando && !aberta && (
          <div className="escolha-resumo">
            <div>
              <small>
                {obrigatoria ? t.instrucaoEscolha : v.fase === 'preparacao' ? t.fundacao : t.acoes}
              </small>
              <strong>{tituloAcao(acao!, nomeAcao(acao!.tipo))}</strong>
            </div>
            <button onClick={() => setPainel('lugares')}>{t.escolherNaLista}</button>
          </div>
        )}
        {estado.erro && (
          <div className="erro-mesa" role="alert">
            <p>{fraseErro(estado.erro.codigo)}</p>
            <button aria-label={t.fechar} onClick={() => armazem.limparErro()}>
              ×
            </button>
          </div>
        )}
        <div className="mao" aria-label={t.recursos}>
          {Object.entries(mao).map(([r, n]) => (
            <button
              key={r}
              disabled={!!obrigatoria}
              aria-label={contadorRecurso(nomeRecurso(r), numero(n))}
              onClick={() => setPainel('mao')}
            >
              <IconeRecurso recurso={r} />
              <b>{numero(n)}</b>
            </button>
          ))}
          <button aria-label={t.cartas} disabled={!!obrigatoria} onClick={() => setPainel('mao')}>
            <span aria-hidden="true">▤</span>
            <b>{numero(eu?.totalCartas)}</b>
          </button>
        </div>
        <div className="acoes-fixas">
          {espera || (respostaDireta && !trocaRecolhida) ? (
            <div className="acao-principal estado-acao" data-testid="acao-principal" role="status">
              {estado.enviando
                ? t.aguardandoServidor
                : respostaDireta
                  ? t.responderAcima
                  : esperandoProponente
                    ? a.aguardandoProponente(nomes[esperaId] ?? t.jogador)
                    : esperandoJogador(nomes[esperaId] ?? t.jogador)}
            </div>
          ) : (
            <button
              className="primario acao-principal"
              data-testid="acao-principal"
              disabled={bloqueado || (!negociando && !trocaRecolhida && !!acao && !completa)}
              onClick={() => {
                if (trocaPendente && trocaRecolhida) retomarTroca();
                else if (negociando) {
                  if (parceiros.length === 1)
                    enviarDireto(parceiros[0]!.acao, { parceiro: parceiros[0]!.parceiro });
                  else if (parceiros.length > 1)
                    folha.current
                      ?.querySelector<HTMLButtonElement>('[data-acao="fecharTroca"]')
                      ?.focus();
                  else if (encerrarTroca) enviarDireto(encerrarTroca);
                } else if (acao) enviar();
                else if (rolar) enviarDireto(rolar);
                else if (encerrar) enviarDireto(encerrar);
                else {
                  armazem.escolher({ tipo: 'planejar' });
                  setPainel('acoes');
                }
              }}
            >
              {estado.enviando ? t.aguardandoServidor : principal}
            </button>
          )}
          {estado.podeDesfazer && !estado.enviando && (
            <button className="desfazer-construcao" onClick={() => armazem.desfazer()}>
              <span aria-hidden="true">↶</span> {resumosTextos.desfazer}
            </button>
          )}
          <button
            className="mais-acoes"
            aria-label={t.mais}
            aria-expanded={painel === 'acoes'}
            disabled={!!obrigatoria}
            onClick={() => {
              armazem.escolher(null);
              setPainel(painel === 'acoes' ? '' : 'acoes');
            }}
          >
            •••
          </button>
        </div>
      </footer>
      {v.fase === 'fim' && (
        <section
          ref={fim}
          className="fim-partida"
          onKeyDown={(e) => {
            if (e.key !== 'Tab') return;
            const controles = [...e.currentTarget.querySelectorAll<HTMLElement>('button, summary')];
            const primeiro = controles[0],
              ultimo = controles.at(-1);
            if (e.shiftKey && document.activeElement === primeiro) {
              e.preventDefault();
              ultimo?.focus();
            } else if (!e.shiftKey && document.activeElement === ultimo) {
              e.preventDefault();
              primeiro?.focus();
            }
          }}
          role="dialog"
          aria-modal="true"
          aria-labelledby="fim-titulo"
        >
          <Marca />
          <p className="sobrelinha">{t.fim}</p>
          <h1 id="fim-titulo">{ganhou(nomes[v.vencedor ?? 0] ?? t.jogador)}</h1>
          <div className="fim-resumo">
            <Placar estado={estado} />
            <GraficoPontos estado={estado} />
            <details className="diario-final">
              <summary>{t.historico}</summary>
              <EstatisticaDados estado={estado} />
              <Diario estado={estado} />
            </details>
          </div>
          <button className="primario" onClick={aoSair}>
            {t.jogarNovamente}
          </button>
        </section>
      )}
    </main>
  );
}
