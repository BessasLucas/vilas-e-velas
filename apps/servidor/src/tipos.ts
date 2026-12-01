import type { PartidaDO } from './partida.js';

export interface Env {
  DB: D1Database;
  PARTIDA: DurableObjectNamespace<PartidaDO>;
  ASSETS?: Fetcher;
  AMBIENTE: string;
  IDENTIDADE?: string;
  LIMITE_IDENTIDADES_POR_IP?: string;
  JANELA_IDENTIDADES_SEGUNDOS?: string;
  ACCESS_TEAM_DOMAIN: string;
  ACCESS_AUD: string;
  /** Só o valor literal ligado autoriza novas configurações de bots difíceis. */
  BOT_DIFICIL?: string;
}

export interface Relogio {
  agora(): number;
}

export const relogioSistema: Relogio = { agora: () => Date.now() };

export interface Usuario {
  id: string;
  nome: string;
}
