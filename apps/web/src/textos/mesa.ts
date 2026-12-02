import type { AcaoLegal, Json } from '@vivelas/motor';
export const mesaTextos = {
  marca: 'Vilas e Velas',
  menuMesa: 'Comandos da mesa',
  guia: 'Guia',
  som: 'Som',
  configuracoes: 'Configurações',
  sairCurto: 'Sair',
  reiniciar: 'Reiniciar partida',
  confirmarSaida: 'Confirmar saída',
  confirmarReinicio: 'Confirmar reinício',
  sairLocalAviso: 'Você voltará ao saguão e encerrará esta partida local.',
  sairOnlineAviso: 'Você voltará ao saguão. Seu lugar permanece na mesa.',
  reiniciarAviso: 'O progresso será apagado e a partida recomeçará com as mesmas opções de mesa.',
  meusNumeros: 'Meus números',
  semMeusNumeros: 'Seus números aparecem aqui depois que você fundar junto de um terreno numerado.',
  guiaMapa: 'Explorar o mapa',
  guiaMapaInstrucao:
    'Arraste para navegar, use dois dedos ou os controles de zoom e toque nos lugares para inspecionar. Ao escolher uma ação, o mapa destaca os lugares disponíveis.',
  guiaRecursos: 'Recursos do vale',
  develops: 'Develops',
  pesquisas: 'Pesquisas',
  arquipelago: 'Arquipélagos de São Telmo',
  mapa: 'Mapa do arquipélago. Arraste para explorar e use dois dedos para aproximar.',
  aproximar: 'Aproximar mapa',
  afastar: 'Afastar mapa',
  enquadrar: 'Ver todo o arquipélago',
  verTudo: 'Ver tudo',
  regiaoUtil: 'Voltar à região de jogo',
  territorio: 'Região',
  placar: 'Casas da expedição',
  historico: 'Diário da expedição',
  acoes: 'Suas ações',
  mais: 'Abrir ações',
  fechar: 'Fechar painel',
  voltar: 'Voltar',
  sair: 'Voltar ao saguão',
  confirmar: 'Confirmar',
  cancelar: 'Cancelar escolha',
  escolher: 'Escolher lugar',
  trocarLugar: 'Trocar lugar',
  escolherNoMapa: 'Toque em um dos lugares iluminados.',
  escolherNaLista: 'Escolher pela lista',
  listaLugares: 'Lugares disponíveis',
  lugar: 'Lugar',
  custo: 'Custo',
  semCusto: 'Sem custo',
  faltaRecursos: 'Faltam recursos',
  selecao: 'Confirme seu lugar',
  informacao: 'Sobre este lugar',
  terreno: 'Terreno',
  mar: 'Mar',
  entreposto: 'Porto',
  construcao: 'Construção',
  recursos: 'Sua mão',
  cartas: 'Suas cartas',
  tecnologias: 'Suas tecnologias',
  cartasDeAcao: 'Cartas na mão',
  cartasVazias: 'Você ainda não tem cartas. Compre uma em Ações, no grupo Cartas.',
  tecnologiasVazias: 'Nenhuma tecnologia pesquisada.',
  pontos: 'pontos',
  recursosRival: 'recursos',
  cartasRival: 'cartas',
  voce: 'Você',
  conectado: 'Conectado',
  conectando: 'Conectando à mesa…',
  reconectando: 'Reconectando à mesa. Suas jogadas estão guardadas.',
  desconectado: 'Sem conexão. Aguardando a rede para retomar.',
  aguardando: 'Aguardando a próxima decisão.',
  preparando: 'Preparando o arquipélago…',
  suaVez: 'Sua vez',
  turno: 'Turno',
  fundacao: 'Fundação',
  instrucaoFundacao: 'O começo da sua expedição',
  instrucaoFundacaoCasa: 'Funde sua primeira Casa',
  instrucaoFundacaoRota: 'Abra uma ligação a partir da Casa',
  instrucaoEscolha: 'Escolha agora',
  instrucaoAcoes: 'O arquipélago espera por você',
  descarte: 'Escolha o que devolver',
  confirmarDescarte: 'Confirmar descarte',
  oferta: 'Você recebe',
  pedido: 'Você entrega',
  suaOferta: 'Oferecer',
  seuPedido: 'Pedir',
  aceitar: 'Aceitar troca',
  recusar: 'Recusar troca',
  responder: 'Responder troca',
  aguardandoTroca: 'Aguardando as respostas à sua troca.',
  trocaSemRecursos: 'Sua mão não cobre o pedido. Você pode recusar a troca.',
  fim: 'Uma expedição para recordar',
  vitoria: 'A expedição chegou ao fim',
  jogarNovamente: 'Nova expedição',
  vencedor: 'Vencedor',
  planejar: 'Explorar e planejar',
  planejamento: 'Planejamento',
  avisoPlanejamento: 'Explore o mapa e veja os lugares. As ações chegam quando for sua vez.',
  selecionar: 'Selecionar',
  origem: 'Origem',
  destino: 'Destino',
  dar: 'Entregar',
  receber: 'Receber',
  recurso: 'Recurso',
  vitima: 'De quem pegar um recurso',
  parceiro: 'Parceiro',
  carta: 'Carta',
  tecnologia: 'Tecnologia',
  peca: 'Peça',
  contrato: 'Contrato',
  contratos: 'Contratos abertos',
  premio: 'Prêmio',
  prazo: 'Prazo',
  bando: 'O Bando',
  sentinelas: 'Sentinelas',
  nivel: 'Nível',
  ativa: 'Ativa',
  inativa: 'Inativa',
  defesa: 'Defesa',
  semEventos: 'A história da sua expedição começa aqui.',
  escolhaObrigatoria: 'Resolva esta decisão para continuar.',
  seguros: 'Seus recursos e cartas são visíveis apenas para você.',
  dado: 'Dados',
  jogador: 'Jogador',
  confirmacao: 'Confirmar ação',
  rolar: 'Rolar os dados',
  encerrar: 'Encerrar turno',
  detalhes: 'Ver detalhes',
  manterMapa: 'Continuar no mapa',
  diminuir: 'Diminuir',
  aumentar: 'Aumentar',
  instrucoesMapa: 'Arraste · pince para aproximar',
  aproxime: 'Lugares próximos. Aproximamos para você escolher.',
  aguardandoServidor: 'Aguardando confirmação da jogada…',
  responderAcima: 'Escolha Aceitar ou Recusar',
  ampliarFolha: 'Ampliar painel de ações',
  recolherFolha: 'Recolher painel de ações',
};
export const dadoBandoTexto = (face: string) => `Dado do Bando: ${face}`;
export const esperandoJogador = (nome: string): string => `Vez de ${nome}`;
export function instrucaoPendente(acao: AcaoLegal, parametros: Record<string, Json>): string {
  if (acao.tipo === 'descartar') {
    const selecionados = Object.values(
      (parametros.recursos ?? {}) as Record<string, number>,
    ).reduce((soma, n) => soma + n, 0);
    const quantidade = Number(acao.limites?.quantidade ?? 0);
    const total = Object.values((acao.limites?.maximos ?? {}) as Record<string, number>).reduce(
      (soma, n) => soma + n,
      0,
    );
    return selecionados > quantidade
      ? `Retire ${selecionados - quantidade} do descarte`
      : `Escolha ${quantidade - selecionados} de ${total - selecionados} para descartar`;
  }
  if (acao.tipo === 'moverCavalaria') return 'Toque num terreno para a cavalaria';
  if (acao.tipo === 'ativarTerreno') return 'Toque num terreno para a Safra Extra';
  if (acao.tipo === 'proporTroca') return 'Escolha o que oferecer e o que pedir';
  const parametro = Object.entries(acao.alvos ?? {}).find(
    ([chave, valores]) =>
      !valores.some((valor) => JSON.stringify(valor) === JSON.stringify(parametros[chave])),
  )?.[0];
  const instrucoes: Record<string, string> = {
    aresta: 'Toque numa aresta iluminada',
    vertice: 'Toque onde deseja construir',
    terreno: 'Toque num terreno iluminado',
    origem: 'Escolha a peça que deseja mover',
    destino: 'Toque no destino da peça',
    vitima: 'Escolha de quem pegar um recurso',
    recurso: 'Escolha o recurso que deseja receber',
    receber: 'Escolha o recurso que deseja receber',
    dar: 'Escolha o recurso que deseja entregar',
    parceiro: 'Escolha com quem concluir a troca',
    carta: 'Escolha a carta que deseja jogar',
    tecnologia: 'Escolha a tecnologia para pesquisar',
    contrato: 'Escolha o contrato para entregar',
    peca: 'Escolha Rota ou Barco',
  };
  return instrucoes[parametro ?? ''] ?? 'Complete sua escolha para continuar';
}
export const nomesTerrenos: Record<string, string> = {
  pedreira: 'Pedreira',
  barreiro: 'Barreiro',
  campina: 'Campina',
  floresta: 'Floresta',
  pasto: 'Pasto',
  garimpo: 'Garimpo',
  deserto: 'Deserto',
  mar: 'Mar',
};
export const nomesPecas: Record<string, string> = {
  casa: 'Casa',
  cabecote: 'Cabeçote',
  bastiao: 'Bastião',
  rota: 'Rota',
  barco: 'Barco',
  sentinela: 'Sentinela',
  cavalaria: 'cavalaria real',
};
export const nomesCartas: Record<string, string> = {
  safraExtra: 'Safra Extra',
  ventoForte: 'Vento Forte',
  pedagio: 'Pedágio',
  pepita: 'Pepita',
  mutirao: 'Mutirão',
  reliquia: 'Relíquia',
};
export const nomesTecnologias: Record<string, string> = {
  engenharia: 'Engenharia',
  abrigos: 'Abrigos',
  mercado: 'Mercado',
  batedores: 'Batedores',
};
export const rotuloParametro = (p: string): string =>
  (mesaTextos as Record<string, string>)[p] ?? mesaTextos.lugar;
export const rotuloLugar = (id: Json): string => `${mesaTextos.lugar} ${String(id)}`;
export const progressoDescarte = (n: number, total: number): string =>
  `${n} de ${total} recursos selecionados`;
export const tempoRestante = (segundos: number): string =>
  `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`;
export const vezDe = (nome: string, fase: string): string => `${nome} · ${fase}`;
export const ganhou = (nome: string): string => `${nome} venceu a partida`;
const produtos: Record<string, string> = {
  pedreira: 'Pedra',
  barreiro: 'Barro',
  campina: 'Feno',
  floresta: 'Madeira',
  pasto: 'Ovelha',
  garimpo: 'Ouro',
};
/** "Barreiro · produz Barro com 10"; quem não conhece os terrenos não liga Barreiro a Barro. */
export const territorioDescricao = (nome: string, numero: number | null, tipo?: string): string => {
  const produto = tipo ? produtos[tipo] : undefined;
  if (tipo === 'deserto') return `${nome} · não produz recursos`;
  if (numero === null) return nome;
  return produto ? `${nome} · produz ${produto} com ${numero}` : `${nome} · produz com ${numero}`;
};
export const confirmarAcao = (nome: string): string => `Confirmar ${nome}`;
export const tituloAcao = (acao: AcaoLegal, nome: string): string =>
  acao.alvos?.peca?.length === 1 ? (nomesPecas[String(acao.alvos.peca[0])] ?? nome) : nome;
export const contadorRecurso = (nome: string, n: number): string => `${nome}: ${n}`;
/** O que um porto faz, ao tocar nele no mapa. */
export const descricaoPorto = (recurso: string, taxa: number): string =>
  `Quem tem Casa ou Cabeçote neste porto troca ${taxa} ${recurso} por 1 recurso à escolha.`;
export const prazoContrato = (n: number): string => `${n} ${n === 1 ? 'rodada' : 'rodadas'}`;
export const premioContrato = (pontos: number, ouro: number): string =>
  [
    pontos > 0 ? `${pontos} ${pontos === 1 ? 'ponto' : 'pontos'}` : '',
    ouro > 0 ? `${ouro} Ouro` : '',
  ]
    .filter(Boolean)
    .join(' e ') || 'nenhum';

export function descreverLugar(
  geografia: import('@vivelas/motor').Visao['geografia'],
  parametro: string,
  valor: Json,
): string {
  if (parametro === 'terreno') {
    const terreno = geografia.terrenos.find((t) => t.id === valor);
    return terreno
      ? territorioDescricao(
          nomesTerrenos[terreno.tipo] ?? mesaTextos.terreno,
          terreno.numero,
          terreno.tipo,
        )
      : rotuloLugar(valor);
  }
  const id = String(valor),
    aresta = geografia.arestas[id];
  const vertices = aresta ? [aresta.a, aresta.b] : [id];
  const terrenos = [...new Set(vertices.flatMap((v) => geografia.vertices[v]?.terrenos ?? []))];
  return (
    terrenos
      .map((t) => geografia.terrenos.find((x) => x.id === t))
      .filter((t) => !!t)
      .map(
        (t) =>
          `${nomesTerrenos[t.tipo] ?? mesaTextos.terreno}${t.numero === null ? '' : ` ${t.numero}`}`,
      )
      .join(' · ') || mesaTextos.mar
  );
}
