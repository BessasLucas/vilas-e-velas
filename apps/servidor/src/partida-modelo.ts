/** Guarda os tipos e erros compartilhados da partida; nunca acessa armazenamento ou rede. */
import type { ConfigPartida, Estado, Sementes } from '@vivelas/motor';
import type { AssentoPublico, ConfigSala, Prazo, SalaPublica } from '@vivelas/protocolo';

export type UsuarioMesa = { id: string; nome: string };

export interface CriacaoPartida {
  id: string;
  codigo: string;
  usuario: UsuarioMesa;
  config: ConfigSala;
}

export type AnexoConexao = {
  usuario: UsuarioMesa;
  aberta: boolean;
  saudou: boolean;
  janela: number;
  mensagens: number;
};

export interface MetaPartida {
  sala: SalaPublica;
  sementes: Sementes;
  configMotor: ConfigPartida | null;
  prazos: Prazo[];
  semHumanosDesde: number | null;
  pausadaEm: number | null;
  ordemEntrada: string[];
  criadaEm: number;
  iniciadaEm: number | null;
  encerradaEm: number | null;
  catalogoPendente: boolean;
  proximoBotEm: number | null;
}

export class FalhaPartida extends Error {
  constructor(readonly codigo: string) {
    super(codigo);
  }
}

export function falhar(codigo: string): never {
  throw new FalhaPartida(codigo);
}

export const respostaErro = (codigo: string, status: number): Response =>
  Response.json({ codigo }, { status });

export const numeroFinal = (estado: Estado | null): number => (estado?.proximoEvento ?? 0) - 1;

export function assentoDoUsuario(meta: MetaPartida, usuario: string): AssentoPublico | undefined {
  return meta.sala.assentos.find((assento) => assento.usuario === usuario);
}
