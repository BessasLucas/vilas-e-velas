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

export type NivelBot = 'facil' | 'normal' | 'dificil';

/** Limites de trabalho, nunca dependentes de relógio ou carga da máquina. */
export interface OrcamentoSimulacao {
  amostras: number;
  rodadas: number;
  opcoes: number;
  maximoPassos: number;
  margem: number;
}

export const ORCAMENTO_SERVIDOR: Readonly<OrcamentoSimulacao> = Object.freeze({
  amostras: 3,
  rodadas: 2,
  opcoes: 3,
  maximoPassos: 60,
  margem: 0.25,
});
// O padrão local usa o mesmo orçamento cuja força foi medida. O chamador pode
// ampliar os limites explicitamente, sem prometer melhora de força sem novo ensaio.
export const ORCAMENTO_LOCAL: Readonly<OrcamentoSimulacao> = Object.freeze({
  ...ORCAMENTO_SERVIDOR,
});

export type OpcoesBot = Partial<ConfiguracaoEstrategia> & {
  nivel?: NivelBot;
  simulacao?: Partial<OrcamentoSimulacao>;
};

export function resolverOrcamento(opcoes: Partial<OrcamentoSimulacao> = {}): OrcamentoSimulacao {
  const resultado = { ...ORCAMENTO_LOCAL, ...opcoes };
  for (const chave of ['amostras', 'rodadas', 'opcoes', 'maximoPassos'] as const) {
    if (!Number.isSafeInteger(resultado[chave]) || resultado[chave] < 1)
      throw new Error('orcamentoSimulacaoInvalido');
  }
  if (!Number.isFinite(resultado.margem) || resultado.margem < 0)
    throw new Error('orcamentoSimulacaoInvalido');
  return resultado;
}

export function resolverConfiguracao(opcoes: OpcoesBot): ConfiguracaoEstrategia {
  return {
    ...CONFIGURACAO_PADRAO,
    ...opcoes,
    ordemTecnologias: opcoes.ordemTecnologias ?? CONFIGURACAO_PADRAO.ordemTecnologias,
  };
}
