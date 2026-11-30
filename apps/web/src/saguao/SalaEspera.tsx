import { useState } from 'react';
import { BRASOES_ASSENTOS, CORES_ASSENTOS } from '@vivelas/conteudo';
import type { AcaoSala, PresencaAssento, SalaPublica } from '@vivelas/protocolo';
import { fraseConexao, nomeElemento, textos } from '../textos/index.js';
import { Configuracao } from './Configuracao.js';
import { arte } from '../mesa/arte.js';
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

const simbolos: Record<string, string> = {
  ancora: '⚓',
  farol: '♜',
  sol: '☀',
  concha: '◈',
  leme: '✥',
  vela: '◭',
};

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
  const [preferencias, setPreferencias] = useState({
    mapa: sala.config.mapa.id,
    modulos: sala.config.regras.modulos,
    vagas: sala.config.vagas,
    decisaoMs: sala.config.relogio.decisaoMs,
    preencherBots: false,
  });
  const anfitriao = sala.anfitriao === usuarioId;
  const link = new URL(location.href);
  link.search = '';
  link.searchParams.set('sala', sala.codigo);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link.href);
      setCopiado(true);
    } catch {
      setCopiaManual(true);
    }
  }
  function salvar() {
    enviarSala({
      acao: 'configurar',
      config: {
        ...sala.config,
        mapa: { ...sala.config.mapa, id: preferencias.mapa },
        vagas: preferencias.vagas,
        regras: { ...sala.config.regras, modulos: preferencias.modulos },
        relogio: { ...sala.config.relogio, decisaoMs: preferencias.decisaoMs },
      },
    });
    if (preferencias.preencherBots) enviarSala({ acao: 'preencherBots' });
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
        {conexao !== 'conectado' && (
          <p className="saguao-erro" role="status">
            {fraseConexao(conexao)}
          </p>
        )}
        <p className="saguao-sobrelinha">{textos.arquipelago}</p>
        <h1>{textos.salaEspera}</h1>
        <p>{textos.salaDescricao}</p>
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
            return (
              <li key={lugar}>
                <span
                  className="espera-brasao"
                  style={{ color: jogador?.cor ?? '#c7b78e' }}
                  aria-label={textos.brasao(jogador?.brasao ?? BRASOES_ASSENTOS[lugar] ?? 'ancora')}
                >
                  {simbolos[jogador?.brasao ?? BRASOES_ASSENTOS[lugar] ?? 'ancora']}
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
                    onClick={() => enviarSala({ acao: 'expulsar', assento: lugar })}
                    aria-label={`${textos.expulsar} · ${jogador.nome}`}
                  >
                    ×
                  </button>
                )}
              </li>
            );
          })}
        </ul>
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
                  disabled={ocupado}
                  aria-pressed={selecionado}
                  onClick={() => enviarSala({ acao: 'trocarCor', cor })}
                  aria-label={textos.cor(indice)}
                >
                  <span style={{ color: cor }} aria-hidden="true">
                    {
                      simbolos[
                        sala.assentos.find((jogador) => jogador.assento === assento)?.brasao ??
                          'ancora'
                      ]
                    }
                  </span>
                </button>
              );
            })}
          </fieldset>
        )}
        <div className="espera-config">
          <span>{nomeElemento(sala.config.mapa.id)}</span>
          <span>{textos.tempo(sala.config.relogio.decisaoMs / 1000)}</span>
          {sala.config.regras.modulos.map((modulo) => (
            <span key={modulo}>{nomeElemento(modulo)}</span>
          ))}
        </div>
        {anfitriao && (
          <>
            <button
              className="saguao-link"
              type="button"
              aria-expanded={configurando}
              onClick={() => setConfigurando(!configurando)}
            >
              {textos.alterar}
              <span aria-hidden="true">⌄</span>
            </button>
            {configurando && (
              <div className="espera-editar">
                <Configuracao valor={preferencias} alterar={setPreferencias} />
                <button type="button" onClick={salvar}>
                  {textos.salvar}
                </button>
              </div>
            )}
          </>
        )}
        <div className="espera-rodape">
          <p role="status">
            {anfitriao
              ? sala.assentos.length < 2
                ? textos.aguardarTripulacao
                : textos.salaDescricao
              : textos.aguardarAnfitriao}
          </p>
          {anfitriao && (
            <div className="saguao-botoes">
              {sala.assentos.length < sala.config.vagas && (
                <button type="button" onClick={() => enviarSala({ acao: 'preencherBots' })}>
                  {textos.preencherBots}
                </button>
              )}
              <button
                className="primario"
                type="button"
                disabled={sala.assentos.length < 2}
                onClick={() => enviarSala({ acao: 'iniciar' })}
              >
                {textos.iniciar}
              </button>
            </div>
          )}
        </div>
        {erro && (
          <p className="saguao-erro" role="alert">
            {erro}
          </p>
        )}
      </section>
    </main>
  );
}
