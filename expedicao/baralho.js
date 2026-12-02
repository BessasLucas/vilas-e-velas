// Presentation only. Eligibility and effects remain owned by Regras/the server.
(() => {
  'use strict';
  const recursos = ['feno', 'pedra', 'ovelha', 'madeira', 'barro', 'ouro'];
  const cenas = {
    feno: 'Feixe recém-atado, com fibras douradas iluminadas pelo sol.',
    pedra: 'Blocos cinza-azulados na pedreira, marcados pelo cinzel.',
    ovelha: 'Ovelha de lã clara diante do rebanho no pasto costeiro.',
    madeira: 'Toras de pinho recém-cortadas, com casca e anéis visíveis.',
    barro: 'Tijolos de barro feitos à mão, com textura de argila e arestas irregulares.',
    ouro: 'Pepitas num prato de garimpo, entre água e cascalho escuro.',
  };
  const acoes = {
    pulso: {
      arte: 'safra-extra', selo: 'Colheita',
      cena: 'Moradores carregam uma carroça com uma colheita farta junto à costa.',
      efeito: 'Escolha um setor: ele produz agora para todos com construções ao redor.',
      uso: 'Após jogar, escolha no mapa. Casa recebe 1; Cabeçote ou Bastião, 2. Deserto não produz. O ladrão bloqueia quem não tem Abrigos.',
    },
    desvio: {
      arte: 'vento-forte', selo: 'Manobra',
      cena: 'O estandarte real se curva ao vento enquanto a cavalaria muda de posição.',
      efeito: 'Mova o ladrão para outro setor de terra, sem roubar.',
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
      uso: 'Carta passiva. Cada cópia vale 1 ponto automaticamente e não consome seu Develop do turno.',
    },
  };
  const pesquisas = {
    propulsao: {arte: 'engenharia', cena: 'Mestre construtor trabalha junto a um barco e aos caminhos do porto.',
      efeito: 'Rotas custam 1 Barro; Barcos, 1 Madeira.',
      uso: 'Vale para suas próximas construções. As regras de conexão e os limites de peças continuam valendo.'},
    escudos: {arte: 'abrigos', cena: 'Moradores e sua colheita protegidos por um abrigo de pedra junto à costa.',
      efeito: 'O ladrão não bloqueia sua produção. Você não pode ser roubado.',
      uso: 'Protege também contra Pedágio. O descarte quando sai 7 continua valendo.',
      bando: 'Permite promover Sentinelas ao nível 3. No Sinal de Defesa, ativa uma Sentinela sua gratuitamente, se houver uma inativa.'},
    mercado: {arte: 'mercado', cena: 'Mercadores trocam mercadorias numa feira do porto medieval.',
      efeito: 'Troque 3 recursos iguais por 1 no banco.',
      uso: 'Os entrepostos continuam oferecendo 2 por 1. Trocas no banco usam recursos básicos, sem Ouro.',
      bando: 'No Sinal de Comércio, receba 1 Ouro.'},
    sondas: {arte: 'batedores', cena: 'Um batedor observa as terras e os recursos do vale a partir da costa.',
      efeito: 'Se sua rolagem não produzir nada para você, escolha 1 recurso.',
      uso: 'Só na rolagem do seu turno, exceto quando sai 7. Escolha um dos cinco recursos básicos, sem Ouro. Pesquisar não concede o recurso imediatamente.',
      bando: 'No Sinal de Ciência, receba 1 Develop, se ainda houver cartas no baralho.'},
  };
  const imagem = (id, alt = '', classe = 'deck-art') => `<img class="${classe}" src="assets/cartas/${id}.webp" alt="${alt}" width="640" height="960" decoding="async">`;
  const selo = '<svg viewBox="0 0 42 50" aria-hidden="true"><use href="#selo-real"/></svg>';
  function recurso(id, quantidade) {
    const r = RecursosVisuais.obter(id);
    return `<button type="button" class="deck-card deck-resource${quantidade ? '' : ' deck-empty'}" style="--recurso:${r.cor}" data-acao="consultar-recurso" data-valor="${r.id}" aria-label="${r.nome}: ${quantidade}. Consultar recurso" aria-haspopup="dialog">
      ${imagem(r.id)}<span class="deck-count">${RecursosVisuais.icone(r.id)}<b>${quantidade}</b></span>
      <span class="deck-name">${r.nome}</span></button>`;
  }
  function acao(tipo, quantidade, estado) {
    const a = acoes[tipo], nome = Regras.CARTAS[tipo].nome;
    return `<button type="button" class="deck-card deck-action deck-${estado.classe}" data-acao="consultar-carta" data-valor="${tipo}" data-quantidade="${quantidade}" aria-label="${nome}. ${quantidade} na mão. ${estado.rotulo}. Consultar Develop" aria-haspopup="dialog" aria-describedby="carta-resumo-${tipo}">
      <span class="deck-action-title"><span>${nome}</span><b class="deck-action-count" aria-hidden="true">${quantidade}</b></span>${imagem(a.arte)}
      <span id="carta-resumo-${tipo}" class="deck-effect">${a.efeito}</span>
      <small class="deck-card-state">${estado.rotulo}</small></button>`;
  }
  function pesquisa(tipo, estado, custo) {
    const a = pesquisas[tipo], nome = Regras.TECNOLOGIAS[tipo].nome;
    return `<button type="button" class="deck-card deck-action deck-research deck-${estado.classe}" data-acao="consultar-pesquisa" data-valor="${tipo}" aria-label="${nome}. ${estado.rotulo}. Consultar pesquisa" aria-haspopup="dialog" aria-describedby="pesquisa-resumo-${tipo}">
      <span class="deck-action-title"><span>${nome}</span><b class="deck-action-count" aria-label="1 ponto">+1</b></span>${imagem(a.arte)}
      <span id="pesquisa-resumo-${tipo}" class="deck-effect">${a.efeito}</span>
      <span class="deck-research-cost"><span>Custo</span><span class="custo">${custo}</span></span>
      <small class="deck-card-state">${estado.rotulo}</small></button>`;
  }
  window.BaralhoVisuais = Object.freeze({recursos, cenas, acoes, pesquisas, imagem, recurso, acao, pesquisa, selo});
})();
