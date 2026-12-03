export const resumosTextos = {
  dados: 'Estatística dos dados',
  dadosVazios: 'Os dados ainda não foram rolados.',
  rolagens: (total: number) => `${total} ${total === 1 ? 'rolagem' : 'rolagens'}`,
  soma: (soma: number, quantidade: number) =>
    `Soma ${soma}: ${quantidade} ${quantidade === 1 ? 'vez' : 'vezes'}`,
  evolucao: 'Pontos por turno',
  grafico: 'Evolução dos pontos de cada jogador, incluindo a pontuação final revelada',
  pontosRevelados: 'A última marca inclui os pontos ocultos revelados no fim.',
  tabelaPontos: 'Ver valores por turno',
  turno: 'Turno',
  final: 'Final',
  pontosFinais: 'Pontos finais',
  revelados: (pontos: number) =>
    `+${pontos} ${pontos === 1 ? 'ponto revelado' : 'pontos revelados'}`,
  faixa: 'Resumo dos jogadores. Abrir placar completo',
  daVez: 'Na vez',
  desconectado: 'Desconectado',
  recursoCurto: 'rec.',
  cartaCurta: 'cart.',
  pontosCurto: 'pts',
  donoRede: 'Tem a Maior Rede',
  resumoJogador: (
    nome: string,
    pontos: number,
    recursos: number,
    cartas: number,
    vez: boolean,
    ausente: boolean,
  ) =>
    `${nome}: ${pontos} pontos visíveis, ${recursos} recursos e ${cartas} cartas${vez ? '. Na vez' : ''}${ausente ? '. Desconectado' : ''}`,
  desfazer: 'Desfazer',
  ultimosDados: (quem: string, dados: number[], soma: number) =>
    `Últimos dados: ${quem} rolou ${dados.join(' e ')}, soma ${soma}`,
  placarDados: 'Dados de cada rodada',
  rolouAgora: (quem: string, dados: number[], soma: number) =>
    `${quem} rolou ${dados.join(' e ')}: ${soma}`,
  rolagemAnterior: (quem: string, soma: number, turno: number) =>
    `Turno ${turno}: ${quem} tirou ${soma}`,
  ordemSorteada: 'Ordem sorteada nos dados',
  posicao: (n: number) => `${n}º`,
  quemComeca: (nome: string, soma: number) =>
    `${nome} tirou mais (${soma}) e começa. Depois, a vez segue a ordem da mesa.`,
  dadosDeCada: (lista: string) => `Dados: ${lista}.`,
  desempate: (nomes: string[], resultado: string) =>
    `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)} empataram no topo e rolaram de novo: ${resultado}.`,
  posicaoNaMesa: (nome: string, posicao: number) => `${posicao}º a jogar: ${nome}`,
};
