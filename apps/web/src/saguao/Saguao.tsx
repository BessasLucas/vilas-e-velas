import type { EstiloMapa } from '@vivelas/conteudo';
import type { NivelBot } from '@vivelas/protocolo';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { useState } from 'react';
import type { FormEvent } from 'react';
import type { RespostaCriarSala, RespostaEu, ResumoPartida } from '@vivelas/protocolo';
import { validarNome } from '@vivelas/protocolo';
import { fraseErro, nomeLocalPadrao, textos } from '../textos/index.js';
import { Configuracao, novasPreferencias } from './Configuracao.js';
import { criarApi, FalhaApi, identidadeDesenvolvimento, lerConvite } from './api.js';
import { arte } from '../mesa/arte.js';
import '../fontes';
import './saguao.css';

export interface OpcoesLocal {
  nome: string;
  mapa: string;
  estilo: EstiloMapa | 'sorteado';
  sementeMapa: number;
  niveisBots: Partial<Record<number, NivelBot>>;
  modulos: string[];
  vagas: number;
}
export interface EntradaOnline {
  sala: RespostaCriarSala;
  identidadeDev?: string;
  preencherBots: boolean;
  nivelBot?: NivelBot;
  usuarioId: string;
}
export interface SaguaoProps {
  onLocal: (opcoes: OpcoesLocal) => void;
  onOnline: (entrada: EntradaOnline) => void;
}

export function Saguao({ onLocal, onOnline }: SaguaoProps) {
  const conviteInicial = new URLSearchParams(location.search).get('sala') ?? '';
  const [pagina, setPagina] = useState<'entrada' | 'local' | 'online' | 'criar' | 'historico'>(
    conviteInicial ? 'online' : 'entrada',
  );
  const [nome, setNome] = useState(nomeLocalPadrao);
  const [nomeOnline, setNomeOnline] = useState('');
  const [convite, setConvite] = useState(conviteInicial);
  const [preferencias, setPreferencias] = useState(novasPreferencias);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const [conta, setConta] = useState<RespostaEu | null>(null);
  const [historico, setHistorico] = useState<ResumoPartida[]>([]);
  const identidadeDev = import.meta.env.DEV
    ? identidadeDesenvolvimento(nomeOnline || nomeLocalPadrao)
    : undefined;
  const api = criarApi(identidadeDev);

  function abrir(destino: typeof pagina) {
    setPagina(destino);
    setErro('');
  }
  async function executar(acao: () => Promise<void>) {
    setOcupado(true);
    setErro('');
    try {
      await acao();
    } catch (falha) {
      setErro(fraseErro(falha instanceof FalhaApi ? falha.codigo : 'semConexao'));
    } finally {
      setOcupado(false);
    }
  }
  async function identificar(alterarNome = true) {
    const validado = alterarNome ? validarNome(nomeOnline) : null;
    if (validado && !validado.ok) throw new FalhaApi(validado.erro.codigo);
    const eu = await api.eu();
    if (validado?.ok && eu.usuario.nome !== validado.valor) {
      eu.usuario = (await api.nome(validado.valor)).usuario;
    }
    setConta(eu);
    return eu;
  }
  function entrar(sala: RespostaCriarSala, eu: RespostaEu, preencherBots = false) {
    onOnline({
      sala,
      ...(identidadeDev ? { identidadeDev } : {}),
      preencherBots,
      nivelBot: preferencias.nivelBot,
      usuarioId: eu.usuario.id,
    });
  }
  function iniciarLocal(evento: FormEvent) {
    evento.preventDefault();
    const validado = validarNome(nome);
    if (!validado.ok) {
      setErro(fraseErro(validado.erro.codigo));
      return;
    }
    onLocal({
      nome: validado.valor,
      mapa: preferencias.mapa,
      estilo: preferencias.estilo,
      sementeMapa: preferencias.sementeMapa,
      niveisBots: preferencias.niveisBots,
      modulos: preferencias.modulos,
      vagas: preferencias.vagas,
    });
  }
  function criarSala(evento: FormEvent) {
    evento.preventDefault();
    void executar(async () => {
      const eu = await identificar();
      try {
        const regras = resolverRegrasAtuais('classico');
        const sala = await api.criar({
          mapa: {
            id: preferencias.mapa,
            opcoes: { estilo: preferencias.estilo, sementeMapa: preferencias.sementeMapa },
          },
          regras: { id: regras.id, versao: regras.versao, modulos: preferencias.modulos },
          vagas: preferencias.vagas,
          relogio: { decisaoMs: preferencias.decisaoMs },
        });
        entrar(sala, eu, preferencias.preencherBots);
      } catch (falha) {
        if (
          falha instanceof FalhaApi &&
          falha.codigo === 'inicializacaoPendente' &&
          typeof falha.params?.id === 'string' &&
          typeof falha.params.codigo === 'string'
        ) {
          entrar(
            { id: falha.params.id, codigo: falha.params.codigo },
            eu,
            preferencias.preencherBots,
          );
        } else throw falha;
      }
    });
  }
  function entrarConvite(evento: FormEvent) {
    evento.preventDefault();
    const codigo = lerConvite(convite);
    if (!codigo) {
      setErro(fraseErro('codigoInvalido'));
      return;
    }
    void executar(async () => {
      const eu = await identificar();
      entrar(await api.sala(codigo), eu);
    });
  }
  function abrirHistorico() {
    abrir('historico');
    void executar(async () => {
      await identificar(false);
      setHistorico((await api.historico()).partidas);
    });
  }
  const campoNome = (
    <label className="saguao-nome">
      {textos.nome}
      <input
        name="nome"
        autoComplete="nickname"
        maxLength={14}
        value={pagina === 'local' ? nome : nomeOnline}
        disabled={ocupado}
        onChange={(evento) => {
          if (pagina === 'local') setNome(evento.target.value);
          else setNomeOnline(evento.target.value);
          setConta(null);
        }}
        required
      />
    </label>
  );

  return (
    <main className={`saguao saguao-${pagina}`}>
      <picture className="saguao-paisagem" aria-hidden="true">
        <img src={arte.vale} srcSet={arte.valeSrcSet} sizes="100vw" alt="" />
      </picture>
      <header className="saguao-topo">
        <span className="saguao-marca">
          <img src={arte.selo} alt="" aria-hidden="true" />
          {textos.marca}
        </span>
        {pagina !== 'entrada' && (
          <button type="button" disabled={ocupado} onClick={() => abrir('entrada')}>
            {textos.voltar}
          </button>
        )}
      </header>
      {pagina === 'entrada' ? (
        <section className="saguao-embarque">
          <p className="saguao-sobrelinha">{textos.arquipelago}</p>
          <h1>{textos.chamada}</h1>
          <p className="saguao-descricao">{textos.descricao}</p>
          <div className="saguao-botoes">
            <button className="primario" type="button" onClick={() => abrir('local')}>
              {textos.local}
            </button>
            <button type="button" onClick={() => abrir('online')}>
              {textos.online}
            </button>
          </div>
          <p className="saguao-aviso">{textos.avisoNavegador}</p>
        </section>
      ) : (
        <section className="saguao-painel" aria-busy={ocupado}>
          {pagina === 'local' && (
            <form id="preparacao-local" className="preparacao-formulario" onSubmit={iniciarLocal}>
              <div className="preparacao-conteudo">
                <p className="saguao-sobrelinha">{textos.local}</p>
                <h1>{textos.configurar}</h1>
                <p>{textos.localDescricao}</p>
                {campoNome}
                <Configuracao valor={preferencias} alterar={setPreferencias} local />
              </div>
              <div className="preparacao-rodape">
                <button className="primario saguao-acao" type="submit">
                  {textos.iniciarLocal}
                </button>
              </div>
            </form>
          )}
          {pagina === 'online' && (
            <>
              <p className="saguao-sobrelinha">{textos.online}</p>
              <h1>{textos.salaEspera}</h1>
              <p>{textos.onlineDescricao}</p>
              {campoNome}
              <button
                className="primario saguao-acao"
                type="button"
                onClick={() => abrir('criar')}
                disabled={ocupado}
              >
                {textos.criar}
              </button>
              <form className="saguao-convite" onSubmit={entrarConvite}>
                <label>
                  {textos.convite}
                  <input
                    value={convite}
                    onChange={(evento) => setConvite(evento.target.value)}
                    placeholder={textos.conviteExemplo}
                    autoCapitalize="characters"
                    autoComplete="off"
                    required
                  />
                </label>
                <button type="submit" disabled={ocupado}>
                  {ocupado ? textos.aguardando : textos.entrar}
                </button>
              </form>
              <p className="saguao-aviso">{textos.avisoNavegador}</p>
              <button
                className="saguao-link"
                type="button"
                onClick={abrirHistorico}
                disabled={ocupado}
              >
                {textos.historico}
                <span aria-hidden="true">→</span>
              </button>
            </>
          )}
          {pagina === 'criar' && (
            <form id="preparacao-online" className="preparacao-formulario" onSubmit={criarSala}>
              <div className="preparacao-conteudo">
                <p className="saguao-sobrelinha">{textos.online}</p>
                <h1>{textos.criar}</h1>
                {campoNome}
                <Configuracao valor={preferencias} alterar={setPreferencias} />
              </div>
              <div className="preparacao-rodape">
                <button className="primario saguao-acao" type="submit" disabled={ocupado}>
                  {ocupado ? textos.aguardando : textos.criar}
                </button>
              </div>
            </form>
          )}
          {pagina === 'historico' && (
            <>
              <p className="saguao-sobrelinha">
                {conta ? textos.saudar(conta.usuario.nome) : textos.historico}
              </p>
              <h1>{textos.historico}</h1>
              {ocupado ? (
                <p role="status">{textos.carregar}</p>
              ) : (
                <>
                  <h2>{textos.abertas}</h2>
                  <ListaPartidas
                    partidas={conta?.partidas ?? []}
                    vazia={textos.semAbertas}
                    entrar={(sala) => conta && entrar(sala, conta)}
                  />
                  <h2>{textos.encerradas}</h2>
                  <ListaPartidas
                    partidas={historico}
                    vazia={textos.semHistorico}
                    entrar={(sala) => conta && entrar(sala, conta)}
                  />
                </>
              )}
            </>
          )}
          {erro && (
            <p role="alert" className="saguao-erro">
              {erro}
            </p>
          )}
        </section>
      )}
    </main>
  );
}

function ListaPartidas({
  partidas,
  vazia,
  entrar,
}: {
  partidas: ResumoPartida[];
  vazia: string;
  entrar: (sala: RespostaCriarSala) => void;
}) {
  return partidas.length ? (
    <ul className="saguao-partidas">
      {partidas.map((partida) => (
        <li key={partida.id}>
          <div>
            <strong>{partida.codigo}</strong>
            <small>{textos[partida.estado]}</small>
          </div>
          <button type="button" onClick={() => entrar(partida)}>
            {partida.estado === 'em_jogo' || partida.estado === 'sala'
              ? textos.retomar
              : textos.verPartida}
          </button>
        </li>
      ))}
    </ul>
  ) : (
    <p>{vazia}</p>
  );
}
