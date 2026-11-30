export interface ConfiguracaoEstrategia {
  alcance: number;
  alcanceExpedicao: number;
  alcanceComercial: number;
  ordemTecnologias: readonly string[];
  desempateAleatorio: number;
  descontoDistancia: number;
  bonusPontaLigacao: number;
  bonusRecursoNovo: number;
  pesoOuro: number;
  bonusEntreposto: number;
  bonusEntrepostoComContratos: number;
  bonusPrimeiraCosta: number;
  bonusIlhaNova: number;
  penalidadePropriaCavalaria: number;
  pesoPontoRivalCavalaria: number;
  pesoRivalSafra: number;
  limiarVentoForte: number;
  recursosSobrando: number;
  recursosDefesaExtra: number;
  maximoCasasEmJogo: number;
  passosBando: number;
  pontosVitoria: number;
  margemLiderTroca: number;
}

export const CONFIGURACAO_PADRAO: Readonly<ConfiguracaoEstrategia> = Object.freeze({
  alcance: 3,
  alcanceExpedicao: 6,
  alcanceComercial: 3,
  ordemTecnologias: ['mercado', 'batedores', 'engenharia', 'abrigos'],
  desempateAleatorio: 0.01,
  descontoDistancia: 0.6,
  bonusPontaLigacao: 3,
  bonusRecursoNovo: 1.5,
  pesoOuro: 0.7,
  bonusEntreposto: 1.2,
  bonusEntrepostoComContratos: 2.5,
  bonusPrimeiraCosta: 1.5,
  bonusIlhaNova: 4,
  penalidadePropriaCavalaria: 3,
  pesoPontoRivalCavalaria: 0.2,
  pesoRivalSafra: 0.6,
  limiarVentoForte: 8,
  recursosSobrando: 7,
  recursosDefesaExtra: 8,
  maximoCasasEmJogo: 5,
  passosBando: 6,
  pontosVitoria: 12,
  margemLiderTroca: 2,
});

export type OpcoesBot = Partial<ConfiguracaoEstrategia>;

export function resolverConfiguracao(opcoes: OpcoesBot): ConfiguracaoEstrategia {
  return {
    ...CONFIGURACAO_PADRAO,
    ...opcoes,
    ordemTecnologias: opcoes.ordemTecnologias ?? CONFIGURACAO_PADRAO.ordemTecnologias,
  };
}
