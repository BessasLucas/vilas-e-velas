// Presentation only. Eligibility and effects remain owned by Regras/the server.
(() => {
  'use strict';
  const recursos = ['feno', 'pedra', 'ovelha', 'madeira', 'barro', 'ouro'];
  const cenas = {
    feno: 'Feixe recém-atado, com fibras douradas iluminadas pelo sol.',
    pedra: 'Blocos cinza-azulados na pedreira, marcados pelo cinzel.',
    ovelha: 'Ovelha de lã clara diante do rebanho no pasto costeiro.',
    madeira: 'Toras de pinho recém-cortadas, com casca e anéis visíveis.',
    barro: 'Mãos de um artesão moldando uma vasilha de argila úmida.',
    ouro: 'Pepitas num prato de garimpo, entre água e cascalho escuro.',
  };
  const acoes = {
    pulso: {
      arte: 'safra-extra', selo: 'Colheita',
      cena: 'Moradores carregam uma carroça com uma colheita farta junto à costa.',
      efeito: 'Um setor produz imediatamente. Todos os jogadores com construções ao redor dele recebem recursos, inclusive seus rivais: 1 por Casa e 2 por Cabeçote ou Bastião.',
      uso: 'Jogue a carta e escolha um setor no mapa. Deserto não produz. A cavalaria continua bloqueando quem não tem Abrigos.',
    },
    desvio: {
      arte: 'vento-forte', selo: 'Manobra',
      cena: 'O estandarte real se curva ao vento enquanto a cavalaria muda de posição.',
      efeito: 'Mova a cavalaria real para outro setor. Esse movimento não causa roubo.',
      uso: 'Jogue a carta e toque em outro setor de terra no mapa. Você também pode escolher o Deserto.',
    },
    contrabando: {
      arte: 'pedagio', selo: 'Tributo',
      cena: 'Um cobrador recebe mercadoria de uma caravana numa ponte estreita.',
      efeito: 'Receba 1 recurso aleatório de cada rival que tenha recursos e não possua Abrigos.',
      uso: 'Jogue a carta para receber os recursos imediatamente. É preciso haver pelo menos um rival que possa ser roubado.',
    },
    veio: {
      arte: 'pepita', selo: 'Descoberta',
      cena: 'Um garimpeiro ergue uma pepita recém-descoberta contra a luz.',
      efeito: 'Receba 4 Ouro imediatamente.',
      uso: 'Jogue a carta para receber o Ouro. Nas compras, cada 2 Ouro cobrem 1 recurso que faltar.',
    },
    fantasma: {
      arte: 'mutirao', selo: 'Construção',
      cena: 'Moradores erguem juntos um cais de madeira, onde termina uma estrada.',
      efeito: 'Construa 1 Rota ou 1 Barco gratuitamente neste turno.',
      uso: 'Jogue a carta, escolha Rota ou Barco no painel e toque num local disponível no mapa. As regras de conexão continuam valendo. Use antes de encerrar o turno.',
    },
    reliquia: {
      arte: 'reliquia', selo: 'Memória',
      cena: 'Um antigo relicário de metal é revelado à luz de vela.',
      efeito: 'Vale 1 ponto automaticamente. Fica oculta dos rivais até o fim da partida.',
      uso: 'Carta passiva. O ponto já conta para você; não é preciso ativar nem jogar esta carta.',
    },
  };
  const imagem = (id, alt = '', classe = 'deck-art') => `<img class="${classe}" src="assets/cartas/${id}.webp" alt="${alt}" width="640" height="960" decoding="async">`;
  const selo = '<svg viewBox="0 0 42 50" aria-hidden="true"><use href="#selo-real"/></svg>';
  function recurso(id, quantidade) {
    const r = RecursosVisuais.obter(id);
    return `<button type="button" class="deck-card deck-resource${quantidade ? '' : ' deck-empty'}" style="--recurso:${r.cor}" data-acao="consultar-recurso" data-valor="${r.id}" aria-label="${r.nome}: ${quantidade}. Consultar recurso" aria-haspopup="dialog">
      ${imagem(r.id)}<span class="deck-count">${RecursosVisuais.icone(r.id)}<b>${quantidade}</b></span>
      <span class="deck-name">${r.nome}</span></button>`;
  }
  function acao(tipo, indice, estado) {
    const a = acoes[tipo], nome = Regras.CARTAS[tipo].nome;
    return `<button type="button" class="deck-card deck-action deck-${estado.classe}" data-acao="consultar-carta" data-valor="${indice}" aria-label="${nome}. ${estado.rotulo}. Consultar carta" aria-haspopup="dialog">
      ${imagem(a.arte)}<span class="deck-seal" aria-hidden="true">${tipo === 'reliquia' ? '+1' : selo}</span>
      <span class="deck-caption"><span class="deck-name">${nome}</span><small>${estado.rotulo}</small></span></button>`;
  }
  window.BaralhoVisuais = Object.freeze({recursos, cenas, acoes, imagem, recurso, acao, selo});
})();
