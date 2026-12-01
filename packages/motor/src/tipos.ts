import type {
  DefinicoesClassico,
  Recursos,
  Tecnologia,
  TipoCarta,
  PecaLigacao,
  FaceEvento,
  Recurso,
} from '@vivelas/conteudo';
import type { Geografia, GeografiaCompacta } from './geografia.js';
import type { EstadoRng } from './aleatorio.js';
import type { DadosPorEvento, DadosPublicos, Evento, TipoEvento } from './eventos.js';
export type {
  DadosPorEvento,
  DadosPublicosPorEvento,
  DadosPublicos,
  TipoEvento,
  EventoDe,
  Evento,
  EventoVisivel,
} from './eventos.js';

export type { Recursos } from '@vivelas/conteudo';
export type Json = null | boolean | number | string | Json[] | { [chave: string]: Json };
export type IdJogador = number;
export interface ConfigPartida {
  regras: { id: string; versao: number; modulos: string[]; opcoes?: Record<string, Json> };
  mapa: { id: string; opcoes?: Record<string, Json> };
  jogadores: { id: IdJogador; bot?: boolean }[];
}
export interface Sementes {
  mapa: number;
  jogo: number;
}
export interface Comando {
  jogador: IdJogador;
  tipo: string;
  [parametro: string]: Json;
}
export type CodigoErro = string;
export interface Erro {
  codigo: CodigoErro;
  params?: Record<string, Json>;
}
export interface AcaoLegal {
  tipo: string;
  alvos?: Record<string, Json[]>;
  custo?: Recursos;
  pagavel?: boolean;
  motivo?: CodigoErro;
  limites?: Record<string, Json>;
}
export type Resultado = { ok: true; estado: Estado; eventos: Evento[] } | { ok: false; erro: Erro };
export interface Pendencia {
  jogador: IdJogador;
  tipo: string;
}
export type Fase =
  | 'preparacao'
  | 'rolar'
  | 'descartar'
  | 'cavalaria'
  | 'roubar'
  | 'escolher'
  | 'acoes'
  | 'safra'
  | 'troca'
  | 'fim';
export type Carta = { tipo: TipoCarta; turno: number };
export type Jogador = {
  id: IdJogador;
  bot: boolean;
  recursos: Recursos;
  tecnologias: Tecnologia[];
  cartas: Carta[];
  ilhasNatais: number[];
};
export type Construcao = { dono: IdJogador; nivel: number };
export type Ligacao = { dono: IdJogador | null; peca: PecaLigacao | null; turno?: number };
export type Sentinela = {
  dono: IdJogador;
  nivel: number;
  ativa: boolean;
  turno: number;
  promovida: number;
};
export type Proposta = {
  de: IdJogador;
  oferta: Recursos;
  pedido: Recursos;
  respostas: Record<number, boolean | null>;
};
export type Contrato = {
  id: number;
  entreposto: number;
  pedido: Recursos;
  premio: { pontos: number; ouro: number };
  prazo: number;
};
export type AtaqueBando = {
  turno: number;
  forca: number;
  defesa: number;
  partes: number[];
  venceu: boolean;
  defensor: IdJogador | null;
  premiados: IdJogador[];
  perdas: { jogador: IdJogador; vertice: string }[];
};
export type EstadoBando = {
  passo: number;
  ataques: number;
  dado: FaceEvento | null;
  ultimo: AtaqueBando | null;
  sentinelas: Record<string, Sentinela>;
  defesas: Record<number, number>;
};
export type EstadoContratos = {
  abertos: Contrato[];
  proximoId: number;
  entregouNoTurno: boolean;
  jogadores: Record<number, { entregas: number; pontos: number }>;
};
export type Contadores = { produzido: Recursos; gasto: Recursos; despejado: Recursos };
/** Rolagens do sorteio da ordem: uma rodada com todos e, em empate no topo, só os empatados. */
export type SorteioOrdem = {
  rodadas: { jogador: IdJogador; dados: number[] }[][];
  primeiro: IdJogador;
};
export interface FatiasModulos {
  preparacao: {
    etapa: 'casa' | 'ligacao';
    indice: number;
    ultimaCasa: string | null;
    /** Esquema 3: null quando a edição não sorteia a ordem (o primeiro assento começa). */
    sorteio: SorteioOrdem | null;
  };
  producao: {
    dados: number[] | null;
    ultimaProducao: { turno: number; ganhos: Recursos[] } | null;
  };
  cavalaria: {
    terreno: number;
    descartes: Record<number, number>;
    alvosRoubo: IdJogador[];
    ultimoRoubo: { de: IdJogador; para: IdJogador; recurso: Recurso } | null;
    semRoubo: boolean;
    escolhasPendentes: number;
  };
  construcao: { barcoMovido: boolean; ligacoesGratis: number };
  comercio: { proposta: Proposta | null; propostasNoTurno: number };
  cartas: { baralho: TipoCarta[]; cartaJogada: boolean };
  tecnologias: Record<string, Json>;
  pontuacao: { donoRede: IdJogador | null };
  estatisticas: {
    jogadores: Record<number, Contadores>;
    rolagens: number[];
    historicoPontos: number[][];
  };
  bando?: EstadoBando;
  contratos?: EstadoContratos;
  [id: string]: Json | undefined;
}
export interface Estado {
  versaoEsquema: number;
  regras: ConfigPartida['regras'];
  mapa: ConfigPartida['mapa'];
  sementeMapa: number;
  geografia: GeografiaCompacta;
  rng: EstadoRng;
  jogadores: Jogador[];
  construcoes: Record<string, Construcao>;
  ligacoes: Record<string, Ligacao>;
  fase: Fase;
  atual: IdJogador;
  turno: number;
  vencedor: IdJogador | null;
  proximoEvento: number;
  modulos: FatiasModulos;
}
export interface Visao {
  versaoEsquema: number;
  regras: ConfigPartida['regras'];
  mapa: ConfigPartida['mapa'];
  sementeMapa: number;
  geografia: Geografia;
  fase: Fase;
  atual: IdJogador;
  turno: number;
  vencedor: IdJogador | null;
  construcoes: Record<string, Construcao>;
  ligacoes: Record<string, Ligacao>;
  jogadores: Record<string, Json>[];
  modulos: Record<string, Json>;
}
export interface Contexto {
  estado: Estado;
  geografia: Geografia;
  definicoes: DefinicoesClassico;
  emitir<K extends TipoEvento>(
    tipo: K,
    dados: DadosPorEvento[K],
    visivel?: 'todos' | IdJogador[],
    publico?: DadosPublicos<K>,
    autor?: IdJogador | null,
  ): void;
  disparar(gancho: string, dados?: Record<string, Json>): void;
  consultar(consulta: string, dados?: Record<string, Json>): Json[];
}
export interface Modulo {
  id: string;
  versao: number;
  requer?: string[];
  definicoes: object;
  validarDefinicoes(definicoes: DefinicoesClassico): boolean;
  estadoInicial?(ctx: Contexto): Json;
  comandos?: Record<
    string,
    {
      validar(ctx: Contexto, comando: Comando): Erro | null;
      executar(ctx: Contexto, comando: Comando): void;
    }
  >;
  ganchos?: Record<string, (ctx: Contexto, dados: Record<string, Json>) => void>;
  consultas?: Record<string, (ctx: Contexto, dados: Record<string, Json>) => Json>;
  acoesLegais?(ctx: Contexto, jogador: IdJogador): AcaoLegal[];
  visao?(ctx: Contexto, observador: IdJogador | null): Json;
  pendencias?(ctx: Contexto): Pendencia[];
  acaoPadrao?(ctx: Contexto, jogador: IdJogador): Comando | null;
}
