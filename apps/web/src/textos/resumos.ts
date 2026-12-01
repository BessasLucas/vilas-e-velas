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
};
