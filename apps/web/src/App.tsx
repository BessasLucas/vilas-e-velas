import { Component, useEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { criarArmazem, useMesa } from './armazem/index.js';
import type { Armazem } from './armazem/index.js';
import { Mesa } from './mesa/Mesa.js';
import { arte } from './mesa/arte.js';
import { Saguao, SalaEspera } from './saguao/index.js';
import type { EntradaOnline, OpcoesLocal } from './saguao/index.js';
import { criarApi, FalhaApi } from './saguao/api.js';
import { fraseErro, fraseConexao, textos } from './textos/index.js';
import { TransporteLocal, TransporteOnline } from './transporte/index.js';
import { lerReferenciaOnline } from './sessao.js';
import type { ReferenciaOnline } from './sessao.js';
import type { NivelBot } from '@vivelas/protocolo';
import { criarPreparacaoSala } from './saguao/preparacao.js';

interface Sessao {
  tipo: 'local' | 'online';
  armazem: Armazem;
  usuarioId: string;
  preencherBots: boolean;
  nivelBot?: NivelBot;
  opcoesLocal?: OpcoesLocal;
}
const chaveSessao = 'vivelas.web.sessao-online.v1';

/** Só a referência da sala persiste; nunca há estado local para reaparecer atrás do saguão. */
function lerSessao(): ReferenciaOnline | null {
  try {
    return lerReferenciaOnline(
      sessionStorage.getItem(chaveSessao),
      new URLSearchParams(location.search).get('sala'),
      import.meta.env.DEV,
    );
  } catch {
    return null;
  }
}

function guardarSessao(referencia: ReferenciaOnline | null) {
  try {
    if (referencia) sessionStorage.setItem(chaveSessao, JSON.stringify(referencia));
    else sessionStorage.removeItem(chaveSessao);
  } catch {
    /* A mesa funciona também quando o navegador bloqueia o armazenamento. */
  }
}

function criarSessaoOnline(entrada: EntradaOnline): Sessao {
  const transporte = new TransporteOnline({
    partidaId: entrada.sala.id,
    ...(import.meta.env.DEV && entrada.identidadeDev
      ? { identidadeDev: entrada.identidadeDev }
      : {}),
  });
  return {
    tipo: 'online',
    armazem: criarArmazem(transporte),
    usuarioId: entrada.usuarioId,
    preencherBots: entrada.preencherBots,
    ...(entrada.nivelBot ? { nivelBot: entrada.nivelBot } : {}),
  };
}

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(null);
  const [retomando, setRetomando] = useState(() => lerSessao() !== null);
  const [erroRetomada, setErroRetomada] = useState('');
  const referenciaInicial = useRef(lerSessao());

  useEffect(() => {
    const referencia = referenciaInicial.current;
    if (!referencia) return;
    let cancelado = false;
    void criarApi(referencia.identidadeDev)
      .eu()
      .then((eu) => {
        if (!cancelado)
          setSessao(
            criarSessaoOnline({
              sala: referencia,
              ...(referencia.identidadeDev ? { identidadeDev: referencia.identidadeDev } : {}),
              preencherBots: false,
              usuarioId: eu.usuario.id,
            }),
          );
      })
      .catch((erro: unknown) => {
        if (!cancelado)
          setErroRetomada(fraseErro(erro instanceof FalhaApi ? erro.codigo : 'semConexao'));
      })
      .finally(() => {
        if (!cancelado) setRetomando(false);
      });
    return () => {
      cancelado = true;
    };
  }, []);

  function sair() {
    if (
      sessao?.tipo === 'online' &&
      sessao.armazem.getSnapshot().sala?.estado === 'sala' &&
      sessao.armazem.getSnapshot().assento !== null
    ) {
      sessao.armazem.enviarSala({ acao: 'sair' });
    }
    sessao?.armazem.fechar();
    guardarSessao(null);
    const url = new URL(location.href);
    url.searchParams.delete('sala');
    history.replaceState(null, '', url);
    setSessao(null);
    setRetomando(false);
    setErroRetomada('');
  }
  function local(opcoes: OpcoesLocal) {
    guardarSessao(null);
    const url = new URL(location.href);
    url.searchParams.delete('sala');
    history.replaceState(null, '', url);
    setSessao({
      tipo: 'local',
      opcoesLocal: opcoes,
      armazem: criarArmazem(
        new TransporteLocal({
          nome: opcoes.nome,
          mapa: opcoes.mapa,
          modulos: opcoes.modulos,
          bots: opcoes.vagas - 1,
          estilo: opcoes.estilo,
          sementeMapa: opcoes.sementeMapa,
          niveisBots: opcoes.niveisBots,
        }),
      ),
      usuarioId: '',
      preencherBots: false,
    });
  }
  function reiniciar() {
    const opcoes = sessao?.opcoesLocal;
    if (!opcoes) return;
    sessao.armazem.fechar();
    local(opcoes);
  }
  function online(entrada: EntradaOnline) {
    guardarSessao({
      id: entrada.sala.id,
      codigo: entrada.sala.codigo,
      ...(entrada.identidadeDev ? { identidadeDev: entrada.identidadeDev } : {}),
    });
    const url = new URL(location.href);
    url.searchParams.set('sala', entrada.sala.codigo);
    history.replaceState(null, '', url);
    setSessao(criarSessaoOnline(entrada));
  }

  return (
    <ProtecaoInterface key={sessao ? sessao.tipo : 'saguao'} aoSair={sair}>
      {retomando ? (
        <Espera texto={textos.retomando} />
      ) : erroRetomada ? (
        <Espera texto={erroRetomada} aoSair={sair} />
      ) : sessao ? (
        <PartidaAberta
          sessao={sessao}
          aoSair={sair}
          {...(sessao.tipo === 'local' ? { aoReiniciar: reiniciar } : {})}
        />
      ) : (
        <Saguao onLocal={local} onOnline={online} />
      )}
    </ProtecaoInterface>
  );
}

function PartidaAberta({
  sessao,
  aoSair,
  aoReiniciar,
}: {
  sessao: Sessao;
  aoSair: () => void;
  aoReiniciar?: () => void;
}) {
  const estado = useMesa(sessao.armazem);
  useEffect(() => {
    const preparar = criarPreparacaoSala(sessao.usuarioId, sessao.preencherBots, sessao.nivelBot);
    const prepararSala = () => {
      if (sessao.tipo !== 'online') return;
      const atual = sessao.armazem.getSnapshot();
      for (const acao of preparar(atual)) sessao.armazem.enviarSala(acao);
    };
    const cancelar = sessao.armazem.subscribe(prepararSala);
    sessao.armazem.conectar();
    return () => {
      cancelar();
      sessao.armazem.fechar();
    };
  }, [sessao]);

  if (estado.sala?.estado === 'sala')
    return (
      <SalaEspera
        sala={estado.sala}
        assento={estado.assento}
        presenca={estado.presenca}
        conexao={estado.conexao}
        usuarioId={sessao.usuarioId}
        enviarSala={sessao.armazem.enviarSala}
        sair={aoSair}
        {...(estado.erro ? { erro: fraseErro(estado.erro.codigo) } : {})}
      />
    );
  if (!estado.visao && estado.sala && ['encerrada', 'abandonada'].includes(estado.sala.estado)) {
    return (
      <Espera
        texto={estado.sala.estado === 'abandonada' ? textos.abandonada : textos.encerrada}
        aoSair={aoSair}
      />
    );
  }
  if (!estado.visao)
    return (
      <Espera
        texto={
          estado.erro
            ? fraseErro(estado.erro.codigo)
            : sessao.tipo === 'local'
              ? textos.preparandoLocal
              : estado.conexao !== 'conectado'
                ? fraseConexao(estado.conexao)
                : textos.aguardando
        }
        aoSair={aoSair}
      />
    );
  return (
    <Mesa
      armazem={sessao.armazem}
      aoSair={aoSair}
      modo={sessao.tipo}
      {...(aoReiniciar ? { aoReiniciar } : {})}
    />
  );
}

function Espera({ texto, aoSair }: { texto: string; aoSair?: () => void }) {
  return (
    <main className="carregando">
      <img className="selo" src={arte.selo} alt="" />
      <p role="status">{texto}</p>
      {aoSair && (
        <button type="button" onClick={aoSair}>
          {textos.voltar}
        </button>
      )}
    </main>
  );
}

class ProtecaoInterface extends Component<
  PropsWithChildren<{ aoSair: () => void }>,
  { falhou: boolean }
> {
  override state = { falhou: false };
  static getDerivedStateFromError() {
    return { falhou: true };
  }
  override render() {
    return this.state.falhou ? (
      <Espera
        texto={textos.falhaInterface}
        aoSair={() => {
          this.setState({ falhou: false });
          this.props.aoSair();
        }}
      />
    ) : (
      this.props.children
    );
  }
}
