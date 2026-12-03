/** Dados de domínio compartilhados. Este pacote não contém execução de regras. */
export type RecursoBasico = 'pedra' | 'barro' | 'feno' | 'madeira' | 'ovelha';
export type Recurso = RecursoBasico | 'ouro';
export type Recursos = Partial<Record<Recurso, number>>;
export type TipoTerreno =
  'pedreira' | 'barreiro' | 'campina' | 'floresta' | 'pasto' | 'garimpo' | 'deserto';
export type TipoCarta = 'safraExtra' | 'ventoForte' | 'pedagio' | 'pepita' | 'mutirao' | 'reliquia';
export type Tecnologia = 'engenharia' | 'abrigos' | 'mercado' | 'batedores';
export type PecaLigacao = 'rota' | 'barco';
export type FaceEvento = 'bando' | 'comercio' | 'ciencia' | 'defesa';
export type EstiloMapa =
  'marAberto' | 'terraFirme' | 'ilhasIrmas' | 'cordilheira' | 'passagem' | 'sertao';
export interface DefinicaoEstiloMapa {
  id: EstiloMapa;
  versao: number;
  ilhas: number;
  ilhotas: number;
  desertos: number;
  minIlhas: number;
  maxIlhas: number;
  minIlhotas: number;
  principal: number;
  iguais: boolean;
  expoenteFronteira: number;
  ilhotasNoMeio: boolean;
  desertoJunto: boolean;
}

export interface DefinicaoMapa {
  id: string;
  versao: number;
  raio: number;
  terra: number;
  ilhas: number;
  ilhotas: number;
  desertos: number;
  entrepostos: number;
  tamanho: number;
  tamanhoIlhota: number;
  pesosTerreno: Record<RecursoBasico, number>;
  sequenciaNumeros: number[];
  numerosFortes: number[];
  tentativasNumeros: number;
  tentativasIlhas: number;
  tentativasSementes: number;
  distanciaMinimaSementes: number;
  tamanhoMinimoIlha: number;
  pesoMinimoIlha: number;
  variacaoPesoIlha: number;
  deslocamentoEntreposto: number;
}

export interface DefinicoesBase {
  custos: Record<'rota' | 'barco' | 'casa' | 'cabecote' | 'carta', Recursos>;
  custosEngenharia: Record<PecaLigacao, Recursos>;
  tecnologias: Record<Tecnologia, { custo: Recursos }>;
  cartas: Record<TipoCarta, { quantidade: number; passiva: boolean }>;
  limites: { rotas: number; barcos: number; casas: number; cabecotes: number };
  pontos: {
    vitoria: number;
    rede: number;
    pioneiro: number;
    casa: number;
    cabecote: number;
    tecnologia: number;
    reliquia: number;
  };
  redeMinima: number;
  taxas: { ouro: number; banco: number; mercado: number; entreposto: number };
  limiteMao: number;
  divisorDescarte: number;
  dados: { quantidade: number; faces: number; cavalaria: number };
  /**
   * `sorteioOrdem` (edição 3 em diante): antes da fundação cada jogador rola os dados; a maior
   * soma começa e a ordem segue a da mesa a partir dele. Empatados no topo rolam de novo.
   */
  preparacao: { casas: number; recursosPorTerreno: number; sorteioOrdem?: boolean };
  producao: { casa: number; cabecote: number; bastiao: number };
  pepita: number;
  mutirao: number;
  pedagioPorRival: number;
  escolhasBatedores: number;
  limitePedidoTroca: number;
  recursosPorRoubo: number;
  recursosPorEscolha: number;
  recebidosBanco: number;
  minimoTroca: number;
  cartasPorCompra: number;
  cartasPorTurno: number;
  /** Edição 4 em diante: o gerador refaz o mapa até ter pontos bons suficientes. */
  qualidadeMapa?: QualidadeMapa;
}

/**
 * Ponto bom: vértice que toca três terrenos produtivos de recursos diferentes cuja soma de
 * chances nos dados (combinações em 36) chega a `chanceMinima`. O gerador sorteia até
 * `tentativas` mapas e fica com o primeiro que atinge o mínimo do formato, ou com o melhor.
 */
export interface QualidadeMapa {
  pontosBonsMinimos: Record<string, number>;
  chanceMinima: number;
  tentativas: number;
  /** Ajustes de forma por estilo; só mudam como as ilhas crescem, nunca quantas são. */
  ajustesEstilo: Partial<Record<EstiloMapa, { expoenteFronteira: number }>>;
}
export interface DefinicoesBando {
  custos: Record<'sentinela' | 'ativar' | 'promover' | 'bastiao', Recursos>;
  limites: { bastioes: number; sentinelas: number };
  passos: number;
  nivelMaximo: number;
  nivelInicial: number;
  niveisPorPromocao: number;
  cartasPorEmpate: number;
  pontosDefensor: number;
  pontosBastiao: number;
  facesEvento: FaceEvento[];
  sinais: Record<'comercio' | 'ciencia' | 'defesa', { tecnologia: Tecnologia; premio: number }>;
  margemSinal: number;
  facesProducao: number;
  centroProducao: number;
}
export interface DefinicoesContratos {
  abertos: number;
  prazo: number;
  probabilidadeGrande: number;
  pequeno: { quantidades: number[]; premio: { pontos: number; ouro: number } };
  grande: { quantidades: number[]; premio: { pontos: number; ouro: number } };
  entregasPorTurno: number;
}
export interface DefinicoesClassico {
  base: DefinicoesBase;
  bando: DefinicoesBando;
  contratos: DefinicoesContratos;
  estatisticas: { contadores: ('produzido' | 'gasto' | 'despejado')[] };
}
export interface ConjuntoRegras {
  id: string;
  versao: number;
  minJogadores: number;
  maxJogadores: number;
  modulos: string[];
  expansoes: string[];
  definicoes: DefinicoesClassico;
}
