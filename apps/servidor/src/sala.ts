/** Guarda sala de espera, configuração e assentos; nunca aplica comandos em jogo ou acessa D1. */
import { BRASOES_ASSENTOS, CORES_ASSENTOS, resolverRegras } from '@vivelas/conteudo';
import { criarPartida } from '@vivelas/motor';
import type { AssentoPublico, ConfigSala, MensagemCliente, NivelBot } from '@vivelas/protocolo';
import { carregarEstado, guardarInstantaneo, guardarMeta } from './armazenamento.js';
import {
  anexo,
  atualizarPresenca,
  conexoes,
  enviarBoasVindas,
  transmitirPresenca,
  transmitirSala,
} from './conexoes.js';
import type { CriacaoPartida, MetaPartida, UsuarioMesa } from './partida-modelo.js';
import { assentoDoUsuario, FalhaPartida, falhar, numeroFinal } from './partida-modelo.js';
import { atualizarBot, atualizarPrazos } from './relogio.js';
import type { Env, Relogio } from './tipos.js';

type AmbienteBots = Pick<Env, 'BOT_DIFICIL'>;
type ContextoSala = { ctx: DurableObjectState; relogio: Relogio; env: AmbienteBots };

export function niveisBotDisponiveis(env: AmbienteBots): NivelBot[] {
  return env.BOT_DIFICIL === 'ligado' ? ['facil', 'normal', 'dificil'] : ['facil', 'normal'];
}

/** Também completa salas anteriores à publicação da semente, sem mudar seu mapa. */
export function atualizarOpcoesPublicas(meta: MetaPartida, env: AmbienteBots): void {
  meta.sala.niveisBotDisponiveis = niveisBotDisponiveis(env);
  meta.sala.config.mapa.opcoes = {
    ...meta.sala.config.mapa.opcoes,
    sementeMapa: meta.sementes.mapa,
  };
}

export function criarMetaPartida(
  criacao: CriacaoPartida,
  agora: number,
  env: AmbienteBots = {},
): MetaPartida {
  validarConfig(criacao.config);
  const sorteio = crypto.getRandomValues(new Uint32Array(2));
  const sementeMapa = criacao.config.mapa.opcoes?.sementeMapa;
  const meta: MetaPartida = {
    sala: {
      id: criacao.id,
      codigo: criacao.codigo,
      estado: 'sala',
      anfitriao: criacao.usuario.id,
      config: structuredClone(criacao.config),
      assentos: [criarAssento(0, criacao.usuario)],
      pausada: false,
    },
    sementes: {
      mapa: typeof sementeMapa === 'number' ? sementeMapa : sorteio[0]!,
      jogo: sorteio[1]!,
    },
    configMotor: null,
    prazos: [],
    semHumanosDesde: agora,
    pausadaEm: null,
    ordemEntrada: [criacao.usuario.id],
    criadaEm: agora,
    iniciadaEm: null,
    encerradaEm: null,
    catalogoPendente: true,
    proximoBotEm: null,
  };
  atualizarOpcoesPublicas(meta, env);
  return meta;
}

function criarAssento(assento: number, usuario: UsuarioMesa | null): AssentoPublico {
  return {
    assento,
    usuario: usuario?.id ?? null,
    nome: usuario?.nome ?? `Bot ${assento + 1}`,
    cor: CORES_ASSENTOS[assento % CORES_ASSENTOS.length]!,
    brasao: BRASOES_ASSENTOS[assento % BRASOES_ASSENTOS.length]!,
    bot: usuario === null,
    ...(usuario === null ? { nivelBot: 'normal' as const } : {}),
    desistiu: false,
    faltas: 0,
  };
}

function validarConfig(config: ConfigSala): void {
  try {
    const regras = resolverRegras(config.regras);
    if (config.vagas < regras.minJogadores || config.vagas > regras.maxJogadores)
      falhar('quantidadeJogadoresInvalida');
    criarPartida(
      {
        regras: config.regras,
        mapa: config.mapa,
        jogadores: Array.from({ length: config.vagas }, (_, id) => ({ id })),
      },
      { mapa: 0, jogo: 0 },
    );
  } catch (erro) {
    if (erro instanceof FalhaPartida) throw erro;
    falhar('configuracaoInvalida');
  }
}

function removerAssento(contexto: ContextoSala, meta: MetaPartida, numero: number): void {
  const removido = meta.sala.assentos.find((assento) => assento.assento === numero);
  meta.sala.assentos = meta.sala.assentos.filter((assento) => assento.assento !== numero);
  meta.ordemEntrada = meta.ordemEntrada.filter((id) => id !== removido?.usuario);
  if (removido?.usuario === meta.sala.anfitriao) {
    const proximo = meta.ordemEntrada.find((id) =>
      meta.sala.assentos.some((assento) => assento.usuario === id),
    );
    if (proximo) meta.sala.anfitriao = proximo;
    else {
      meta.sala.assentos = [];
      meta.sala.estado = 'encerrada';
      meta.encerradaEm = contexto.relogio.agora();
    }
  }
  if (!meta.sala.assentos.length) {
    meta.sala.estado = 'encerrada';
    meta.encerradaEm = contexto.relogio.agora();
  }
}

export function acaoSala(
  contexto: ContextoSala,
  meta: MetaPartida,
  usuario: UsuarioMesa,
  mensagem: Extract<MensagemCliente, { tipo: 'sala' }>,
): void {
  if (meta.sala.estado !== 'sala') falhar('salaFechada');
  const sala = meta.sala;
  atualizarOpcoesPublicas(meta, contexto.env);
  const atual = assentoDoUsuario(meta, usuario.id);
  if (
    ['expulsar', 'configurar', 'configurarBot', 'preencherBots', 'iniciar'].includes(
      mensagem.acao,
    ) &&
    sala.anfitriao !== usuario.id
  )
    falhar('somenteAnfitriao');
  if (
    (mensagem.acao === 'preencherBots' || mensagem.acao === 'configurarBot') &&
    mensagem.nivel === 'dificil' &&
    contexto.env.BOT_DIFICIL !== 'ligado'
  )
    falhar('botDificilIndisponivel');
  switch (mensagem.acao) {
    case 'entrar': {
      if (atual) break;
      const assento = Array.from({ length: sala.config.vagas }, (_, numero) => numero).find(
        (numero) => !sala.assentos.some((ocupado) => ocupado.assento === numero),
      );
      if (assento === undefined) falhar('salaLotada');
      const novo = criarAssento(assento, usuario);
      novo.cor = CORES_ASSENTOS.find(
        (cor) => !sala.assentos.some((ocupado) => ocupado.cor === cor),
      )!;
      sala.assentos.push(novo);
      meta.ordemEntrada.push(usuario.id);
      break;
    }
    case 'sair':
      if (!atual) falhar('semAssento');
      removerAssento(contexto, meta, atual.assento);
      break;
    case 'trocarAssento':
      if (!atual) falhar('semAssento');
      if (mensagem.assento >= sala.config.vagas) falhar('assentoInvalido');
      if (
        sala.assentos.some((assento) => assento.assento === mensagem.assento && assento !== atual)
      )
        falhar('assentoOcupado');
      atual.assento = mensagem.assento;
      atual.brasao = BRASOES_ASSENTOS[mensagem.assento % BRASOES_ASSENTOS.length]!;
      break;
    case 'trocarCor':
      if (!atual) falhar('semAssento');
      if (!(CORES_ASSENTOS as readonly string[]).includes(mensagem.cor)) falhar('corInvalida');
      if (sala.assentos.some((assento) => assento !== atual && assento.cor === mensagem.cor))
        falhar('corOcupada');
      atual.cor = mensagem.cor;
      break;
    case 'expulsar':
      if (atual?.assento === mensagem.assento) falhar('useSair');
      if (!sala.assentos.some((assento) => assento.assento === mensagem.assento))
        falhar('assentoInvalido');
      removerAssento(contexto, meta, mensagem.assento);
      break;
    case 'configurar':
      validarConfig(mensagem.config);
      if (sala.assentos.some((assento) => assento.assento >= mensagem.config.vagas))
        falhar('assentoOcupado');
      sala.config = mensagem.config;
      if (typeof mensagem.config.mapa.opcoes?.sementeMapa === 'number')
        meta.sementes.mapa = mensagem.config.mapa.opcoes.sementeMapa;
      atualizarOpcoesPublicas(meta, contexto.env);
      break;
    case 'configurarBot': {
      const bot = sala.assentos.find((assento) => assento.assento === mensagem.assento);
      if (!bot || !bot.bot || bot.usuario !== null) falhar('assentoInvalido');
      bot.nivelBot = mensagem.nivel;
      break;
    }
    case 'preencherBots':
      for (let numero = 0; numero < sala.config.vagas; numero++) {
        if (!sala.assentos.some((assento) => assento.assento === numero)) {
          const novo = criarAssento(numero, null);
          novo.nivelBot = mensagem.nivel ?? 'normal';
          novo.cor = CORES_ASSENTOS.find(
            (cor) => !sala.assentos.some((assento) => assento.cor === cor),
          )!;
          sala.assentos.push(novo);
        }
      }
      break;
    case 'iniciar': {
      if (
        contexto.env.BOT_DIFICIL !== 'ligado' &&
        sala.assentos.some((assento) => assento.bot && assento.nivelBot === 'dificil')
      )
        falhar('botDificilIndisponivel');
      const regras = resolverRegras(sala.config.regras);
      if (sala.assentos.length < regras.minJogadores || sala.assentos.length > regras.maxJogadores)
        falhar('quantidadeJogadoresInvalida');
      meta.configMotor = {
        regras: sala.config.regras,
        mapa: sala.config.mapa,
        jogadores: [...sala.assentos]
          .sort((a, b) => a.assento - b.assento)
          .map((assento) => ({ id: assento.assento, bot: assento.bot })),
      };
      const estado = criarPartida(meta.configMotor, meta.sementes);
      sala.estado = 'em_jogo';
      meta.iniciadaEm = contexto.relogio.agora();
      atualizarPrazos(contexto.relogio, meta, estado);
      atualizarBot(contexto.relogio, meta, estado);
      contexto.ctx.storage.transactionSync(() => {
        guardarInstantaneo(contexto.ctx, estado, -1);
        guardarMeta(contexto.ctx, meta);
      });
      break;
    }
  }
  sala.assentos.sort((a, b) => a.assento - b.assento);
  atualizarPresenca(contexto, meta);
  meta.catalogoPendente = true;
  guardarMeta(contexto.ctx, meta);
  transmitirSala(contexto.ctx, meta);
  transmitirPresenca(contexto.ctx, meta);
  for (const ws of conexoes(contexto.ctx))
    if (anexo(ws).saudou)
      enviarBoasVindas(contexto, ws, meta, numeroFinal(carregarEstado(contexto.ctx)));
}
