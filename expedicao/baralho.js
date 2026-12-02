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
      efeito: 'Escolha um setor: ele produz agora para todos com construções ao redor.',
      uso: 'Após jogar, escolha no mapa. Casa recebe 1; Cabeçote ou Bastião, 2. Deserto não produz. A cavalaria bloqueia quem não tem Abrigos.',
    },
    desvio: {
      arte: 'vento-forte', selo: 'Manobra',
      cena: 'O estandarte real se curva ao vento enquanto a cavalaria muda de posição.',
      efeito: 'Mova a cavalaria para outro setor de terra, sem roubar.',
      uso: 'Após jogar, escolha outro setor no mapa. Deserto também vale.',
    },
    contrabando: {
      arte: 'pedagio', selo: 'Tributo',
      cena: 'Um cobrador recebe mercadoria de uma caravana numa ponte estreita.',
      efeito: 'Recolha 1 recurso aleatório de cada rival com recursos e sem Abrigos.',
      uso: 'Efeito imediato. É preciso haver um rival que possa ser roubado; Ouro também pode ser recolhido.',
    },
    veio: {
      arte: 'pepita', selo: 'Descoberta',
      cena: 'Um garimpeiro ergue uma pepita recém-descoberta contra a luz.',
      efeito: 'Receba 4 Ouro.',
      uso: 'Efeito imediato. Nas compras, cada 2 Ouro cobrem 1 recurso que faltar.',
    },
    fantasma: {
      arte: 'mutirao', selo: 'Construção',
      cena: 'Moradores erguem juntos um cais de madeira, onde termina uma estrada.',
      efeito: 'Construa 1 Rota ou 1 Barco grátis neste turno.',
      uso: 'Após jogar, escolha Rota ou Barco no painel e um local no mapa. As regras de conexão continuam valendo. Use antes de encerrar o turno.',
    },
    reliquia: {
      arte: 'reliquia', selo: 'Memória',
      cena: 'Um antigo relicário de metal é revelado à luz de vela.',
      efeito: '+1 ponto automático, oculto dos rivais até o fim.',
      uso: 'Carta passiva. O ponto já conta para você e não consome sua carta de ação do turno.',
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
    return `<button type="button" class="deck-card deck-action deck-${estado.classe}" data-acao="consultar-carta" data-valor="${indice}" aria-label="${nome}. ${estado.rotulo}. Consultar carta" aria-haspopup="dialog" aria-describedby="carta-resumo-${indice}">
      <span class="deck-action-title">${nome}</span>${imagem(a.arte)}
      <span id="carta-resumo-${indice}" class="deck-effect">${a.efeito}</span>
      <small class="deck-card-state">${estado.rotulo}</small></button>`;
  }
  window.BaralhoVisuais = Object.freeze({recursos, cenas, acoes, imagem, recurso, acao, selo});
})();
