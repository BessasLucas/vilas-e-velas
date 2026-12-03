import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { BRASOES_ASSENTOS, CORES_ASSENTOS } from '@vivelas/conteudo';
import type {
  AcaoSala,
  ConfigSala,
  NivelBot as Nivel,
  PresencaAssento,
  SalaPublica,
} from '@vivelas/protocolo';
import { fraseConexao, nomeElemento, textos } from '../textos/index.js';
import { textosPreparacao as t } from '../textos/preparacao.js';
import { Configuracao, preferenciasIniciais } from './Configuracao.js';
import type { PreferenciasSala } from './Configuracao.js';
import { PreviaMapa, estilosPreparacao } from './PreviaMapa.js';
import { NivelBot, niveisOnlinePadrao } from './NivelBot.js';
import { contrasteDoBrasao } from './codigo-mapa.js';
import { SimboloBrasao } from '../mesa/Icones.js';
import { arte } from '../mesa/arte.js';
import '../fontes';
import './saguao.css';

export interface SalaEsperaProps {
  sala: SalaPublica;
  assento: number | null;
  presenca: PresencaAssento[];
  conexao?: string;
  usuarioId: string;
  enviarSala: (acao: AcaoSala) => void;
  sair: () => void;
  erro?: string;
}
function preferenciasDaSala(sala: SalaPublica): PreferenciasSala {
  const estilo = sala.config.mapa.opcoes?.estilo;
  return {
    ...preferenciasIniciais,
    mapa: sala.config.mapa.id,
    estilo: estilosPreparacao.find((item) => item === estilo) ?? 'sorteado',
    sementeMapa: Number(sala.config.mapa.opcoes?.sementeMapa ?? 0),
    modulos: sala.config.regras.modulos,
    vagas: sala.config.vagas,
    decisaoMs: sala.config.relogio.decisaoMs,
  };
}
function coresBrasao(cor: string): CSSProperties {
  return { '--cor-jogador': cor, '--contraste-brasao': contrasteDoBrasao(cor) } as CSSProperties;
}

export function SalaEspera({
  sala,
  assento,
  presenca,
  conexao = 'conectado',
  usuarioId,
  enviarSala,
  sair,
  erro,
}: SalaEsperaProps) {
  const [copiado, setCopiado] = useState(false);
  const [copiaManual, setCopiaManual] = useState(false);
  const [configurando, setConfigurando] = useState(false);
  const [preferencias, setPreferencias] = useState(() => preferenciasDaSala(sala));
  const [nivelNovo, setNivelNovo] = useState<Nivel>('normal');
  const [codigoValido, setCodigoValido] = useState(true);
  const [configuracaoValida, setConfiguracaoValida] = useState(true);
  const dialogo = useRef<HTMLDialogElement>(null);
  const configuracoesEnviadas = useRef<ConfigSala[]>([]);
  const ultimaConfiguracaoRecebida = useRef({
    sala: sala.id,
    assinatura: JSON.stringify(sala.config),
  });
  useEffect(() => {
    const assinatura = JSON.stringify(sala.config);
    const anterior = ultimaConfiguracaoRecebida.current;
    if (anterior.sala !== sala.id || conexao !== 'conectado' || erro) {
      configuracoesEnviadas.current = [];
    } else if (anterior.assinatura !== assinatura) {
      const confirmada = configuracoesEnviadas.current.findIndex(
        (config) => JSON.stringify(config) === assinatura,
      );
      // Uma fotografia intermediária confirma apenas o prefixo já processado pelo servidor.
      // Uma configuração de outra origem substitui a fila: a sala continua sendo a autoridade.
      configuracoesEnviadas.current =
        confirmada < 0 ? [] : configuracoesEnviadas.current.slice(confirmada + 1);
    }
    ultimaConfiguracaoRecebida.current = { sala: sala.id, assinatura };
  }, [sala.id, sala.config, conexao, erro]);
  function configuracaoParaAlterar() {
    return configuracoesEnviadas.current.at(-1) ?? sala.config;
  }
  function enviarConfiguracao(config: ConfigSala) {
    configuracoesEnviadas.current.push(config);
    enviarSala({ acao: 'configurar', config });
  }
  const anfitriao = sala.anfitriao === usuarioId;
  const atuais = preferenciasDaSala(sala);
  const niveis = sala.niveisBotDisponiveis ?? niveisOnlinePadrao;
  const conectado = conexao === 'conectado';
  const meuBrasao =
    sala.assentos.find((jogador) => jogador.assento === assento)?.brasao ?? 'ancora';
  const link = new URL(location.href);
  link.search = '';
  link.searchParams.set('sala', sala.codigo);
  useEffect(() => {
    if (configurando) dialogo.current?.showModal();
    else dialogo.current?.close();
  }, [configurando]);
  async function copiar() {
    try {
      await navigator.clipboard.writeText(link.href);
      setCopiado(true);
    } catch {
      setCopiaManual(true);
    }
  }
  function salvar() {
    const base = configuracaoParaAlterar();
    enviarConfiguracao({
      ...base,
      mapa: {
        ...base.mapa,
        id: preferencias.mapa,
        opcoes: {
          ...base.mapa.opcoes,
          estilo: preferencias.estilo,
          sementeMapa: preferencias.sementeMapa,
        },
      },
      vagas: preferencias.vagas,
      regras: { ...base.regras, modulos: preferencias.modulos },
      relogio: { ...base.relogio, decisaoMs: preferencias.decisaoMs },
    });
    if (preferencias.preencherBots)
      enviarSala({ acao: 'preencherBots', nivel: preferencias.nivelBot });
    setConfigurando(false);
  }
  return (
    <main className="saguao saguao-espera">
      <header className="saguao-topo">
        <span className="saguao-marca">
          <img src={arte.selo} alt="" aria-hidden="true" />
          {textos.marca}
        </span>
        <button type="button" onClick={sair}>
          {textos.sair}
        </button>
      </header>
      <section className="saguao-painel espera-painel">
        <div className="espera-conteudo">
          <div className="espera-tripulantes">
            {conexao !== 'conectado' && (
              <p className="saguao-erro" role="status">
                {fraseConexao(conexao)}
              </p>
            )}
            <p className="saguao-sobrelinha">{textos.arquipelago}</p>
            <h1>{textos.salaEspera}</h1>
            <div className="espera-convite">
              <div>
                <small>{textos.codigo}</small>
                <strong>{sala.codigo}</strong>
              </div>
              <button type="button" onClick={() => void copiar()}>
                {copiado ? textos.copiado : textos.copiar}
              </button>
            </div>
            {copiaManual && (
              <label>
                {textos.copiarManual}
                <input readOnly value={link.href} onFocus={(evento) => evento.target.select()} />
              </label>
            )}
            <h2>{textos.presentes}</h2>
            <ul className="espera-tripulacao">
              {Array.from({ length: sala.config.vagas }, (_, lugar) => {
                const jogador = sala.assentos.find((item) => item.assento === lugar);
                const estado = presenca.find((item) => item.assento === lugar);
                const brasao = jogador?.brasao ?? BRASOES_ASSENTOS[lugar] ?? 'ancora';
                return (
                  <li key={lugar}>
                    <div className="espera-jogador">
                      <span
                        className="espera-brasao"
                        style={coresBrasao(jogador?.cor ?? '#c7b78e')}
                        aria-label={textos.brasao(brasao)}
                      >
                        <svg viewBox="-15 -15 30 30" aria-hidden="true">
                          <SimboloBrasao nome={brasao} />
                        </svg>
                      </span>
                      <div className="espera-nome">
                        <strong>{jogador?.nome ?? textos.vaga}</strong>
                        <small>
                          {jogador
                            ? [
                                jogador.assento === assento ? textos.voce : '',
                                jogador.usuario === sala.anfitriao ? textos.anfitriao : '',
                                jogador.bot || estado?.bot
                                  ? textos.bot
                                  : estado?.conectado
                                    ? textos.conectado
                                    : textos.desconectado,
                              ]
                                .filter(Boolean)
                                .join(' · ')
                            : textos.assento(lugar)}
                        </small>
                      </div>
                      {!jogador && (
                        <button
                          type="button"
                          disabled={!conectado}
                          onClick={() =>
                            enviarSala(
                              assento === null
                                ? { acao: 'entrar' }
                                : { acao: 'trocarAssento', assento: lugar },
                            )
                          }
                          aria-label={`${textos.entrarLugar} · ${textos.assento(lugar)}`}
                        >
                          +
                        </button>
                      )}
                      {jogador && anfitriao && jogador.assento !== assento && (
                        <button
                          type="button"
                          disabled={!conectado}
                          onClick={() => enviarSala({ acao: 'expulsar', assento: lugar })}
                          aria-label={`${textos.expulsar} · ${jogador.nome}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    {jogador?.bot &&
                      (anfitriao ? (
                        <NivelBot
                          rotulo={t.nivelBot(jogador.nome)}
                          valor={jogador.nivelBot ?? 'normal'}
                          disponiveis={niveis}
                          desabilitado={!conectado}
                          alterar={(nivel) =>
                            enviarSala({ acao: 'configurarBot', assento: lugar, nivel })
                          }
                        />
                      ) : (
                        <p className="preparacao-ajuda">
                          {t.nivelBot(jogador.nome)}: {nomeElemento(jogador.nivelBot ?? 'normal')}
                        </p>
                      ))}
                  </li>
                );
              })}
            </ul>
            {anfitriao && sala.assentos.length < sala.config.vagas && (
              <div className="espera-preencher">
                <NivelBot
                  rotulo={t.nivel}
                  valor={nivelNovo}
                  disponiveis={niveis}
                  desabilitado={!conectado}
                  alterar={setNivelNovo}
                />
                <button
                  type="button"
                  disabled={!conectado}
                  onClick={() => enviarSala({ acao: 'preencherBots', nivel: nivelNovo })}
                >
                  {textos.preencherBots}
                </button>
              </div>
            )}
            {assento !== null && (
              <fieldset className="espera-cores">
                <legend>{textos.escolherCor}</legend>
                {CORES_ASSENTOS.map((cor, indice) => {
                  const ocupado = sala.assentos.some(
                    (jogador) => jogador.cor === cor && jogador.assento !== assento,
                  );
                  const selecionado = sala.assentos.some(
                    (jogador) => jogador.cor === cor && jogador.assento === assento,
                  );
                  return (
                    <button
                      type="button"
                      key={cor}
                      disabled={ocupado || !conectado}
                      data-ocupado={ocupado}
                      style={coresBrasao(cor)}
                      aria-pressed={selecionado}
                      onClick={() => enviarSala({ acao: 'trocarCor', cor })}
                      aria-label={[
                        textos.cor(indice),
                        ocupado ? t.corOcupada : selecionado ? t.selecionada : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    >
                      <svg viewBox="-15 -15 30 30" aria-hidden="true">
                        <SimboloBrasao nome={meuBrasao} />
                      </svg>
                      {ocupado && (
                        <span className="espera-cor-ocupada" aria-hidden="true">
                          ×
                        </span>
                      )}
                    </button>
                  );
                })}
              </fieldset>
            )}
          </div>
          <div className="espera-mapa">
            {typeof sala.config.mapa.opcoes?.sementeMapa === 'number' ? (
              <PreviaMapa
                key={`${sala.id}:${conexao}:${erro ?? ''}`}
                mapa={atuais.mapa}
                estilo={atuais.estilo}
                sementeMapa={atuais.sementeMapa}
                editavel={anfitriao && conectado}
                aoValidar={setCodigoValido}
                alterar={(mapa) => {
                  const base = configuracaoParaAlterar();
                  enviarConfiguracao({
                    ...base,
                    mapa: { ...base.mapa, opcoes: { ...base.mapa.opcoes, ...mapa } },
                  });
                }}
              />
            ) : (
              <p role="status">{t.aguardandoMapa}</p>
            )}
            <div className="espera-config">
              <span>{nomeElemento(sala.config.mapa.id)}</span>
              <span>{textos.tempo(sala.config.relogio.decisaoMs / 1000)}</span>
              {sala.config.regras.modulos.map((modulo) => (
                <span key={modulo}>{nomeElemento(modulo)}</span>
              ))}
            </div>
            {anfitriao && (
              <button
                className="saguao-link"
                type="button"
                disabled={!conectado}
                onClick={() => {
                  setPreferencias(
                    preferenciasDaSala({ ...sala, config: configuracaoParaAlterar() }),
                  );
                  setConfiguracaoValida(true);
                  setConfigurando(true);
                }}
              >
                {textos.alterar}
                <span aria-hidden="true">⌄</span>
              </button>
            )}
          </div>
        </div>
        <div className="espera-rodape">
          {erro && (
            <p className="saguao-erro" role="alert">
              {erro}
            </p>
          )}
          <p role="status">
            {anfitriao
              ? sala.assentos.length < 2
                ? textos.aguardarTripulacao
                : textos.salaDescricao
              : textos.aguardarAnfitriao}
          </p>
          {anfitriao && (
            <button
              className="primario"
              type="button"
              disabled={sala.assentos.length < 2 || !conectado || !codigoValido}
              onClick={() => enviarSala({ acao: 'iniciar' })}
            >
              {textos.iniciar}
            </button>
          )}
        </div>
      </section>
      <dialog
        ref={dialogo}
        className="espera-editar"
        aria-label={t.editar}
        onCancel={() => setConfigurando(false)}
        onClose={() => setConfigurando(false)}
      >
        {configurando && (
          <>
            <header>
              <h2>{t.editar}</h2>
              <button type="button" aria-label={t.fechar} onClick={() => setConfigurando(false)}>
                ×
              </button>
            </header>
            <div className="espera-editar-conteudo">
              <Configuracao
                valor={preferencias}
                alterar={setPreferencias}
                aoValidarMapa={setConfiguracaoValida}
                niveisDisponiveis={niveis}
              />
            </div>
            <button
              className="primario"
              type="button"
              disabled={!configuracaoValida}
              onClick={salvar}
            >
              {textos.salvar}
            </button>
          </>
        )}
      </dialog>
    </main>
  );
}
