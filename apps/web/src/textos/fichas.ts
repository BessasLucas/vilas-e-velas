import type { DefinicoesClassico } from '@vivelas/conteudo';

/** Como cada escolha aparece no painel: símbolo, o que rende e a regra em poucas linhas. */
export interface FichaAcao {
  simbolo: string;
  /** O que a escolha rende, em pontos ou no que disputa. */
  recompensa?: string;
  /** A caixa de leitura que abre ao passar o mouse ou focar a escolha. */
  dica?: string;
}

const pts = (n: number) => `+${n} pt${n === 1 ? '' : 's'}`;
const pontos = (n: number) => `${n} ponto${n === 1 ? '' : 's'}`;

export const simbolosGrupos = {
  construir: '🔨',
  defesa: '🛡️',
  comercio: '⚖️',
  cartas: '🎴',
  pesquisa: '📜',
  decisao: '⚡',
} as const;

export const fichasTextos = {
  disponiveis: (n: number, total: number) =>
    n === total ? `${n} disponíve${n === 1 ? 'l' : 'is'}` : `${n} de ${total} disponíveis`,
  nenhumaDisponivel: 'Nada disponível agora',
};

/**
 * `chave` é a peça (rota, barco, casa, cabecote, bastiao), o painel (banco, contratos) ou o
 * tipo da ação. Sem as definições da partida, as fichas ficam sem números.
 */
export function fichaAcao(
  chave: string,
  definicoes: DefinicoesClassico | null,
  comBando = false,
): FichaAcao {
  const b = definicoes?.base;
  const p = b?.pontos;
  const bando = definicoes?.bando;
  switch (chave) {
    case 'rota':
      return {
        simbolo: '🛤️',
        recompensa: 'Rede',
        dica: b
          ? `Liga dois cruzamentos por terra e aumenta a sua rede. A maior rede contínua, com ${b.redeMinima} ligações ou mais, vale +${pontos(b.pontos.rede)} (Maior Rede) e pode ser tomada por quem fizer uma maior.`
          : 'Liga dois cruzamentos por terra e aumenta a sua rede.',
      };
    case 'barco':
      return {
        simbolo: '⛵',
        recompensa: 'Ilhas',
        dica: p
          ? `Liga cruzamentos pelo mar e leva a outras ilhas. Conta para a sua rede, e cada ilha nova onde você construir vale +${pontos(p.pioneiro)}.`
          : 'Liga cruzamentos pelo mar e leva a outras ilhas.',
      };
    case 'casa':
      return {
        simbolo: '🏠',
        ...(p ? { recompensa: pts(p.casa) } : {}),
        dica: b
          ? `Ocupa um cruzamento livre ligado à sua rede. Produz ${b.producao.casa} de cada terreno vizinho quando o número dele sai. Vale ${pontos(b.pontos.casa)}; numa ilha nova, mais +${pontos(b.pontos.pioneiro)}.`
          : 'Ocupa um cruzamento livre ligado à sua rede e produz quando o número do terreno sai.',
      };
    case 'cabecote':
      return {
        simbolo: '🏛️',
        ...(p ? { recompensa: pts(p.cabecote - p.casa) } : {}),
        dica: b
          ? `Evolui uma Casa sua: passa a produzir ${b.producao.cabecote} por terreno e vale ${pontos(b.pontos.cabecote)} no lugar de ${b.pontos.casa}.${comBando ? ' Com o Bando ativo, quem menos defender perde um Cabeçote no ataque.' : ''}`
          : 'Evolui uma Casa sua: produz mais e vale mais pontos.',
      };
    case 'bastiao':
      return {
        simbolo: '🏰',
        ...(p && bando ? { recompensa: pts(bando.pontosBastiao - p.cabecote) } : {}),
        dica:
          b && bando
            ? `Fortifica um Cabeçote: passa a produzir ${b.producao.bastiao} por terreno e vale ${pontos(bando.pontosBastiao)}.`
            : 'Fortifica um Cabeçote: produz mais e vale mais pontos.',
      };
    case 'comprarCarta':
      return {
        simbolo: '🎴',
        recompensa: 'Relíquia?',
        dica: p
          ? `Compra um Develop do baralho: um poder para usar depois, Ouro na hora ou uma Relíquia, que vale +${pontos(p.reliquia)} em segredo até o fim. Os de usar ficam prontos no seu próximo turno.`
          : 'Compra um Develop do baralho: um poder, Ouro ou uma Relíquia secreta.',
      };
    case 'jogarCarta':
      return {
        simbolo: '🃏',
        dica: 'Usa um Develop da sua mão. Um por turno; o poder de cada carta está em Develops.',
      };
    case 'pesquisar':
    case 'pesquisarTecnologia':
      return {
        simbolo: '📜',
        ...(p ? { recompensa: pts(p.tecnologia) } : {}),
        dica: p
          ? `Escolhe uma tecnologia de efeito permanente. Cada pesquisa vale +${pontos(p.tecnologia)}.`
          : 'Escolhe uma tecnologia de efeito permanente.',
      };
    case 'banco':
    case 'trocarBanco':
      return {
        simbolo: '⚖️',
        dica: 'Troque recursos com o banco. Construir num porto deixa a troca daquele recurso mais barata.',
      };
    case 'proporTroca':
      return {
        simbolo: '🤝',
        dica: 'Ofereça recursos aos outros jogadores e feche com quem aceitar.',
      };
    case 'contratos':
    case 'entregarContrato':
      return {
        simbolo: '📦',
        recompensa: 'Prêmio',
        dica: 'Entregue a encomenda no porto indicado. Quem entregar primeiro leva o prêmio, em pontos ou Ouro.',
      };
    case 'recrutar':
      return {
        simbolo: '🛡️',
        recompensa: 'Defensor',
        dica: bando
          ? `Põe uma Sentinela num cruzamento livre da sua rede. No ataque do Bando, quem mais defender com Sentinelas ativas ganha +${pontos(bando.pontosDefensor)}.`
          : 'Põe uma Sentinela num cruzamento livre da sua rede para defender contra o Bando.',
      };
    case 'ativar':
      return {
        simbolo: '🔔',
        recompensa: 'Defensor',
        dica: 'Deixa a Sentinela de prontidão: só Sentinelas ativas contam na defesa contra o Bando.',
      };
    case 'promover':
      return {
        simbolo: '⬆️',
        recompensa: 'Defensor',
        dica: 'Sobe o nível da Sentinela e aumenta a força dela contra o Bando. Uma promoção por Sentinela a cada turno.',
      };
    case 'moverSentinela':
      return {
        simbolo: '🚶',
        dica: 'Leva a Sentinela pela sua rede até outro cruzamento. Ela chega desativada.',
      };
    case 'expulsarCavalaria':
      return {
        simbolo: '🐎',
        dica: 'A Sentinela expulsa a cavalaria real do terreno vizinho, e você escolhe para onde ela vai.',
      };
    case 'moverBarco':
      return { simbolo: '⛵', dica: 'Leva um Barco seu para outro trecho de mar.' };
    default:
      return { simbolo: '✦' };
  }
}
