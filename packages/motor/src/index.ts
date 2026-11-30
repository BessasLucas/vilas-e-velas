export type Json = null | boolean | number | string | Json[] | { [chave: string]: Json };

export type IdJogador = number;

export type Recursos = Partial<
  Record<'pedra' | 'barro' | 'feno' | 'madeira' | 'ovelha' | 'ouro', number>
>;

export interface ConfigPartida {
  regras: {
    id: string;
    versao: number;
    modulos: string[];
    opcoes?: Record<string, Json>;
  };
  mapa: { id: string; opcoes?: Record<string, Json> };
  jogadores: Array<{ id: IdJogador; bot?: boolean }>;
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

export interface Evento {
  n: number;
  tipo: string;
  turno: number;
  autor: IdJogador | null;
  dados: Record<string, Json>;
  visivel: 'todos' | IdJogador[];
  publico?: Record<string, Json>;
}

export type EventoVisivel = Omit<Evento, 'visivel' | 'publico'>;

export type CodigoErro = string;

export interface AcaoLegal {
  tipo: string;
  alvos?: Record<string, Json[]>;
  custo?: Recursos;
  pagavel?: boolean;
  motivo?: CodigoErro;
  limites?: Record<string, Json>;
}

export type Resultado =
  | { ok: true; estado: Estado; eventos: Evento[] }
  | { ok: false; erro: { codigo: CodigoErro; params?: Record<string, Json> } };

export interface Pendencia {
  jogador: IdJogador;
  tipo: string;
}

export interface Modulo {
  id: string;
  versao: number;
  requer?: string[];
  definicoes: object;
}

export interface Estado {
  versaoEsquema: number;
  regras: ConfigPartida['regras'];
}

export interface Visao {
  versaoEsquema: number;
  regras: ConfigPartida['regras'];
}
