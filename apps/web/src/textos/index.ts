import type { EstiloMapa } from '@vivelas/conteudo';
import type { EventoVisivel, TipoEvento } from '@vivelas/motor';

export const nomesBots = ['Bento', 'Marina', 'Tomé'] as const;
export const nomeLocalPadrao = 'Navegante';

export const descricoesEstilosMapa: Readonly<Record<EstiloMapa, string>> = {
  marAberto: 'Ilhas de tamanho parecido, espalhadas.',
  terraFirme: 'Uma ilha grande e ilhas pequenas ao redor.',
  ilhasIrmas: 'Mais ilhas, com distribuição equilibrada de terra.',
  cordilheira: 'Ilhas compridas e estreitas.',
  passagem: 'Duas costas nas bordas e ilhotas de ouro no meio.',
  sertao: 'Uma ilha grande cortada por uma faixa de Deserto.',
};

export function fraseConexao(estado: string): string {
  if (estado === 'reconectando') return 'A conexão caiu. Estamos reconectando à sua sala.';
  if (estado === 'conectando') return 'Conectando ao servidor da sala…';
  if (estado === 'desconectado') return 'Aguardando a conexão para retomar sua sala.';
  return 'Conectado à sala.';
}

export const recursos: Readonly<Record<string, string>> = {
  pedra: 'Pedra',
  barro: 'Barro',
  feno: 'Feno',
  madeira: 'Madeira',
  ovelha: 'Ovelha',
  ouro: 'Ouro',
};
export const nomes: Readonly<Record<string, string>> = {
  ...recursos,
  casa: 'Casa',
  cabecote: 'Cabeçote',
  bastiao: 'Bastião',
  rota: 'Rota',
  barco: 'Barco',
  cavalaria: 'Cavalaria real',
  entreposto: 'Entreposto',
  sentinela: 'Sentinela',
  pedreira: 'Pedreira',
  barreiro: 'Barreiro',
  campina: 'Campina',
  floresta: 'Floresta',
  pasto: 'Pasto',
  garimpo: 'Garimpo',
  deserto: 'Deserto',
  mar: 'Mar',
  engenharia: 'Engenharia',
  abrigos: 'Abrigos',
  mercado: 'Mercado',
  batedores: 'Batedores',
  safraExtra: 'Safra Extra',
  ventoForte: 'Vento Forte',
  pedagio: 'Pedágio',
  pepita: 'Pepita',
  mutirao: 'Mutirão',
  reliquia: 'Relíquia',
  bando: 'Bando',
  contratos: 'Contratos',
  sorteado: 'Surpresa',
  marAberto: 'Mar Aberto',
  terraFirme: 'Terra Firme',
  ilhasIrmas: 'Ilhas Irmãs',
  cordilheira: 'Cordilheira',
  passagem: 'Passagem',
  sertao: 'Sertão',
  facil: 'Fácil',
  normal: 'Normal',
  dificil: 'Difícil',
  pequeno: 'Ilhas próximas',
  medio: 'Travessia',
  grande: 'Grande arquipélago',
  ancora: 'Âncora',
  farol: 'Farol',
  sol: 'Sol',
  concha: 'Concha',
  leme: 'Leme',
  vela: 'Vela',
  comercio: 'Comércio',
  ciencia: 'Ciência',
  defesa: 'Defesa',
};
export const nomeRecurso = (codigo: string): string => recursos[codigo] ?? codigo;
export const nomeElemento = (codigo: string): string => nomes[codigo] ?? codigo;

export const acoes: Readonly<Record<string, string>> = {
  colocarCasaInicial: 'Fundar Casa',
  colocarLigacaoInicial: 'Traçar ligação',
  construirCasa: 'Casa',
  construirLigacao: 'Rota ou Barco',
  construirCabecote: 'Cabeçote',
  erguerCabecote: 'Cabeçote',
  melhorarCasa: 'Cabeçote',
  evoluir: 'Cabeçote',
  rolar: 'Rolar dados',
  encerrarTurno: 'Encerrar turno',
  descartar: 'Confirmar descarte',
  moverCavalaria: 'Mover a cavalaria real',
  roubar: 'Escolher vítima',
  escolherRecurso: 'Escolher recurso',
  ativarTerreno: 'Escolher terreno da Safra Extra',
  moverBarco: 'Mover Barco',
  trocarBanco: 'Trocar no banco',
  proporTroca: 'Propor troca',
  responderTroca: 'Responder troca',
  fecharTroca: 'Concluir troca',
  cancelarTroca: 'Cancelar troca',
  comprarCarta: 'Comprar carta',
  jogarCarta: 'Jogar carta',
  pesquisar: 'Pesquisar tecnologia',
  pesquisarTecnologia: 'Pesquisar tecnologia',
  recrutarSentinela: 'Recrutar Sentinela',
  recrutar: 'Recrutar Sentinela',
  ativar: 'Ativar Sentinela',
  promover: 'Promover Sentinela',
  fortificar: 'Bastião',
  ativarSentinela: 'Ativar Sentinela',
  promoverSentinela: 'Promover Sentinela',
  moverSentinela: 'Mover Sentinela',
  expulsarCavalaria: 'Expulsar a cavalaria real',
  erguerBastiao: 'Bastião',
  construirBastiao: 'Bastião',
  entregarContrato: 'Entregar contrato',
  padrao: 'Resolver decisão automaticamente',
};
export const nomeAcao = (codigo: string): string => acoes[codigo] ?? nomeElemento(codigo);

const fases: Readonly<Record<string, string>> = {
  preparacao: 'fundando suas Casas',
  casa: 'escolhendo onde fundar uma Casa',
  ligacao: 'abrindo a ligação da Casa',
  responderTroca: 'respondendo à proposta de troca',
  moverCavalaria: 'movendo a cavalaria real',
  escolherRecurso: 'escolhendo um recurso',
  ativarTerreno: 'escolhendo o terreno da Safra Extra',
  rolar: 'preparando os dados',
  descartar: 'escolhendo o descarte',
  cavalaria: 'movendo a cavalaria real',
  roubar: 'escolhendo de quem roubar',
  escolher: 'escolhendo um recurso',
  acoes: 'construindo e negociando',
  safra: 'escolhendo o terreno da Safra Extra',
  troca: 'negociando uma troca',
  fim: 'partida encerrada',
};
export const nomeFase = (codigo: string): string => fases[codigo] ?? 'decidindo a próxima jogada';

export function descreverRecursos(valor: unknown): string {
  if (!valor || typeof valor !== 'object') return '';
  return Object.entries(valor)
    .filter(([, n]) => typeof n === 'number' && n > 0)
    .map(([recurso, n]) => `${n} ${nomeRecurso(recurso)}`)
    .join(', ');
}

type Dados = Record<string, unknown>;
type Nome = (id: unknown) => string;
type Narrador = (dados: Dados, nome: Nome) => string;

/** "Sorteio da ordem: Ana 9, Bento 6, Clara 9. Empate; de novo: Ana 4, Clara 11. Clara começa." */
function narrarSorteio(d: Dados, n: Nome): string {
  const rodadas = Array.isArray(d.rodadas) ? (d.rodadas as Dados[][]) : [];
  const partes = rodadas.map(
    (rodada, i) =>
      `${i === 0 ? 'Sorteio da ordem' : 'Empate; de novo'}: ${rodada
        .map((r) => {
          const dados = Array.isArray(r.dados) ? (r.dados as number[]) : [];
          return `${n(r.jogador)} ${dados.reduce((a, b) => a + b, 0)}`;
        })
        .join(', ')}.`,
  );
  return `${partes.join(' ')} ${n(d.primeiro)} começa, e a vez segue a ordem da mesa.`.trim();
}
/** "Ana", "Ana e Bento", "Ana, Bento e Clara". */
function juntar(nomes: string[]): string {
  return nomes.length < 2 ? (nomes[0] ?? '') : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
}
const ids = (valor: unknown): number[] =>
  Array.isArray(valor) ? valor.filter((v): v is number => typeof v === 'number') : [];

/** Quem recebeu o quê numa colheita ou Safra Extra; `ganhos` segue a ordem dos assentos. */
function quemRecebeu(ganhos: unknown, nome: Nome): string {
  if (!Array.isArray(ganhos)) return '';
  return ganhos
    .map((ganho, assento) => [nome(assento), descreverRecursos(ganho)] as const)
    .filter(([, texto]) => texto)
    .map(([quem, texto]) => `${quem} +${texto}`)
    .join('; ');
}

function narrarAtaque(d: Dados, n: Nome): string {
  const r = (d.resultado ?? {}) as Dados;
  const placar = `força ${r.forca} contra defesa ${r.defesa}`;
  if (r.venceu) {
    const premio =
      typeof r.defensor === 'number'
        ? ` ${n(r.defensor)} foi quem mais defendeu e ganhou 1 ponto.`
        : ids(r.premiados).length
          ? ` Empate na defesa: ${juntar(ids(r.premiados).map(n))} receberam uma carta.`
          : '';
    return `O Bando atacou e foi repelido (${placar}).${premio} Todas as Sentinelas ficaram inativas.`;
  }
  const perdas = Array.isArray(r.perdas) ? (r.perdas as Dados[]).map((p) => n(p.jogador)) : [];
  return perdas.length
    ? `O Bando venceu (${placar}). ${juntar(perdas)} ${perdas.length > 1 ? 'perderam' : 'perdeu'} um Cabeçote, que voltou a ser Casa. Todas as Sentinelas ficaram inativas.`
    : `O Bando venceu (${placar}), mas só encontrou Bastiões: nada caiu.`;
}

const premiosSinal: Readonly<Record<string, (premio: unknown) => string>> = {
  comercio: (p) => `+${p} Ouro (Mercado)`,
  ciencia: (p) => `${p === 1 ? 'uma carta de ação' : `${p} cartas de ação`} (Batedores)`,
  defesa: (p) =>
    `${p === 1 ? 'uma Sentinela ativada' : `${p} Sentinelas ativadas`} de graça (Abrigos)`,
};
export const frasesEventos: Record<TipoEvento, Narrador> = {
  preparacaoIniciada: (d) => `A fundação começou. Cada jogador prepara suas ${d.casas} Casas.`,
  ordemSorteada: narrarSorteio,
  casaFundada: (d, n) => `${n(d.jogador)} fundou uma Casa.`,
  ligacaoConstruida: (d, n) =>
    `${n(d.jogador)} construiu ${d.peca === 'barco' ? 'um Barco' : 'uma Rota'}.`,
  partidaIniciada: (d, n) => `O arquipélago está pronto. ${n(d.jogador)} começa.`,
  dadosRolados: (d, n) =>
    `${n(d.jogador)} rolou ${Array.isArray(d.dados) ? d.dados.join(' + ') : d.soma}: ${d.soma}.`,
  recursosProduzidos: (d, n) => {
    const ganhos = quemRecebeu(d.ganhos, n);
    return ganhos ? `Colheita: ${ganhos}.` : 'Ninguém colheu nada com esse número.';
  },
  descartesExigidos: (d) =>
    Object.keys((d.descartes ?? {}) as object).length
      ? 'Saiu 7: quem tem mais de 7 recursos descarta a metade antes de a cavalaria se mover.'
      : 'Saiu 7: ninguém precisa descartar. Quem rolou move a cavalaria real.',
  escolhaConcedida: (d, n) => `${n(d.jogador)} pode escolher ${d.quantidade} recursos.`,
  turnoEncerrado: (d, n) => `${n(d.jogador)} encerrou o turno. Agora é a vez de ${n(d.proximo)}.`,
  recursosDescartados: (d, n) => `${n(d.jogador)} descartou ${d.quantidade} recursos.`,
  cavalariaMovida: (d, n) => `${n(d.jogador)} moveu a cavalaria real.`,
  recursoRoubado: (d, n) =>
    `${n(d.para)} tomou ${typeof d.recurso === 'string' ? nomeRecurso(d.recurso) : 'um recurso'} de ${n(d.de)}.`,
  recursoEscolhido: (d, n) => `${n(d.jogador)} escolheu ${nomeRecurso(String(d.recurso))}.`,
  barcoMovido: (d, n) => `${n(d.jogador)} moveu um Barco.`,
  cabecoteErguido: (d, n) => `${n(d.jogador)} ergueu um Cabeçote.`,
  trocaBancoRealizada: (d, n) =>
    `${n(d.jogador)} trocou ${d.taxa} ${nomeRecurso(String(d.dar))} por ${nomeRecurso(String(d.receber))}.`,
  trocaProposta: (d, n) =>
    `${n(d.jogador)} oferece ${descreverRecursos(d.oferta)} e pede ${descreverRecursos(d.pedido)}.`,
  trocaRespondida: (d, n) => `${n(d.jogador)} ${d.aceita ? 'aceitou' : 'recusou'} a troca.`,
  trocaConcluida: (d, n) => `${n(d.jogador)} concluiu uma troca com ${n(d.parceiro)}.`,
  // O mesmo evento sai quando o autor desiste, quando todos recusam e quando o prazo acaba.
  trocaCancelada: (d, n) => `A proposta de troca de ${n(d.jogador)} foi encerrada sem troca.`,
  cartaComprada: (d, n) =>
    `${n(d.jogador)} comprou ${typeof d.carta === 'string' ? nomeElemento(d.carta) : 'uma carta'}.`,
  cartaJogada: (d, n) => `${n(d.jogador)} jogou ${nomeElemento(String(d.carta))}.`,
  pedagioCobrado: (d, n) =>
    `${n(d.para)} recebeu ${typeof d.recurso === 'string' ? nomeRecurso(d.recurso) : 'um recurso'} de ${n(d.de)} pelo Pedágio.`,
  pedagioConcluido: (d, n) => `${n(d.jogador)} concluiu a cobrança de Pedágio.`,
  ouroRecebido: (d, n) => `${n(d.jogador)} recebeu ${d.quantidade} Ouro com a carta Pepita.`,
  ligacoesConcedidas: (d, n) => `${n(d.jogador)} ganhou ${d.quantidade} ligações pelo Mutirão.`,
  safraRealizada: (d, n) => {
    const ganhos = quemRecebeu(d.ganhos, n);
    return `${n(d.jogador)} usou a Safra Extra${ganhos ? `: ${ganhos}` : ', mas ninguém colheu nada'}.`;
  },
  tecnologiaPesquisada: (d, n) =>
    `${n(d.jogador)} pesquisou ${nomeElemento(String(d.tecnologia))} e marcou ponto.`,
  tituloRedeAlterado: (d, n) =>
    d.jogador === null
      ? 'O título de maior rede está sem dono.'
      : `${n(d.jogador)} conquistou o título de maior rede.`,
  partidaVencida: (d, n) => `${n(d.jogador)} venceu com ${d.pontos} pontos!`,
  cartaConcedida: (d, n) =>
    `${n(d.jogador)} recebeu ${typeof d.carta === 'string' ? nomeElemento(d.carta) : 'uma carta'} pela defesa.`,
  dadoEventoRolado: (d) => `O dado de evento revelou ${nomeElemento(String(d.face))}.`,
  bandoAvancou: (d) => `O Bando avançou: ${d.passo} de ${d.limite}.`,
  bandoRecuou: () => 'O Bando chegou, mas não havia Cabeçotes para atacar, e recuou.',
  bandoAtacou: narrarAtaque,
  sinalResolvido: (d, n) =>
    `Sinal de ${nomeElemento(String(d.face))}: ${juntar(ids(d.premiados).map(n))} ${ids(d.premiados).length > 1 ? 'receberam' : 'recebeu'} ${premiosSinal[String(d.face)]?.(d.premio) ?? 'o prêmio'}.`,
  sentinelaRecrutada: (d, n) => `${n(d.jogador)} recrutou uma Sentinela.`,
  sentinelaAtivada: (d, n) => `${n(d.jogador)} ativou uma Sentinela.`,
  sentinelaPromovida: (d, n) => `${n(d.jogador)} promoveu uma Sentinela ao nível ${d.nivel}.`,
  sentinelaMovida: (d, n) => `${n(d.jogador)} moveu uma Sentinela.`,
  cavalariaExpulsa: (d, n) => `${n(d.jogador)} expulsou a cavalaria real.`,
  bastiaoErguido: (d, n) => `${n(d.jogador)} ergueu um Bastião.`,
  contratoEntregue: (d, n) => {
    const premio = ((d.contrato as Dados | undefined)?.premio ?? {}) as Dados;
    const partes = [
      typeof premio.pontos === 'number' && premio.pontos > 0
        ? `${premio.pontos} ponto${premio.pontos > 1 ? 's' : ''}`
        : '',
      typeof premio.ouro === 'number' && premio.ouro > 0 ? `${premio.ouro} Ouro` : '',
    ].filter(Boolean);
    return `${n(d.jogador)} entregou um contrato no Entreposto${partes.length ? ` e ganhou ${partes.join(' e ')}` : ''}.`;
  },
  prazosContratosReduzidos: () => 'Uma rodada terminou. Os prazos dos contratos diminuíram.',
  contratosVencidos: () => 'Os contratos vencidos deram lugar a novas encomendas.',
};

export function narrarEvento(
  evento: EventoVisivel,
  nomesJogadores: Readonly<Record<number, string>> = {},
): string {
  const nome: Nome = (id) =>
    typeof id === 'number' ? (nomesJogadores[id] ?? `Jogador ${id + 1}`) : 'A mesa';
  return frasesEventos[evento.tipo](evento.dados, nome);
}

export const frasesErros: Readonly<Record<string, string>> = {
  acaoIndisponivel: 'Essa ação não está disponível agora. Escolha uma das ações da mesa.',
  comandoMalformado: 'A jogada chegou incompleta. Escolha a ação novamente.',
  recursosInsuficientes: 'Você ainda não tem recursos suficientes para essa ação.',
  semPendencia: 'Você não tem uma decisão pendente neste momento.',
  semAcaoPadrao: 'Escolha uma das opções disponíveis para continuar.',
  comandoDesconhecido: 'Essa ação não é reconhecida nesta edição do jogo.',
  configuracaoInvalida: 'A configuração da sala não é válida. Revise mapa, jogadores e módulos.',
  botDificilIndisponivel:
    'Difícil está disponível só em “Jogar neste aparelho” por enquanto. Escolha Fácil ou Normal.',
  sementesInvalidas: 'Não foi possível preparar este mapa. Inicie uma nova partida.',
  quantidadeJogadoresInvalida: 'A sala precisa de dois a quatro jogadores para começar.',
  jogadoresInvalidos: 'A lista de jogadores não é válida. Reabra a sala.',
  jogadorInvalido: 'Seu lugar na mesa não foi reconhecido. Tente entrar novamente.',
  moduloDesconhecido: 'Um dos módulos não está disponível nesta edição.',
  dependenciaDeModuloAusente: 'Um módulo necessário para esta partida não está disponível.',
  definicoesInvalidas: 'Os dados desta edição não puderam ser carregados.',
  estadoInvalido: 'A partida recebida não pôde ser aberta. Tente reconectar.',
  versaoEsquemaInvalida: 'Esta partida usa um formato de dados incompatível.',
  migracaoAusenteOuAmbigua: 'Esta partida precisa de uma atualização antes de ser aberta.',
  migracaoNaoAvancou: 'Não foi possível atualizar os dados da partida.',
  estiloDesconhecido: 'Esse estilo de mapa não está disponível. Revise a configuração.',
  contagensDeCartasIncompativeis: 'Não foi possível preparar a decisão do bot. Tente novamente.',
  opcoesSimulacaoInvalidas: 'A configuração do bot não é válida. Reabra a partida.',
  visaoSemObservador: 'Não foi possível identificar o lugar do bot na mesa.',
  mapaSemSementesViaveis: 'Não foi possível gerar este mapa. Tente uma nova partida.',
  regrasDesconhecidas: 'Esta edição das regras não está disponível.',
  mensagemMalformada: 'A mensagem recebida não pôde ser lida. Tente reconectar.',
  mensagemInvalida: 'Não foi possível ler a solicitação. Tente novamente.',
  mensagemGrande: 'A solicitação é grande demais. Reduza a seleção e tente novamente.',
  nomeInvalido: 'Use um nome de até 14 caracteres, com letras ou números.',
  versaoIncompativel: 'A mesa foi atualizada. Recarregue a página para continuar.',
  origemInvalida: 'Abra a mesa pelo endereço original do jogo.',
  naoAutenticado: 'É preciso entrar para jogar online. Recarregue a página e faça login.',
  limiteIdentidades: 'Muitos novos jogadores entraram por esta rede. Tente novamente mais tarde.',
  limitePedidos: 'Recebemos muitos pedidos desta rede. Aguarde um pouco e tente novamente.',
  limiteSalas: 'Você já tem muitas salas abertas. Retome uma delas.',
  inicializacaoPendente: 'Sua sala foi reservada. Estamos retomando a preparação.',
  websocketNecessario: 'A conexão da mesa precisa ser reaberta. Tente novamente.',
  partidaNaoEncontrada: 'Não encontramos essa sala. Confira o código do convite.',
  rotaNaoEncontrada: 'Este endereço não foi encontrado.',
  erroInterno: 'Não foi possível concluir agora. Tente novamente em instantes.',
  limiteMensagens: 'As jogadas chegaram muito rápido. Aguarde um instante.',
  limiteConexoes: 'Seu jogador já está conectado em três abas. Feche uma delas para continuar.',
  cursorInvalido: 'O histórico precisa ser sincronizado. Reconectando à mesa.',
  olaObrigatorio: 'A conexão ainda está sendo preparada. Aguarde um instante.',
  partidaNaoIniciada: 'A partida ainda não começou. Aguarde o anfitrião.',
  semAssento: 'Entre em um lugar livre para participar desta mesa.',
  salaFechada: 'Essa sala já começou ou foi encerrada.',
  somenteAnfitriao: 'Somente o anfitrião pode fazer essa alteração.',
  salaLotada: 'A sala está cheia. Peça ao anfitrião um lugar livre.',
  assentoInvalido: 'Esse lugar não está disponível nesta sala.',
  assentoOcupado: 'Esse lugar já está ocupado. Escolha outro.',
  corInvalida: 'Escolha uma das cores disponíveis na sala.',
  corOcupada: 'Essa cor já pertence a outro jogador.',
  useSair: 'Use Sair da sala para liberar o seu lugar.',
  jogadorIncorreto: 'Esta jogada não pertence ao seu lugar na mesa.',
  jogadorDesistiu: 'Você deixou esta partida e pode acompanhá-la como espectador.',
  semConexao: 'Não foi possível alcançar o servidor. Confira sua conexão e tente novamente.',
  codigoInvalido: 'Informe o código de sete caracteres ou cole o link do convite.',
};
export const fraseErro = (codigo: string): string =>
  frasesErros[codigo.split(':')[0] ?? codigo] ?? frasesErros.erroInterno!;

export const textos = {
  marca: 'Vilas & Velas',
  arquipelago: 'Arquipélagos de São Telmo',
  chamada: 'Uma ilha. Muitas histórias.',
  descricao: 'Funde sua vila, trace novas rotas e encontre seu lugar no arquipélago.',
  local: 'Jogar neste aparelho',
  online: 'Jogar com amigos',
  localDescricao: 'Uma nova travessia contra a tripulação de bots.',
  onlineDescricao: 'Crie uma sala ou entre com um convite.',
  avisoNavegador:
    'Seu lugar fica guardado neste navegador. Trocar de aparelho ou limpar os dados do navegador perde o lugar.',
  nome: 'Seu nome na mesa',
  configurar: 'Preparar a travessia',
  iniciarLocal: 'Começar a partida',
  criar: 'Criar sala',
  entrar: 'Entrar na sala',
  convite: 'Código ou link do convite',
  conviteExemplo: 'ABCD234',
  voltar: 'Voltar',
  fechar: 'Fechar',
  mapa: 'Mapa',
  jogadores: 'Lugares na mesa',
  modulos: 'Expansões',
  bando: 'Bando',
  bandoDescricao: 'Sentinelas e a defesa do arquipélago.',
  contratos: 'Contratos',
  contratosDescricao: 'Encomendas e recompensas nos Entrepostos.',
  relogio: 'Tempo por decisão',
  rapido: 'Rápido · 45 s',
  tranquilo: 'Tranquilo · 90 s',
  amplo: 'Sem pressa · 3 min',
  preencherBots: 'Completar lugares livres com bots',
  historico: 'Minhas partidas',
  abertas: 'Travessias em andamento',
  encerradas: 'Últimas travessias',
  semHistorico: 'Suas partidas concluídas aparecerão aqui.',
  semAbertas: 'Nenhuma partida em andamento.',
  carregar: 'Carregando suas travessias…',
  retomando: 'Retomando sua mesa…',
  preparandoLocal: 'Preparando a partida neste aparelho…',
  tentarNovamente: 'Tentar novamente',
  falhaInterface: 'Não foi possível mostrar a mesa. Volte ao saguão e tente entrar novamente.',
  aguardando: 'Preparando a sala…',
  salaEspera: 'Todos a bordo?',
  salaDescricao: 'Convide sua tripulação. A partida começa quando o anfitrião iniciar.',
  codigo: 'Código do convite',
  copiar: 'Copiar convite',
  copiado: 'Convite copiado',
  copiarManual: 'Selecione o link abaixo para copiar o convite.',
  presentes: 'Tripulação',
  vaga: 'Lugar livre',
  bot: 'Tripulante bot',
  conectado: 'Presente',
  desconectado: 'Aguardando conexão',
  voce: 'Você',
  anfitriao: 'Anfitrião',
  iniciar: 'Iniciar partida',
  sair: 'Sair da sala',
  expulsar: 'Liberar lugar',
  aguardarAnfitriao: 'Aguardando o anfitrião iniciar a partida.',
  aguardarTripulacao: 'Aguardando pelo menos mais um jogador. Você também pode adicionar bots.',
  entrarLugar: 'Ocupar este lugar',
  escolherCor: 'Escolha sua cor',
  configuracao: 'Configuração da travessia',
  alterar: 'Alterar configuração',
  salvar: 'Salvar configuração',
  sala: 'Na sala de espera',
  em_jogo: 'Em jogo',
  encerrada: 'Concluída',
  abandonada: 'Encerrada por ausência',
  retomar: 'Retomar',
  verPartida: 'Ver partida',
  identidadeDev: 'Nome usado na identidade de desenvolvimento',
  tempo: (segundos: number) => `${segundos} s por decisão`,
  lugares: (n: number) => `${n} lugares`,
  botQuantidade: (n: number) => `${n} ${n === 1 ? 'bot' : 'bots'} contra você`,
  assento: (n: number) => `Lugar ${n + 1}`,
  brasao: (nome: string) => `Brasão ${nomeElemento(nome)}`,
  cor: (indice: number) =>
    ['Vermelho', 'Azul', 'Amarelo', 'Violeta', 'Verde', 'Laranja'][indice] ?? 'Cor do jogador',
  saudar: (nome: string) => `Boas-vindas, ${nome}.`,
} as const;
