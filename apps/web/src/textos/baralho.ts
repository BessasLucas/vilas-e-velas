import type { DefinicoesClassico } from '@vivelas/conteudo';

export const baralho = {
  recursos: 'Seus recursos',
  develops: 'Develops',
  pesquisas: 'Pesquisas',
  recurso: 'Recurso do vale',
  abrirRecurso: (nome: string, quantidade: number) => `${nome}: ${quantidade}. Consultar recurso`,
  naMao: (quantidade: number) => `${quantidade} na mão`,
  recemCompradas: (quantidade: number) =>
    `${quantidade} recém-comprada${quantidade === 1 ? '' : 's'}`,
  suaQuantidade: (nome: string, quantidade: number) => `Você tem ${quantidade} ${nome} na mão.`,
  ausente: 'Você não tem esta carta',
  adquirida: 'Pesquisada',
  disponivel: 'Disponível neste turno',
  indisponivel: 'Indisponível neste momento',
  faltaRecursos: 'Faltam recursos',
  reconectando: 'Aguardando a conexão para confirmar.',
  voltarJogo: 'Voltar ao tabuleiro',
  voltarDevelops: 'Voltar aos Develops',
  voltarPesquisas: 'Voltar às pesquisas',
  jogar: 'Jogar Develop',
  jogarNome: (nome: string) => `Jogar ${nome}`,
  pesquisar: 'Pesquisar',
  pesquisarNome: (nome: string) => `Pesquisar ${nome}`,
  detalhe: 'Detalhes',
  custo: (custo: string) => `Custo: ${custo}`,
  cartaPassiva: 'Develop passivo',
  pesquisaPermanente: 'Pesquisa permanente',
};

const usoDevelop: Record<string, string> = {
  safraExtra: 'Após jogar, toque no terreno no mapa para ativar a produção.',
  ventoForte: 'Após jogar, toque no terreno no mapa para mover a cavalaria real.',
  pedagio: 'Efeito imediato. Só afeta rivais de quem você pode roubar. Ouro pode ser recolhido.',
  pepita: 'O Ouro entra imediatamente na sua mão.',
  mutirao:
    'Escolha Rota ou Barco e um local no mapa. Use antes de encerrar o turno. As regras de conexão continuam valendo.',
  reliquia: 'O ponto é privado até o fim e a carta não consome o Develop do turno.',
};

const usoPesquisa: Record<string, string> = {
  engenharia:
    'Vale para suas próximas construções. As regras de conexão e os limites de peças continuam valendo.',
  abrigos: 'Vale também quando a cavalaria real estiver sobre um dos seus terrenos.',
  mercado: 'A taxa do porto específico continua disponível quando você tem construção nele.',
};

export function detalhesDevelop(tipo: string, passiva: boolean): string[] {
  return [
    ...(usoDevelop[tipo] ? [usoDevelop[tipo]] : []),
    ...(passiva
      ? []
      : ['Um Develop por turno. Cartas recém-compradas aguardam seu próximo turno.']),
  ];
}

function regraOuro(taxaOuro: number): string {
  return `Cada ${taxaOuro} Ouro cobre 1 recurso que faltar numa compra.`;
}

export function detalhesPesquisa(
  tipo: string,
  definicoes: DefinicoesClassico,
  comBando: boolean,
): string[] {
  const detalhes = [
    ...(tipo === 'batedores'
      ? [
          `A escolha vale após uma rolagem do seu turno, exceto quando sai ${definicoes.base.dados.cavalaria}. Escolha entre os recursos básicos, sem Ouro. Pesquisar não concede o recurso imediatamente.`,
        ]
      : usoPesquisa[tipo]
        ? [usoPesquisa[tipo]]
        : []),
    `Pesquise uma vez, na fase de ações do seu turno. O efeito é permanente e não consome seu Develop do turno. ${regraOuro(definicoes.base.taxas.ouro)}`,
  ];
  if (!comBando) return detalhes;
  const { sinais, margemSinal } = definicoes.bando;
  const avisos = [
    [sinais.comercio.tecnologia, `No Sinal de Comércio, receba ${sinais.comercio.premio} Ouro.`],
    [
      sinais.ciencia.tecnologia,
      `No Sinal de Ciência, receba até ${sinais.ciencia.premio} Develop(s), conforme o baralho.`,
    ],
    [
      sinais.defesa.tecnologia,
      `No Sinal de Defesa, ative até ${sinais.defesa.premio} Sentinela(s) inativa(s).`,
    ],
  ];
  const aviso = avisos.find(([tecnologia]) => tecnologia === tipo)?.[1];
  if (aviso)
    detalhes.push(
      `${aviso} O dado vermelho deve ser menor ou igual ao total dos seus Cabeçotes e Bastiões mais ${margemSinal}.`,
    );
  return detalhes;
}

export function detalhesRecurso(recurso: string, taxaOuro: number): string[] {
  return [
    recurso === 'ouro'
      ? regraOuro(taxaOuro)
      : 'Use seus recursos para construir, negociar e comprar cartas. Os símbolos e as cores acompanham os mesmos materiais no mapa.',
  ];
}
