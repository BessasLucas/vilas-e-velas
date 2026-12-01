import { resolverRegrasAtuais } from '@vivelas/conteudo';
import type { AcaoLegal, Comando, ConfigPartida, Erro, EventoVisivel, Visao } from '@vivelas/motor';

export const VERSAO_PROTOCOLO = 1 as const;
export const MAX_BYTES_MENSAGEM = 8 * 1024;
export type ErroProtocolo = Erro;
export type ResultadoValidacao<T> = { ok: true; valor: T } | { ok: false; erro: ErroProtocolo };

export interface ConfigRelogio {
  decisaoMs: number;
  trocaMs: number;
  descarteMs: number;
  pausaMs: number;
  abandonoMs: number;
  botMs: number;
}
export interface ConfigSala {
  regras: ConfigPartida['regras'];
  mapa: ConfigPartida['mapa'];
  vagas: number;
  relogio: ConfigRelogio;
}
const regrasAtuais = resolverRegrasAtuais('classico');
export const CONFIG_SALA_PADRAO: ConfigSala = {
  regras: { id: regrasAtuais.id, versao: regrasAtuais.versao, modulos: [] },
  mapa: { id: 'pequeno', opcoes: { estilo: 'sorteado' } },
  vagas: 4,
  relogio: {
    decisaoMs: 90_000,
    trocaMs: 45_000,
    descarteMs: 45_000,
    pausaMs: 30 * 60_000,
    abandonoMs: 7 * 24 * 60 * 60_000,
    botMs: 250,
  },
};
export type PedidoCriarSala = Partial<Omit<ConfigSala, 'relogio'>> & {
  relogio?: Partial<ConfigRelogio>;
};
export type EstadoSala = 'sala' | 'em_jogo' | 'encerrada' | 'abandonada';
export type NivelBot = 'facil' | 'normal' | 'dificil';
export interface AssentoPublico {
  assento: number;
  usuario: string | null;
  nome: string;
  cor: string;
  brasao: string;
  bot: boolean;
  /** Ausente em salas antigas e em humanos: substitutos usam normal. */
  nivelBot?: NivelBot;
  desistiu: boolean;
  faltas: number;
}
export interface SalaPublica {
  id: string;
  codigo: string;
  estado: EstadoSala;
  anfitriao: string;
  config: ConfigSala;
  assentos: AssentoPublico[];
  pausada: boolean;
  /** Ausente em fotografias antigas; servidores atuais sempre anunciam sua capacidade. */
  niveisBotDisponiveis?: NivelBot[];
}
export interface Prazo {
  jogador: number;
  tipo: string;
  venceEm: number;
}
/** Geografia é estável; a semente pública do mapa viaja na configuração da sala. */
export type VisaoDinamica = Omit<Visao, 'geografia' | 'sementeMapa'>;
export type AcaoSala =
  | { acao: 'entrar' | 'sair' | 'iniciar' }
  | { acao: 'preencherBots'; nivel?: NivelBot }
  | { acao: 'configurarBot'; assento: number; nivel: NivelBot }
  | { acao: 'trocarAssento' | 'expulsar'; assento: number }
  | { acao: 'trocarCor'; cor: string }
  | { acao: 'configurar'; config: ConfigSala };
export type MensagemCliente =
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'ola'; desde: number }
  | ({ v: typeof VERSAO_PROTOCOLO; tipo: 'sala' } & AcaoSala)
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'comando'; id: string; comando: Comando }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'desistir' | 'ping' };
export interface ResultadoPartida {
  estado: 'encerrada' | 'abandonada';
  vencedor: number | null;
  jogadores: {
    assento: number;
    pontos: number;
    resultado: 'vitoria' | 'derrota' | 'abandono';
  }[];
}
export interface PresencaAssento {
  assento: number;
  conectado: boolean;
  bot: boolean;
}
export type MensagemServidor =
  | {
      v: typeof VERSAO_PROTOCOLO;
      tipo: 'bemVindo';
      assento: number | null;
      sala: SalaPublica;
      geografia: Visao['geografia'] | null;
      visao: VisaoDinamica | null;
      acoes: AcaoLegal[];
      prazos: Prazo[];
      n: number;
      eventos: EventoVisivel[];
    }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'sala'; sala: SalaPublica }
  | {
      v: typeof VERSAO_PROTOCOLO;
      tipo: 'avanco';
      n: number;
      eventos: EventoVisivel[];
      visao: VisaoDinamica;
      acoes: AcaoLegal[];
      prazos: Prazo[];
      id?: string;
    }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'recusa'; id: string | null; erro: ErroProtocolo }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'presenca'; assentos: PresencaAssento[] }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'fim'; resultado: ResultadoPartida }
  | { v: typeof VERSAO_PROTOCOLO; tipo: 'pong' };

export interface UsuarioPublico {
  id: string;
  nome: string;
}
export interface ResumoPartida {
  id: string;
  codigo: string;
  estado: EstadoSala;
  criadaEm: number;
  iniciadaEm: number | null;
  encerradaEm: number | null;
  vencedor: string | null;
}
export interface RespostaEu {
  usuario: UsuarioPublico;
  partidas: ResumoPartida[];
}
export interface PedidoAlterarNome {
  nome: string;
}
export interface RespostaAlterarNome {
  usuario: UsuarioPublico;
}
export interface RespostaCriarSala {
  id: string;
  codigo: string;
}
export type RespostaSala = SalaPublica;
export interface RespostaHistorico {
  partidas: ResumoPartida[];
}
