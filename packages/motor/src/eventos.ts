import type {
  FaceEvento,
  PecaLigacao,
  Recurso,
  RecursoBasico,
  Recursos,
  Tecnologia,
  TipoCarta,
} from '@vivelas/conteudo';
import type { AtaqueBando, Contrato, IdJogador, SorteioOrdem } from './tipos.js';

/** Catálogo fechado de fatos da primeira versão. O discriminante preserva os dados. */
export interface DadosPorEvento {
  preparacaoIniciada: { casas: number; ordem: IdJogador[] };
  ordemSorteada: SorteioOrdem;
  casaFundada: { jogador: IdJogador; vertice: string } & (
    | { preparacao: true; ganhos: Recursos }
    | { preparacao: false; ouro: number; pioneiro: boolean; ilha: number }
  );
  ligacaoConstruida: { jogador: IdJogador; aresta: string; peca: PecaLigacao } & (
    { preparacao: true } | { preparacao: false; gratis: boolean; ouro: number }
  );
  partidaIniciada: { jogador: IdJogador };
  dadosRolados: { jogador: IdJogador; dados: number[]; soma: number };
  recursosProduzidos: { terrenos: number[]; ganhos: Recursos[] };
  descartesExigidos: { descartes: Record<IdJogador, number> };
  escolhaConcedida: { jogador: IdJogador; quantidade: number };
  turnoEncerrado: { jogador: IdJogador; proximo: IdJogador };
  recursosDescartados: { jogador: IdJogador; recursos: Recursos; quantidade: number };
  cavalariaMovida: { jogador: IdJogador; terreno: number };
  recursoRoubado: { de: IdJogador; para: IdJogador; recurso: Recurso };
  recursoEscolhido: { jogador: IdJogador; recurso: RecursoBasico };
  barcoMovido: { jogador: IdJogador; origem: string; destino: string };
  cabecoteErguido: { jogador: IdJogador; vertice: string; ouro: number };
  trocaBancoRealizada: {
    jogador: IdJogador;
    dar: RecursoBasico;
    receber: RecursoBasico;
    taxa: number;
  };
  trocaProposta: { jogador: IdJogador; oferta: Recursos; pedido: Recursos };
  trocaRespondida: { jogador: IdJogador; aceita: boolean };
  trocaConcluida: { jogador: IdJogador; parceiro: IdJogador; oferta: Recursos; pedido: Recursos };
  trocaCancelada: { jogador: IdJogador };
  cartaComprada: { jogador: IdJogador; carta: TipoCarta; ouro: number };
  cartaJogada: { jogador: IdJogador; carta: TipoCarta };
  pedagioCobrado: { de: IdJogador; para: IdJogador; recurso: Recurso };
  pedagioConcluido: { jogador: IdJogador; alvos: IdJogador[] };
  ouroRecebido: { jogador: IdJogador; quantidade: number; origem: 'pepita' };
  ligacoesConcedidas: { jogador: IdJogador; quantidade: number };
  safraRealizada: { jogador: IdJogador; terreno: number; ganhos: Recursos[] };
  tecnologiaPesquisada: { jogador: IdJogador; tecnologia: Tecnologia; ouro: number };
  tituloRedeAlterado: { anterior: IdJogador | null; jogador: IdJogador | null; pontos: number };
  partidaVencida: { jogador: IdJogador; pontos: number };
  cartaConcedida: { jogador: IdJogador; carta: TipoCarta; origem: 'bando' };
  dadoEventoRolado: { face: FaceEvento };
  bandoAvancou: { passo: number; limite: number };
  bandoRecuou: { resultado: AtaqueBando };
  bandoAtacou: { resultado: AtaqueBando; desativadas: string[] };
  sinalResolvido: {
    face: Exclude<FaceEvento, 'bando'>;
    vermelho: number;
    premiados: IdJogador[];
    sentinelasAtivadas: string[];
    premio: number;
  };
  sentinelaRecrutada: { jogador: IdJogador; vertice: string; nivel: number; ouro: number };
  sentinelaAtivada: { jogador: IdJogador; vertice: string; ouro: number };
  sentinelaPromovida: { jogador: IdJogador; vertice: string; nivel: number; ouro: number };
  sentinelaMovida: {
    jogador: IdJogador;
    origem: string;
    destino: string;
    deslocada: IdJogador | null;
    refugio: string | null;
  };
  cavalariaExpulsa: { jogador: IdJogador; vertice: string };
  bastiaoErguido: { jogador: IdJogador; vertice: string; ouro: number };
  contratoEntregue: { jogador: IdJogador; contrato: Contrato; ouro: number; substituto: Contrato };
  prazosContratosReduzidos: { prazos: { contrato: number; prazo: number }[] };
  contratosVencidos: { vencidos: Contrato[]; substitutos: Contrato[] };
}

/** Só estas variantes admitem uma projeção pública diferente dos dados completos. */
export interface DadosPublicosPorEvento {
  recursosDescartados: { jogador: IdJogador; quantidade: number };
  recursoRoubado: { de: IdJogador; para: IdJogador };
  cartaComprada: { jogador: IdJogador; ouro: number };
  pedagioCobrado: { de: IdJogador; para: IdJogador };
  cartaConcedida: { jogador: IdJogador; origem: 'bando' };
}
export type TipoEvento = keyof DadosPorEvento;
export type DadosPublicos<K extends TipoEvento> = K extends keyof DadosPublicosPorEvento
  ? DadosPublicosPorEvento[K]
  : never;
interface MetadadosEvento {
  n: number;
  turno: number;
  autor: IdJogador | null;
}
export type EventoDe<K extends TipoEvento> = MetadadosEvento & {
  tipo: K;
  dados: DadosPorEvento[K];
  visivel: 'todos' | IdJogador[];
  publico?: DadosPublicos<K>;
};
export type Evento = { [K in TipoEvento]: EventoDe<K> }[TipoEvento];
/** Nas cinco variantes privadas, o observador pode receber somente os dados públicos. */
export type EventoVisivel = {
  [K in TipoEvento]: MetadadosEvento & { tipo: K; dados: DadosPorEvento[K] | DadosPublicos<K> };
}[TipoEvento];
