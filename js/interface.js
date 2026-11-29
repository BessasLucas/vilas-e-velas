// Vilas e Velas — interface.
// Desenha o estado do jogo e traduz cliques em chamadas de Regras.
// Depois de cada jogada, redesenha tudo: simples e difícil de errar.
//
// A tela tem seis áreas:
//   #status    — de quem é a vez, o passo do turno, os dados e o ritmo dos bots
//   #placar    — todos os jogadores: pontos, QUANTAS cartas têm (nunca quais) e o que fizeram no turno
//   #palco     — o mapa em perspectiva (SVG), a narração das jogadas e a dica ao passar o mouse
//   #mao       — a sua mão (recursos e cartas) e o botão principal do turno
//   #painel    — o que fazer agora, os seus planos e tudo o que você pode fazer
(() => {
  const R = Regras;
  // Milissegundos entre jogadas dos bots. "passo": o bot só joga quando você clica em "Próxima jogada".
  const VELOCIDADES = { lento: 1900, normal: 1100, rapido: 350, passo: 0 };
  const NOME_VELOCIDADE = { lento: 'Lento', normal: 'Normal', rapido: 'Rápido', passo: 'Passo a passo' };
  const CORES = ['#ff5d73', '#4db5ff', '#ffd23f', '#f4f1ff'];

  // Perspectiva do tabuleiro: o plano é achatado na vertical e as ilhas sobem acima do mar.
  const ACHATAMENTO = 0.62;
  const ALTURA_ILHA = 16;

  // Ações que dá para planejar no mapa fora da vez (as que põem uma peça num lugar).
  const PLANEJAVEIS = ['rota', 'nave', 'posto', 'cidadela', 'bastiao', 'sentinela'];
  const NOME_MODO = { rota: 'Rota', nave: 'Barco', posto: 'Casa', cidadela: 'Cabeçote', bastiao: 'Bastião', sentinela: 'Sentinela' };
  const NOME_NIVEL = { 1: 'Casa', 2: 'Cabeçote', 3: 'Bastião' };
  // Pintura de cada terreno: arquivo em img/ ou, para o Deserto e o mar, textura que o próprio
  // jogo pinta ao abrir (veja prepararTexturas). Quem não tiver pintura usa o desenho vetorial.
  const PINTURA = {
    flora: 'img/cenario/flora-2.jpg', minerio: 'img/cenario/minerio-2.jpg', concreto: 'img/cenario/concreto-4.jpg',
    comida: 'img/cenario/comida-3.jpg', cereal: 'img/cenario/cereal-4.jpg', ouro: 'img/cenario/ouro-1.jpg',
  };
  // Cenário realista: cada terreno tem alguns recortes da arte do arquipélago (img/cenario/).
  // O setor escolhe o seu pelo próprio id, para vizinhos iguais não ficarem idênticos.
  const VARIANTES = {
    flora: [1, 2, 4, 6], minerio: [2, 5], concreto: [3, 4, 5], comida: [2, 3, 4],
    cereal: [2, 4, 5], ouro: [1, 2], vazio: [1, 2, 3],
  };
  const pinturaDe = s => {
    const v = VARIANTES[s.tipo];
    return v ? `img/cenario/${s.tipo}-${v[(s.id * 7 + 3) % v.length]}.jpg` : PINTURA[s.tipo];
  };
  const ANCORA = '<g class="ancora"><circle cx="0" cy="-3.6" r="1.3"/><path d="M0,-2.3 V4.6 M-3.6,0.6 a3.6,3.6 0 0 0 7.2,0 M-2,-0.4 H2"/></g>';

  // ---------- texturas pintadas pelo próprio jogo ----------

  // Ruído suave e periódico (repete a cada "periodo" células): a textura emenda sem costura.
  function criarRuido(semente, periodo) {
    const rng = Tabuleiro.criarRng(semente);
    const grade = Array.from({ length: periodo * periodo }, () => rng());
    const g = (x, y) => grade[(((y % periodo) + periodo) % periodo) * periodo + (((x % periodo) + periodo) % periodo)];
    const suave = t => t * t * (3 - 2 * t);
    return (x, y) => {
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = suave(x - x0);
      const fy = suave(y - y0);
      const a = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * fx;
      const b = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * fx;
      return a + (b - a) * fy;
    };
  }
  const misturar = (c1, c2, t) => c1.map((v, i) => v + (c2[i] - v) * Math.max(0, Math.min(1, t)));
  const emDegraus = (t, n) => Math.round(t * n) / n; // poucos tons, como guache

  // Pinta uma textura quadrada ponto a ponto, aplica retoques e devolve um endereço curto para a imagem.
  function pintarTextura(lado, corDoPonto, retoques) {
    const tela = document.createElement('canvas');
    tela.width = tela.height = lado;
    const ctx = tela.getContext('2d');
    const dados = ctx.createImageData(lado, lado);
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const cor = corDoPonto(x / lado, y / lado);
        const i = (y * lado + x) * 4;
        dados.data[i] = cor[0];
        dados.data[i + 1] = cor[1];
        dados.data[i + 2] = cor[2];
        dados.data[i + 3] = 255;
      }
    }
    ctx.putImageData(dados, 0, 0);
    if (retoques) retoques(ctx, lado);
    const binario = atob(tela.toDataURL('image/png').split(',')[1]);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
  }

  // Oceano vivo: duas texturas de reflexos de luz, sem costura, que deslizam uma sobre a outra
  // por trás do mapa (veja #oceano em estilo.css). São pintadas uma vez só, ao abrir o jogo.
  function pintarReflexos(semente, lado, grossura) {
    const a = criarRuido(semente, 6);
    const b = criarRuido(semente + 1, 12);
    const tela = document.createElement('canvas');
    tela.width = tela.height = lado;
    const ctx = tela.getContext('2d');
    const dados = ctx.createImageData(lado, lado);
    for (let y = 0; y < lado; y++) {
      for (let x = 0; x < lado; x++) {
        const u = x / lado;
        const v = y / lado;
        const n = a(u * 6, v * 6) * 0.68 + b(u * 12, v * 12) * 0.32;
        const crista = 1 - Math.abs(n - 0.5) * 2;           // 1 bem em cima da "veia" de luz
        const brilho = Math.pow(Math.max(0, (crista - (1 - grossura)) / grossura), 2.2);
        const i = (y * lado + x) * 4;
        dados.data[i] = 214; dados.data[i + 1] = 246; dados.data[i + 2] = 255;
        dados.data[i + 3] = Math.round(brilho * 255);
      }
    }
    ctx.putImageData(dados, 0, 0);
    return tela.toDataURL('image/png');
  }
  function prepararOceano() {
    const oceano = $('#oceano');
    if (!oceano) return;
    oceano.style.setProperty('--reflexo-1', `url(${pintarReflexos(41, 256, 0.2)})`);
    oceano.style.setProperty('--reflexo-2', `url(${pintarReflexos(57, 256, 0.13)})`);
  }

  function prepararTexturas() {
    const DOIS_PI = Math.PI * 2;
    // Mar: faixas de onda que se repetem, com manchas e um pouco de espuma.
    const largo = criarRuido(11, 4);
    const fino = criarRuido(12, 16);
    const mar = pintarTextura(256, (u, v) => {
      const onda = Math.sin(DOIS_PI * (v * 6 + (largo(u * 4, v * 4) - 0.5) * 2.4));
      const grao = fino(u * 16, v * 16);
      const t = emDegraus(0.5 + onda * 0.27 + (grao - 0.5) * 0.4, 6);
      const cor = misturar([26, 98, 134], [70, 164, 196], t);
      return onda > 0.9 && grao > 0.52 ? misturar(cor, [222, 244, 252], 0.55) : cor;
    });
    prepararOceano();
    $('svg.arte defs').insertAdjacentHTML('beforeend', `<pattern id="mar-pintado" patternUnits="userSpaceOnUse" width="176" height="110">
      <image href="${mar}" width="176" height="110" preserveAspectRatio="none"/></pattern>`);

    // Deserto: dunas de areia, com rachaduras, pedras e arbustos secos.
    const duna = criarRuido(21, 6);
    const areia = criarRuido(22, 32);
    PINTURA.vazio = pintarTextura(256, (u, v) => {
      const crista = Math.abs(Math.sin(DOIS_PI * (u * 2.5 + v * 2 + duna(u * 6, v * 6) * 1.2)));
      const t = emDegraus(duna(u * 6 + 3, v * 6) * 0.45 + crista * 0.4 + (areia(u * 32, v * 32) - 0.5) * 0.3, 7);
      return misturar([232, 204, 140], [190, 144, 80], t);
    }, (ctx, lado) => {
      const rng = Tabuleiro.criarRng(23);
      const sorte = (min, max) => min + rng() * (max - min);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(128, 92, 44, .5)'; // rachaduras
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 9; i++) {
        let x = sorte(0, lado);
        let y = sorte(0, lado);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let k = 0; k < 4; k++) {
          x += sorte(-22, 22);
          y += sorte(-22, 22);
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      for (let i = 0; i < 10; i++) { // pedras, com sombra e luz
        const x = sorte(10, lado - 10);
        const y = sorte(10, lado - 10);
        const r = sorte(4, 9);
        ctx.fillStyle = 'rgba(70, 48, 22, .35)';
        ctx.beginPath(); ctx.ellipse(x + 2, y + 3, r, r * 0.7, 0, 0, DOIS_PI); ctx.fill();
        ctx.fillStyle = '#9c8463';
        ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.72, sorte(0, 3), 0, DOIS_PI); ctx.fill();
        ctx.fillStyle = 'rgba(255, 244, 214, .45)';
        ctx.beginPath(); ctx.ellipse(x - r * 0.25, y - r * 0.25, r * 0.45, r * 0.3, 0, 0, DOIS_PI); ctx.fill();
      }
      for (let i = 0; i < 8; i++) { // arbustos secos
        const x = sorte(12, lado - 12);
        const y = sorte(12, lado - 12);
        for (let k = 0; k < 7; k++) {
          ctx.fillStyle = k % 2 ? '#7f8a48' : '#5f6a34';
          ctx.beginPath(); ctx.arc(x + sorte(-7, 7), y + sorte(-6, 6), sorte(2, 4.5), 0, DOIS_PI); ctx.fill();
        }
      }
    });
  }

  let jogo = null;
  let modo = null;            // ação escolhida para fazer (ou planejar) no mapa: 'rota' | 'nave' | 'mover-nave' | 'posto'
                              //   | 'cidadela' | 'bastiao' | 'sentinela' | 'ativar' | 'promover' | 'mover' | 'expulsar'
  let sentinelaEscolhida = null; // no modo 'mover': o ponto da Sentinela que vai andar
  let naveEscolhida = null;      // no modo 'mover-nave': a aresta do Barco que vai mudar de lugar
  let pecaInicial = 'rota';   // na preparação: a ligação que sai da Casa é Rota ou Barco
  let aba = 'construir';      // aba aberta no painel
  let troca = { dar: null, receber: null };  // troca com o banco
  let oferta = { dar: {}, pedir: {} };       // proposta de troca com jogadores em montagem
  let descarte = {};                         // depois de um 7: o que o jogador marcou para descartar
  let planos = [];            // marcas deixadas no mapa: { modo, tipo: 'vertice' | 'aresta', id, jogador }
  let avisoPlano = '';        // por que um plano não pôde ser feito agora
  let temporizadorBot = null;
  let velocidade = 'normal';
  let pausado = false;
  let foco = 0;               // de qual jogador a mão está sendo mostrada
  let reveladoPara = null;    // com mais de um humano: quem já confirmou que está com o dispositivo
  let dadosMostrados = '';    // para animar os dados só quando mudam
  let fimDispensado = false;  // o jogador fechou a tela de fim para olhar o mapa
  let diarioVisto = 0;        // até que entrada do diário a narração já mostrou
  let turnoAnunciado = -1;    // último turno em que a faixa "Vez de..." apareceu
  let retrato = null;         // como estava o mapa no último desenho, para notar o que mudou
  let novidades = new Map();  // o que os rivais mudaram no mapa desde a sua última vez
  let contadorNovidades = 0;
  let marcos = {};            // por jogador humano: até onde ia o diário quando ele encerrou a última vez

  const $ = seletor => document.querySelector(seletor);

  // Ícones pequenos (fichas de custo, botões), desenhados numa caixa de -15 a 15.
  const FORMAS = {
    concreto: '<path d="M-12,1 H12 V11 H-12 Z M-7,-10 H7 V-1 H-7 Z"/><path class="traco" d="M0,1 V11 M-12,6 H12"/>',
    minerio: '<path d="M-12,4 L-6,-9 L4,-11 L12,-2 L8,9 L-4,11 Z"/><path class="traco" d="M-6,-9 L-1,1 L8,9 M-1,1 L12,-2"/>',
    cereal: '<path d="M0,-13 C3,-10 3,-7 0,-5 C-3,-7 -3,-10 0,-13 Z M-6,-8 C-2,-8 -1,-5 -1,-2 C-5,-2 -7,-4 -6,-8 Z M6,-8 C2,-8 1,-5 1,-2 C5,-2 7,-4 6,-8 Z M-6,-1 C-2,-1 -1,2 -1,5 C-5,5 -7,3 -6,-1 Z M6,-1 C2,-1 1,2 1,5 C5,5 7,3 6,-1 Z"/><path class="anel" d="M0,5 V13"/>',
    flora: '<path d="M0,-13 L8,-3 H4 L11,7 H-11 L-4,-3 H-8 Z"/><path class="anel" d="M0,7 V13"/>',
    comida: '<path d="M0,-6 C-4,-10 -12,-7 -11,1 C-10,9 -4,13 0,11 C4,13 10,9 11,1 C12,-7 4,-10 0,-6 Z"/><path class="anel" d="M0,-6 C0,-10 2,-12 5,-13"/>',
    ouro: '<circle r="12"/><circle class="traco" r="7.5"/>',
  };
  const icone = tipo => `<svg class="ico r-${tipo}" viewBox="-15 -15 30 30" aria-hidden="true">${FORMAS[tipo]}</svg>`;
  // Ilustração grande do mundo que dá o recurso (definida em index.html).
  const figura = tipo => `<svg class="figura" viewBox="-27 -29 54 50" aria-hidden="true"><use href="#fig-${tipo}"/></svg>`;

  const PINTAS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  const dado = (n, classe = '') => `<span class="dado${classe}" aria-label="dado ${n}">${
    Array.from({ length: 9 }, (_, i) => `<i${PINTAS[n].includes(i) ? ' class="pinta"' : ''}></i>`).join('')}</span>`;

  // Dado de evento do módulo Bando: uma figura por face.
  const FACES = {
    enxame: '<path d="M-11,-9 L0,12 L11,-9 L4,-4 L0,-11 L-4,-4 Z"/>',
    comercio: '<circle r="10"/><circle class="traco" r="6"/>',
    ciencia: '<circle r="3.2"/><ellipse class="traco" rx="12" ry="4.5" transform="rotate(35)"/><ellipse class="traco" rx="12" ry="4.5" transform="rotate(-35)"/>',
    defesa: '<path d="M-9,-11 H9 V-1 C9,6 4,9 0,12 C-4,9 -9,6 -9,-1 Z"/>',
  };
  function dadoEvento(face) {
    const s = R.SINAIS[face];
    const dica = s ? `${s.nome}: ${s.premio} para quem pesquisou ${R.TECNOLOGIAS[s.tecnologia].nome}, se o dado vermelho não passar dos seus Cabeçotes + 1`
      : 'O Bando avançou um passo';
    return `<span class="dado evento ${face}" title="${dica}"><svg viewBox="-15 -15 30 30" aria-label="${s ? s.nome : 'Bando'}">${FACES[face]}</svg></span>`;
  }

  const forca = numero => (numero ? 6 - Math.abs(7 - numero) : 0);
  const n1 = numero => numero.toFixed(1);
  const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

  // ---------- tela inicial ----------

  const PADRAO = [
    { tipo: 'humano', nome: 'Você' },
    { tipo: 'bot', nome: 'Bento' },
    { tipo: 'bot', nome: 'Clara' },
    { tipo: 'fora', nome: 'Davi' },
  ];

  function montarConfiguracao() {
    $('#config-jogadores').innerHTML = PADRAO.map((p, i) => `
      <div class="linha-config">
        <span class="bolinha" style="--cor:${CORES[i]}"></span>
        <input type="text" maxlength="14" value="${p.nome}" aria-label="Nome do jogador ${i + 1}">
        <select aria-label="Tipo do jogador ${i + 1}">
          <option value="humano"${p.tipo === 'humano' ? ' selected' : ''}>Humano</option>
          <option value="bot"${p.tipo === 'bot' ? ' selected' : ''}>Bot</option>
          <option value="fora"${p.tipo === 'fora' ? ' selected' : ''}>Não joga</option>
        </select>
      </div>`).join('') + `
      <label class="linha-config linha-mapa">
        <span>Mapa</span>
        <select id="config-mapa">${Object.entries(R.FORMATOS).map(([chave, f]) =>
          `<option value="${chave}"${chave === 'medio' ? ' selected' : ''}>${f.nome}</option>`).join('')}</select>
      </label>
      <label class="linha-modulo">
        <input type="checkbox" id="config-enxame">
        <span><b>Módulo Bando</b><small>Um bando de saqueadores se aproxima e ataca os Cabeçotes. Todos defendem juntos com Sentinelas: quem mais ajuda ganha ponto, quem menos ajuda perde um Cabeçote.</small></span>
      </label>
      <label class="linha-modulo">
        <input type="checkbox" id="config-contratos">
        <span><b>Módulo Contratos</b><small>Os entrepostos encomendam cargas. Leve os recursos até lá e ganhe Ouro ou pontos.</small></span>
      </label>`;
  }

  function comecar() {
    const jogadores = [];
    document.querySelectorAll('.linha-config:not(.linha-mapa)').forEach((linha, i) => {
      const tipo = linha.querySelector('select').value;
      if (tipo === 'fora') return;
      const nome = linha.querySelector('input').value.replace(/[<>&"']/g, '').trim() || `Jogador ${i + 1}`;
      jogadores.push({ nome, bot: tipo === 'bot' });
    });
    if (jogadores.length < 2) {
      $('#erro-config').textContent = 'É preciso pelo menos 2 jogadores.';
      return;
    }
    $('#erro-config').textContent = '';
    jogo = R.novoJogo({
      jogadores,
      mapa: $('#config-mapa').value,
      enxame: $('#config-enxame').checked,
      contratos: $('#config-contratos').checked,
    });
    modo = null;
    sentinelaEscolhida = null;
    naveEscolhida = null;
    pecaInicial = 'rota';
    aba = 'construir';
    troca = { dar: null, receber: null };
    oferta = { dar: {}, pedir: {} };
    descarte = {};
    planos = [];
    avisoPlano = '';
    pausado = false;
    foco = Math.max(0, jogo.jogadores.findIndex(j => !j.bot));
    reveladoPara = null;
    dadosMostrados = '';
    fimDispensado = false;
    diarioVisto = 0;
    turnoAnunciado = -1;
    retrato = null;
    novidades = new Map();
    marcos = {};
    $('#narrador').innerHTML = '';
    $('#faixa').innerHTML = '';
    ajustarEnquadramento();
    pecasVistas = null;
    estreias = new Map();
    $('#inicio').classList.add('oculto');
    $('#partida').classList.remove('oculto');
    atualizar();
  }

  function voltarAoInicio() {
    clearTimeout(temporizadorBot);
    jogo = null;
    $('#fim').classList.add('oculto');
    $('#passar').classList.add('oculto');
    $('#partida').classList.add('oculto');
    $('#inicio').classList.remove('oculto');
  }

  // ---------- quem joga, quem vê o quê ----------

  const humanoDaVez = () => jogo && jogo.fase !== 'fim' && !R.jogadorAtual(jogo).bot;
  const variosHumanos = () => jogo.jogadores.filter(j => !j.bot).length > 1;

  // Qual humano precisa agir agora: o da vez ou, depois de um 7, o primeiro que ainda
  // deve descartar (mesmo fora da vez dele). null = só bots agindo.
  function humanoAgindo() {
    if (!jogo || jogo.fase === 'fim') return null;
    if (jogo.fase === 'descartar') {
      const pendente = jogo.jogadores.find(j => !j.bot && jogo.descartes[j.id]);
      return pendente ? pendente.id : null;
    }
    return R.jogadorAtual(jogo).bot ? null : jogo.atual;
  }

  // O jogador "em foco" é o dono da mão e do painel: o humano que está agindo;
  // durante o turno de um bot, continua sendo o último humano que jogou.
  function jogadorEmFoco() {
    const quem = humanoAgindo();
    if (quem !== null) foco = quem;
    else if (jogo.jogadores.every(j => j.bot)) foco = jogo.atual;
    return jogo.jogadores[foco];
  }

  // A mão só aparece para o dono. Com vários humanos no mesmo computador, cada um
  // confirma que pegou o dispositivo antes de ver a sua, e ela some na vez dos outros.
  function maoVisivel() {
    if (jogo.fase === 'fim' || !variosHumanos()) return true;
    const quem = humanoAgindo();
    return quem !== null && reveladoPara === quem;
  }

  // É a vez do jogador em foco, e ele pode agir?
  const vezDoFoco = () => humanoDaVez() && jogadorEmFoco().id === jogo.atual && maoVisivel();
  // Está na parte do turno em que se constrói e troca de verdade?
  const emAcao = () => vezDoFoco() && jogo.fase === 'acoes';
  // Fora disso, o jogador pode mexer na própria mão e planejar: marcar lugares, montar trocas.
  const podePensar = () => !['fim', 'preparacao'].includes(jogo.fase) && maoVisivel() && !jogadorEmFoco().bot;
  const podePlanejar = () => podePensar() && !emAcao();
  const planejando = () => !!modo && PLANEJAVEIS.includes(modo) && podePlanejar();

  // Onde cada ação pode acontecer no mapa, para um jogador.
  function alvosDoModo(m, id) {
    switch (m) {
      case 'rota':
      case 'nave': return { arestas: R.arestasParaLigacao(jogo, id, m) };
      case 'mover-nave': return { arestas: naveEscolhida ? R.destinosDaBarco(jogo, naveEscolhida) : R.navesParaMover(jogo, id) };
      case 'posto': return { vertices: R.verticesParaPosto(jogo, id) };
      case 'cidadela': return { vertices: R.postosParaEvoluir(jogo, id) };
      case 'bastiao': return { vertices: R.cidadelasParaFortificar(jogo, id) };
      case 'sentinela': return { vertices: R.verticesParaSentinela(jogo, id) };
      case 'ativar': return { vertices: R.sentinelasParaAtivar(jogo, id) };
      case 'promover': return { vertices: R.sentinelasParaPromover(jogo, id) };
      case 'expulsar': return { vertices: R.sentinelasParaExpulsar(jogo, id) };
      case 'mover': return { vertices: sentinelaEscolhida ? R.destinosDaSentinela(jogo, sentinelaEscolhida) : R.sentinelasParaMover(jogo, id) };
      default: return {};
    }
  }

  // O que está clicável no mapa agora. "plano" = os alvos são só para marcar, não para construir.
  function alvosValidos() {
    const alvos = { vertices: new Set(), arestas: new Set(), setores: new Set(), plano: false };
    const por = lista => {
      (lista.vertices || []).forEach(v => alvos.vertices.add(v.id));
      (lista.arestas || []).forEach(a => alvos.arestas.add(a.id));
    };
    if (vezDoFoco()) {
      if (jogo.fase === 'preparacao') {
        por(jogo.etapa === 'posto' ? { vertices: R.verticesIniciais(jogo) } : { arestas: R.arestasIniciais(jogo, pecaInicial) });
      } else if (jogo.fase === 'anomalia') {
        jogo.setores.forEach(s => { if (s.id !== jogo.anomalia) alvos.setores.add(s.id); });
      } else if (jogo.fase === 'pulso') {
        jogo.setores.forEach(s => { if (s.tipo !== 'vazio') alvos.setores.add(s.id); });
      } else if (jogo.fase === 'acoes' && modo) {
        por(alvosDoModo(modo, jogo.atual));
      }
    }
    if (planejando()) {
      alvos.plano = true;
      por(alvosDoModo(modo, jogadorEmFoco().id));
    }
    return alvos;
  }

  // ---------- planos: marcas que o jogador deixa no mapa para a sua vez ----------

  const chavePlano = p => p.modo + ':' + p.id;
  const planosDe = jogador => planos.filter(p => p.jogador === jogador.id);

  // Custo de uma peça para esse jogador (fora da vez, sem contar descontos do turno de outro).
  function custoDaPeca(eu, m) {
    if (m !== 'rota' && m !== 'nave') return R.CUSTOS[m];
    if (emAcao()) return R.custoLigacao(jogo, eu, m);
    return R.temTecnologia(eu, 'propulsao') ? (m === 'nave' ? { flora: 1 } : { minerio: 1 }) : R.CUSTOS[m];
  }

  function alternarPlano(tipo, id) {
    const eu = jogadorEmFoco();
    const novo = { modo, tipo, id, jogador: eu.id };
    const antes = planos.length;
    planos = planos.filter(p => !(p.jogador === eu.id && chavePlano(p) === chavePlano(novo)));
    if (planos.length === antes) planos.push(novo);
  }

  // Um plano some sozinho quando deixa de ser possível (alguém construiu lá, por exemplo).
  function limparPlanosInvalidos() {
    planos = planos.filter(p => {
      const lista = alvosDoModo(p.modo, p.jogador);
      return (lista.vertices || lista.arestas || []).some(x => x.id === p.id);
    });
  }

  function executarPlano(p) {
    switch (p.modo) {
      case 'rota':
      case 'nave': return R.construirLigacao(jogo, p.id, p.modo);
      case 'posto': return R.construirPosto(jogo, p.id);
      case 'cidadela': return R.evoluir(jogo, p.id);
      case 'bastiao': return R.fortificar(jogo, p.id);
      case 'sentinela': return R.recrutar(jogo, p.id);
      default: return false;
    }
  }

  // Clique numa marca: na sua vez, constrói; fora dela, tira a marca.
  function usarPlano(p) {
    if (!p) return;
    const eu = jogadorEmFoco();
    if (emAcao()) {
      const custo = custoDaPeca(eu, p.modo);
      if (executarPlano(p)) planos = planos.filter(x => x !== p);
      else avisoPlano = `Ainda não dá para fazer o plano de ${NOME_MODO[p.modo]}: ${oQueFalta(eu, custo)}.`;
    } else {
      planos = planos.filter(x => x !== p);
    }
  }

  // ---------- o que mudou no mapa ----------
  // A cada desenho, compara o mapa com o anterior. O que um rival mudou fica com um anel
  // até você encerrar a sua próxima vez (ou por uma rodada, se só houver bots).

  function fotografar() {
    const f = new Map();
    for (const v of Object.values(jogo.vertices)) {
      const s = v.sentinela;
      if (v.dono !== null || s) f.set('v:' + v.id, `${v.dono}:${v.nivel}:${s ? s.dono + '.' + s.nivel : ''}`);
    }
    for (const a of Object.values(jogo.arestas)) if (a.dono !== null) f.set('a:' + a.id, `${a.dono}:${a.peca}`);
    f.set('s:anomalia', String(jogo.anomalia));
    return f;
  }

  function notarNovidades() {
    const agora = fotografar();
    const minhaJogada = !jogadorEmFoco().bot && jogo.atual === foco;
    if (retrato && jogo.fase !== 'preparacao' && !minhaJogada) {
      for (const k of new Set([...agora.keys(), ...retrato.keys()])) {
        if (agora.get(k) !== retrato.get(k)) novidades.set(k, { turno: jogo.turno, autor: jogo.atual, n: ++contadorNovidades });
      }
    }
    retrato = agora;
    for (const [k, nv] of novidades) {
      if (jogo.turno - nv.turno >= jogo.jogadores.length + 1) novidades.delete(k);
    }
  }

  // ---------- tabuleiro em perspectiva (SVG) ----------
  // Cada ponto do mapa (x, y) vira (x, y achatado − altura). Ilhas ficam acima do mar,
  // ganham paredes laterais, e as peças são desenhadas "em pé" sobre o plano.

  const alturaDe = v => (v.setores.length ? ALTURA_ILHA : 0);
  const px = v => v.x;
  const py = v => v.y * ACHATAMENTO - alturaDe(v);

  function ajustarEnquadramento() {
    const vs = Object.values(jogo.vertices);
    const minX = Math.min(...vs.map(px)) - 36;
    const maxX = Math.max(...vs.map(px)) + 36;
    const minY = Math.min(...vs.map(py)) - 64; // folga para as peças altas
    const maxY = Math.max(...vs.map(py)) + 44;
    $('#tabuleiro').setAttribute('viewBox', `${n1(minX)} ${n1(minY)} ${n1(maxX - minX)} ${n1(maxY - minY)}`);
  }

  // Cantos de um hexágono, encolhidos em direção ao centro e projetados a uma certa altura.
  function cantos(celula, encolhe, altura) {
    return celula.vertices.map(id => {
      const v = jogo.vertices[id];
      return [celula.x + (v.x - celula.x) * encolhe, (celula.y + (v.y - celula.y) * encolhe) * ACHATAMENTO - altura];
    });
  }
  const poligono = pontos => pontos.map(p => n1(p[0]) + ',' + n1(p[1])).join(' ');

  // Peças "em pé". Todas usam a cor do jogador pela variável --cor.
  // Desenho da Casa, usado sozinha e como anexo das construções maiores.
  const CASA = `
      <path class="frente" d="M-10,3 V-8 L-4,-17 L2,-8 V3 Z"/>
      <path class="lado" d="M2,3 V-8 L11,-10.5 V.5 Z"/>
      <path class="chamine" d="M5.4,-22 h2.6 v6 h-2.6 Z"/>
      <path class="telhado" d="M-4,-17 L5,-19.5 L11.6,-10.2 L2.4,-7.6 Z"/>
      <path class="beiral" d="M-11,-7.4 L-4,-18 L2.6,-7.4"/>
      <path class="porta" d="M-6.2,3 V-2.6 a2.2,2.2 0 0 1 4.4,0 V3 Z"/>
      <path class="janela" d="M5,-5.6 L8.4,-6.5 V-3 L5,-2.1 Z"/>`;
  const TORRE = `
      <path class="frente" d="M-14,4 V-8 H0 V4 Z"/>
      <path class="lado" d="M0,4 V-8 L13,-11.5 V.5 Z"/>
      <path class="terraco" d="M-14,-8 L-1,-11.5 H13 L0,-8 Z"/>
      <path class="ameia" d="M-14,-8 v-3 h3 v3 M-8.5,-8 v-3 h3 v3 M-3,-8 v-3 h3 v3"/>
      <path class="porta" d="M-9.5,4 V-1.5 a2.6,2.6 0 0 1 5.2,0 V4 Z"/>
      <path class="janela" d="M4,-3.6 L7,-4.4 V-1 L4,-.2 Z M9,-4.9 L11.4,-5.5 V-2.2 L9,-1.6 Z"/>
      <path class="frente" d="M-6,-10 V-27 H2 V-9.5 Z"/>
      <path class="lado" d="M2,-9.5 V-27 L7.5,-28.5 V-11 Z"/>
      <path class="telhado" d="M-7.6,-26.4 L-1,-40 L9,-28.4 L2,-26.4 Z"/>
      <path class="beiral" d="M-7.6,-26.4 L-1,-40"/>
      <path class="janela" d="M-3.6,-21 a1.6,1.6 0 0 1 3.2,0 v3.6 h-3.2 Z"/>
      <path class="mastro" d="M-1,-40 V-48"/>
      <path class="bandeira" d="M-1,-48 L7,-45.6 L-1,-43.2 Z"/>`;
  // Peças "em pé", com a luz vindo da esquerda. Todas usam a cor do jogador pela variável --cor.
  const PECAS = {
    posto: `
      <ellipse class="sombra" cx="6" cy="2.5" rx="14" ry="5"/>${CASA}`,
    cidadela: `
      <ellipse class="sombra" cx="7" cy="3" rx="19" ry="7"/>${TORRE}`,
    bastiao: `
      <ellipse class="sombra" cx="7" cy="4" rx="24" ry="9.5"/>
      <path class="muralha fundo" d="M-20,0 A20,8.5 0 0 1 20,0"/>${TORRE}
      <path class="muralha frente" d="M-20,0 A20,8.5 0 0 0 20,0"/>
      <path class="muralha topo" d="M-20,-4 A20,8.5 0 0 0 20,-4"/>
      <circle class="orbe" cx="-1" cy="-51" r="3.2"/>`,
    nave: `
      <ellipse class="esteira" cy="6.5" rx="17" ry="4.2"/>
      <g class="balanco">
        <path class="mastro" d="M0,1 V-23"/>
        <path class="vela" d="M1.4,-22 C9,-17 12,-10 12.5,-4 H1.4 Z"/>
        <path class="vela menor" d="M-1.4,-18 C-6,-14 -9,-9 -10,-4 H-1.4 Z"/>
        <path class="bandeira" d="M0,-23 L6,-25 L0,-27 Z"/>
        <path class="casco" d="M-14,-1.5 H14 L10,6.5 H-9.5 Z"/>
        <path class="faixa-casco" d="M-14,-1.5 H14 L13,.8 H-12.8 Z"/>
        <path class="casco-sombra" d="M2,-1.5 H14 L10,6.5 H2 Z"/>
      </g>`,
  };

  // Sentinela: um escudo em pé, com uma divisa por nível. Ativa = cheia e com a luz acesa;
  // inativa = só o contorno.
  const pecaSentinela = s => `
    <ellipse class="sombra" cx="3" cy="2" rx="9" ry="4"/>
    <path class="corpo" d="M-8.5,-25 H8.5 V-13 C8.5,-6 3.5,-2 0,1 C-3.5,-2 -8.5,-6 -8.5,-13 Z"/>
    <path class="escuro" d="M0,-25 H8.5 V-13 C8.5,-6 3.5,-2 0,1 Z"/>
    ${Array.from({ length: s.nivel }, (_, i) =>
      `<path class="divisa" d="M-4.5,${-20 + i * 4.6} L0,${-17 + i * 4.6} L4.5,${-20 + i * 4.6}"/>`).join('')}
    ${s.ativa ? '<circle class="orbe" cy="-30" r="2.8"/>' : ''}`;

  // Animações que sobrevivem ao redesenho. O mapa é refeito a cada jogada, então:
  //  - as que ficam em laço (mar, barcos, tempestade) usam --agora para continuar de onde estavam;
  //  - as de "acabou de acontecer" guardam a hora em que começaram e retomam do ponto certo.
  const DURACAO_ESTREIA = 900;
  let estreias = new Map();   // peça ou produção → quando apareceu
  let pecasVistas = null;     // o que havia no mapa no desenho anterior
  function estreia(chave) {
    const t = estreias.get(chave);
    if (t === undefined) return '';
    const passou = performance.now() - t;
    return passou < DURACAO_ESTREIA ? ` style="animation-delay:${-Math.round(passou)}ms"` : '';
  }
  const estreando = chave => {
    const t = estreias.get(chave);
    return t !== undefined && performance.now() - t < DURACAO_ESTREIA;
  };
  function notarEstreias(soma) {
    const agora = performance.now();
    const atuais = new Map();
    for (const v of Object.values(jogo.vertices)) {
      if (v.dono !== null) atuais.set('v:' + v.id, `${v.dono}:${v.nivel}`);
      else if (v.sentinela) atuais.set('v:' + v.id, `s${v.sentinela.dono}:${v.sentinela.nivel}`);
    }
    for (const a of Object.values(jogo.arestas)) if (a.dono !== null) atuais.set('a:' + a.id, `${a.dono}:${a.peca}`);
    atuais.set('dados', soma ? `${jogo.turno}:${soma}` : '');
    if (pecasVistas) {
      for (const [k, estado] of atuais) {
        if (estado && pecasVistas.get(k) !== estado) estreias.set(k, agora);
      }
    }
    pecasVistas = atuais;
    for (const [k, t] of estreias) if (agora - t > DURACAO_ESTREIA) estreias.delete(k);
  }

  function desenharTabuleiro() {
    const alvos = alvosValidos();
    const classePlano = alvos.plano ? ' plano' : '';
    const soma = jogo.dados && jogo.fase !== 'rolar' ? jogo.dados[0] + jogo.dados[1] : 0;
    const porProfundidade = (a, b) => a.y - b.y || a.x - b.x; // desenha primeiro o que está mais ao fundo
    const ultima = Math.max(0, ...[...novidades.values()].map(nv => nv.n));
    const classeNovidade = nv => `novidade${nv.n === ultima ? ' ultima' : ''}`;
    const p = [];

    notarEstreias(soma);
    $('#tabuleiro').style.setProperty('--agora', (-performance.now() / 1000).toFixed(2) + 's');
    const produzindo = estreando('dados');

    // Mar: a água é o oceano animado por trás do mapa; aqui fica só a malha onde os Barcos navegam.
    p.push('<g class="malha-mar">');
    for (const m of jogo.mares) p.push(`<polygon class="mar" points="${poligono(cantos(m, 1, 0))}"/>`);
    p.push('</g>');

    // Em volta de cada ilha: água rasa, duas linhas de espuma que se alternam e a faixa de areia.
    const emVolta = (classe, escala) => `<g class="${classe}">${
      jogo.setores.map(s => `<polygon points="${poligono(cantos(s, escala, 0))}"/>`).join('')}</g>`;
    p.push(emVolta('raso', 1.5), emVolta('raso claro', 1.3), emVolta('espuma longe', 1.25),
      emVolta('espuma', 1.18), emVolta('praia', 1.11));

    // Ilhas: cada setor é um bloco com duas paredes visíveis, o topo e o mundo que dá o recurso.
    for (const s of [...jogo.setores].sort(porProfundidade)) {
      const topo = cantos(s, 1, ALTURA_ILHA);
      const base = cantos(s, 1, -3);
      const pontos = poligono(topo);
      const cx = s.x;
      const cy = s.y * ACHATAMENTO - ALTURA_ILHA;
      const produtor = s.tipo !== 'vazio';
      const classes = ['setor', 'tipo-' + s.tipo];
      const clicavel = alvos.setores.has(s.id);
      if (clicavel) classes.push('clicavel');
      if (produtor && s.id === jogo.anomalia) classes.push('bloqueado');
      else if (produtor && s.numero === soma) classes.push('produziu', ...(produzindo ? ['brilhando'] : []));

      p.push(`<g class="${classes.join(' ')}" data-dica="setor:${s.id}"${clicavel ? ` data-tipo="setor" data-id="${s.id}"` : ''}>`);
      // Paredes da frente (cantos 1-2 e 2-3), depois o topo.
      p.push(`<polygon class="parede direita" points="${poligono([topo[1], topo[2], base[2], base[1]])}"/>`);
      p.push(`<polygon class="parede esquerda" points="${poligono([topo[2], topo[3], base[3], base[2]])}"/>`);
      p.push(`<polyline class="relva" points="${poligono([topo[1], topo[2], topo[3]])}"/>`);
      // Terrenos com pintura (pasta img/): a imagem cobre o topo do bloco, achatada pela perspectiva.
      const pintado = !!PINTURA[s.tipo];
      p.push(`<polygon class="chao" points="${pontos}"/>`);
      if (pintado) {
        p.push(`<clipPath id="recorte-${s.id}"><polygon points="${pontos}"/></clipPath>
          <image class="pintura" href="${pinturaDe(s)}" x="${n1(cx - 56)}" y="${n1(cy - 40.3)}" width="112" height="80.6"
            preserveAspectRatio="none" clip-path="url(#recorte-${s.id})"/>`);
      }
      p.push(`<polygon class="luz" points="${pontos}"/>`);
      p.push(pintado ? `<polygon class="contorno" points="${pontos}"/>`
        : `<polygon class="filete" points="${poligono(cantos(s, 0.86, ALTURA_ILHA))}"/>`);
      if (produtor) {
        if (!pintado) p.push(`<use class="mundo" href="#fig-${s.tipo}" transform="translate(${n1(cx)},${n1(cy - 13)})"/>`);
        const f = forca(s.numero);
        p.push(`<g class="ficha${f >= 5 ? ' forte' : ''}" transform="translate(${n1(cx)},${n1(cy + (pintado ? 4 : 13))})"><g class="disco"${estreia('dados')}>
          <ellipse class="sombra-ficha" cx="0" cy="4" rx="4" ry="2"/>
          <line class="haste" x1="0" y1="4" x2="0" y2="-7"/>
          <circle class="face" cy="-20" r="13.5"/>
          <text y="-17">${s.numero}</text>
          ${Array.from({ length: f }, (_, i) => `<circle class="pip" cx="${n1((i - (f - 1) / 2) * 3.2)}" cy="-12" r=".95"/>`).join('')}</g></g>`);
      } else if (!pintado) {
        p.push(`<use class="mundo" href="#fig-vazio" transform="translate(${n1(cx)},${n1(cy)}) scale(1,${ACHATAMENTO})"/>`);
      }
      if (s.id === jogo.anomalia) {
        const nv = novidades.get('s:anomalia');
        p.push(`<g class="anomalia${nv ? ' ' + classeNovidade(nv) : ''}" transform="translate(${n1(cx)},${n1(cy)})">
          <ellipse class="chuva" rx="30" ry="18"/>
          <image class="ladrao" href="img/cenario/ladrao.png" x="-27" y="-74" width="130" height="104.1"/>
          <g class="rotulo" transform="translate(-21,9)"><rect x="-21" y="-7" width="42" height="13" rx="6.5"/><text y="3">LADRÃO</text></g></g>`);
      }
      p.push('</g>');
    }

    // Entrepostos: uma boia no mar, ligada aos dois pontos que dão direito à troca 2:1.
    for (const e of jogo.entrepostos) {
      const [a, b] = e.vertices.map(id => jogo.vertices[id]);
      const ex = e.x;
      const ey = e.y * ACHATAMENTO;
      const encomendas = jogo.contratos ? jogo.contratos.abertos.filter(c => c.entreposto === e.id).length : 0;
      p.push(`<g class="entreposto r-${e.recurso}${encomendas ? ' com-contrato' : ''}" data-dica="entreposto:${e.id}">
        <line x1="${n1(ex)}" y1="${n1(ey)}" x2="${n1(px(a))}" y2="${n1(py(a))}"/>
        <line x1="${n1(ex)}" y1="${n1(ey)}" x2="${n1(px(b))}" y2="${n1(py(b))}"/>
        <ellipse class="sombra" cx="${n1(ex + 3)}" cy="${n1(ey + 5)}" rx="17" ry="6.5"/>
        <g class="boia" transform="translate(${n1(ex)},${n1(ey - 12)})">
          <g class="pilula" transform="translate(0,8)"><rect x="-42" y="-10" width="84" height="20" rx="10"/>
            <g transform="translate(-33,0)">${ANCORA}</g><circle class="cor" cx="-23" cy="0" r="3.4"/>
            <text x="-16" y="3.6">${R.NOMES[e.recurso]} 2:1</text></g>
        </g></g>`);
    }

    // Ligações: Rotas são barras sobre o chão; Barcos flutuam no meio da aresta.
    for (const a of Object.values(jogo.arestas)) {
      const v1 = jogo.vertices[a.a];
      const v2 = jogo.vertices[a.b];
      const x1 = px(v1) + (px(v2) - px(v1)) * 0.18;
      const y1 = py(v1) + (py(v2) - py(v1)) * 0.18;
      const x2 = px(v1) + (px(v2) - px(v1)) * 0.82;
      const y2 = py(v1) + (py(v2) - py(v1)) * 0.82;
      const linha = (dy = 0) => `x1="${n1(x1)}" y1="${n1(y1 + dy)}" x2="${n1(x2)}" y2="${n1(y2 + dy)}"`;
      const alvo = alvos.arestas.has(a.id);
      if (a.dono !== null) {
        const cor = jogo.jogadores[a.dono].cor;
        const nv = novidades.get('a:' + a.id);
        if (nv) p.push(`<line class="${classeNovidade(nv)} de-aresta" style="--cor:${cor}" ${linha()}/>`);
        if (a.peca === 'nave') {
          // No modo "mover Barco", as Barcos que podem sair ganham uma área clicável por baixo da peça.
          if (alvo) p.push(`<line class="opcao-aresta" data-tipo="aresta" data-id="${a.id}" ${linha()}/>`);
          p.push(`<g class="ligacao nave${naveEscolhida === a.id ? ' escolhida' : ''}" style="--cor:${cor}"><line class="rastro" ${linha()}/>
            <g class="peca" transform="translate(${n1((x1 + x2) / 2)},${n1((y1 + y2) / 2 - 3)})"><g class="chegada"${estreia('a:' + a.id)}>${PECAS.nave}</g></g></g>`);
        } else {
          p.push(`<g class="ligacao rota" style="--cor:${cor}"><g class="chegada"${estreia('a:' + a.id)}>
            <line class="chao-rota" ${linha(3.2)}/><line class="base" ${linha(1.2)}/><line class="barra" ${linha()}/><line class="brilho" ${linha(-1.5)}/></g></g>`);
        }
      } else if (alvo) {
        p.push(`<line class="opcao-aresta${classePlano}" data-tipo="aresta" data-id="${a.id}" ${linha()}/>`);
      }
    }

    // Construções e Sentinelas, das mais ao fundo para as mais à frente.
    for (const v of Object.values(jogo.vertices).sort(porProfundidade)) {
      const pos = `transform="translate(${n1(px(v))},${n1(py(v))})"`;
      const alvo = alvos.vertices.has(v.id);
      const s = v.sentinela;
      if (v.dono === null && !s) {
        if (alvo) p.push(`<ellipse class="opcao-vertice${classePlano}" rx="11" ry="7" ${pos} data-tipo="vertice" data-id="${v.id}"/>`);
        continue;
      }
      const cor = jogo.jogadores[v.dono !== null ? v.dono : s.dono].cor;
      const nv = novidades.get('v:' + v.id);
      if (nv) p.push(`<ellipse class="${classeNovidade(nv)}" style="--cor:${cor}" rx="22" ry="13" ${pos}/>`);
      p.push(`<circle class="alvo-dica" r="15" cy="-10" ${pos} data-dica="vertice:${v.id}"/>`);
      if (alvo) {
        p.push(`<g class="opcao-evoluir${classePlano}" ${pos} data-tipo="vertice" data-id="${v.id}" data-dica="vertice:${v.id}">
          <ellipse rx="21" ry="12"/><rect x="-15" y="-42" width="30" height="48"/></g>`);
      }
      if (v.dono !== null) {
        const tipo = v.nivel === 3 ? 'bastiao' : v.nivel === 2 ? 'cidadela' : 'posto';
        const nova = estreando('v:' + v.id);
        if (nova) p.push(`<g ${pos}><ellipse class="poeira" rx="16" ry="9"${estreia('v:' + v.id)}/></g>`);
        p.push(`<g class="peca ${tipo}" style="--cor:${cor}" ${pos}><g class="chegada"${estreia('v:' + v.id)}>${PECAS[tipo]}</g></g>`);
      } else {
        p.push(`<g class="peca sentinela ${s.ativa ? 'ativa' : 'inativa'}${sentinelaEscolhida === v.id ? ' escolhida' : ''}"
          style="--cor:${cor}" ${pos}><g class="chegada"${estreia('v:' + v.id)}>${pecaSentinela(s)}</g></g>`);
      }
    }

    // O que os dados renderam nesta rolagem: uma ficha "+N" em cima de cada construção que recebeu.
    if (soma && soma !== 7 && jogo.ultimaProducao && jogo.ultimaProducao.turno === jogo.turno) {
      for (const v of Object.values(jogo.vertices)) {
        if (v.dono === null) continue;
        const dono = jogo.jogadores[v.dono];
        const ganhos = {};
        for (const sid of v.setores) {
          const s = jogo.setores[sid];
          if (s.numero !== soma || s.tipo === 'vazio') continue;
          if (s.id === jogo.anomalia && !R.temTecnologia(dono, 'escudos')) continue;
          ganhos[s.tipo] = (ganhos[s.tipo] || 0) + Math.min(v.nivel, 2);
        }
        const tipos = Object.keys(ganhos);
        const alto = v.nivel >= 2 ? 54 : 32;
        tipos.forEach((tipo, i) => {
          const x = px(v) + (i - (tipos.length - 1) / 2) * 30;
          p.push(`<g class="ganho r-${tipo}" style="--cor:${dono.cor}" transform="translate(${n1(x)},${n1(py(v) - alto)})"><g class="sobe"${estreia('dados')}>
            <rect x="-14" y="-10" width="28" height="19" rx="9.5"/>
            <g class="icone" transform="translate(-5.5,-.5) scale(.46)">${FORMAS[tipo]}</g>
            <text x="6.5" y="4">+${ganhos[tipo]}</text></g></g>`);
        });
      }
    }

    // A jogada mais recente de um rival ganha uma etiqueta no próprio lugar: quem fez e o quê.
    const recente = [...novidades.entries()].find(([, nv]) => nv.n === ultima);
    if (recente) {
      const [chave, nv] = recente;
      const id = chave.slice(2);
      let x = null;
      let y = 0;
      let oQue = '';
      if (chave === 's:anomalia') {
        const s = jogo.setores[jogo.anomalia];
        x = s.x;
        y = s.y * ACHATAMENTO - ALTURA_ILHA - 62;
        oQue = 'moveu o Ladrão';
      } else if (chave[0] === 'v') {
        const v = jogo.vertices[id];
        x = px(v);
        y = py(v) - (v.dono !== null && v.nivel >= 2 ? 66 : 44);
        oQue = v.sentinela ? 'Sentinela' : v.dono !== null ? NOME_NIVEL[v.nivel] : '';
      } else {
        const a = jogo.arestas[id];
        if (a.dono !== null) {
          x = (px(jogo.vertices[a.a]) + px(jogo.vertices[a.b])) / 2;
          y = (py(jogo.vertices[a.a]) + py(jogo.vertices[a.b])) / 2 - 30;
          oQue = a.peca === 'nave' ? 'Barco' : 'Rota';
        }
      }
      if (x !== null && oQue) {
        const autor = jogo.jogadores[nv.autor];
        const texto = `${autor.nome}: ${oQue}`;
        const largura = texto.length * 6.4 + 18;
        p.push(`<g class="chamada" style="--cor:${autor.cor}" transform="translate(${n1(x)},${n1(y)})">
          <path class="seta" d="M-6,8 L0,17 L6,8 Z"/>
          <rect x="${n1(-largura / 2)}" y="-11" width="${n1(largura)}" height="21" rx="10.5"/>
          <text y="4">${texto}</text></g>`);
      }
    }

    // Planos do jogador em foco: marcas tracejadas com o nome da peça.
    if (maoVisivel()) {
      const eu = jogadorEmFoco();
      for (const pl of planosDe(eu)) {
        const rotulo = `<g class="etiqueta"><rect x="-22" y="-9" width="44" height="16" rx="8"/><text y="3">${NOME_MODO[pl.modo]}</text></g>`;
        if (pl.tipo === 'aresta') {
          const a = jogo.arestas[pl.id];
          const v1 = jogo.vertices[a.a];
          const v2 = jogo.vertices[a.b];
          const mx = (px(v1) + px(v2)) / 2;
          const my = (py(v1) + py(v2)) / 2;
          p.push(`<g class="marca" style="--cor:${eu.cor}" data-tipo="plano" data-id="${chavePlano(pl)}">
            <line x1="${n1(px(v1) + (px(v2) - px(v1)) * 0.18)}" y1="${n1(py(v1) + (py(v2) - py(v1)) * 0.18)}"
              x2="${n1(px(v1) + (px(v2) - px(v1)) * 0.82)}" y2="${n1(py(v1) + (py(v2) - py(v1)) * 0.82)}"/>
            <g transform="translate(${n1(mx)},${n1(my - 14)})">${rotulo}</g></g>`);
        } else {
          const v = jogo.vertices[pl.id];
          const alto = v.dono !== null ? 52 : 20; // acima da construção que vai ser evoluída
          p.push(`<g class="marca" style="--cor:${eu.cor}" data-tipo="plano" data-id="${chavePlano(pl)}" transform="translate(${n1(px(v))},${n1(py(v))})">
            <ellipse rx="14" ry="8.5"/><line class="haste" y1="0" y2="${-alto + 8}"/>
            <g transform="translate(0,${-alto})">${rotulo}</g></g>`);
        }
      }
    }

    $('#tabuleiro').innerHTML = p.join('');
  }

  function cliqueTabuleiro(evento) {
    const alvo = evento.target.closest('[data-tipo]');
    if (!alvo) return;
    const { tipo, id } = alvo.dataset;
    avisoPlano = '';
    if (tipo === 'plano') {
      usarPlano(planosDe(jogadorEmFoco()).find(p => chavePlano(p) === id));
      return atualizar();
    }
    // Planejando: o clique só põe ou tira uma marca.
    if (planejando()) {
      if (tipo === 'vertice' || tipo === 'aresta') alternarPlano(tipo, id);
      return atualizar();
    }
    if (!vezDoFoco()) return;
    if (tipo === 'vertice') {
      if (jogo.fase === 'preparacao') {
        R.colocarPostoInicial(jogo, id);
        pecaInicial = 'rota';
      } else if (modo === 'posto') R.construirPosto(jogo, id);
      else if (modo === 'cidadela') R.evoluir(jogo, id);
      else if (modo === 'bastiao') R.fortificar(jogo, id);
      else if (modo === 'sentinela') R.recrutar(jogo, id);
      else if (modo === 'ativar') R.ativar(jogo, id);
      else if (modo === 'promover') R.promover(jogo, id);
      else if (modo === 'expulsar') R.expulsarTempestade(jogo, id);
      else if (modo === 'mover') {
        if (!sentinelaEscolhida) { // primeiro clique: qual Sentinela; segundo: para onde
          sentinelaEscolhida = id;
          return atualizar();
        }
        R.moverSentinela(jogo, sentinelaEscolhida, id);
      }
      modo = null;
      sentinelaEscolhida = null;
    } else if (tipo === 'aresta') {
      if (jogo.fase === 'preparacao') {
        R.colocarRotaInicial(jogo, id, pecaInicial);
      } else if (modo === 'mover-nave') {
        if (!naveEscolhida) { // primeiro clique: qual Barco; segundo: para onde
          naveEscolhida = id;
          return atualizar();
        }
        R.moverBarco(jogo, naveEscolhida, id);
        modo = null;
        naveEscolhida = null;
      } else if (modo === 'rota' || modo === 'nave') {
        R.construirLigacao(jogo, id, modo);
        const eu = R.jogadorAtual(jogo);
        // Continua no mesmo modo enquanto der para pagar outra.
        if (jogo.fase !== 'acoes' || !R.podePagar(eu, R.custoLigacao(jogo, eu, modo))) modo = null;
      }
    } else if (tipo === 'setor') {
      if (jogo.fase === 'pulso') R.ativarSetor(jogo, Number(id));
      else R.moverTempestade(jogo, Number(id));
    }
    atualizar();
  }

  // ---------- dica ao passar o mouse no mapa ----------

  const etiquetaJogador = (j, texto) => `<span class="de" style="--cor:${j.cor}"><span class="bolinha"></span>${texto}</span>`;

  function textoDaDica(chave) {
    const [tipo, id] = chave.split(':');
    if (tipo === 'setor') {
      const s = jogo.setores[id];
      const produtor = s.tipo !== 'vazio';
      const quem = s.vertices.map(vid => jogo.vertices[vid]).filter(v => v.dono !== null)
        .map(v => etiquetaJogador(jogo.jogadores[v.dono], `${NOME_NIVEL[v.nivel]} de ${jogo.jogadores[v.dono].nome}`));
      return `<b>${R.NOMES_SETOR[s.tipo]}${s.numero ? ` · ${s.numero}` : ''}</b>
        <span>${produtor ? `Produz ${R.NOMES[s.tipo]} quando os dados somam ${s.numero} (${forca(s.numero)} em 36 rolagens).` : 'Não produz nada.'}</span>
        ${s.tipo === 'ouro' ? `<span>${R.TAXA_OURO} Ouro cobrem 1 recurso que faltar numa compra.</span>` : ''}
        ${s.ilhota ? '<span>Ilhota: ninguém começa a partida aqui.</span>' : ''}
        ${s.id === jogo.anomalia && produtor ? '<span class="aviso">O Ladrão está aqui: o setor não produz.</span>' : ''}
        ${quem.length ? `<div class="quem">${quem.join('')}</div>` : '<span class="fraco">Ninguém construiu aqui ainda.</span>'}`;
    }
    if (tipo === 'entreposto') {
      const e = jogo.entrepostos[id];
      const donos = [...new Set(e.vertices.map(vid => jogo.vertices[vid].dono).filter(d => d !== null))];
      const encomendas = jogo.contratos ? jogo.contratos.abertos.filter(c => c.entreposto === e.id).length : 0;
      return `<b>Entreposto ${R.letraEntreposto(e)} · ${R.NOMES[e.recurso]} 2:1</b>
        <span>Quem constrói num dos dois pontos ligados troca 2 ${R.NOMES[e.recurso]} por 1 recurso à escolha.</span>
        ${encomendas ? `<span>Tem ${plural(encomendas, 'contrato', 'contratos')} em aberto.</span>` : ''}
        ${donos.length ? `<div class="quem">${donos.map(d => etiquetaJogador(jogo.jogadores[d], jogo.jogadores[d].nome)).join('')}</div>` : '<span class="fraco">Ainda sem dono.</span>'}`;
    }
    const v = jogo.vertices[id];
    if (v.sentinela) {
      const s = v.sentinela;
      return `<b>Sentinela de ${jogo.jogadores[s.dono].nome} · nível ${s.nivel}</b>
        <span>${s.ativa ? `Ativa: soma ${s.nivel} à defesa contra o Bando.` : 'Inativa: não defende até ser ativada.'}</span>
        <span>Ocupa o ponto: ninguém funda Casa aqui, e ela barra as ligações dos rivais.</span>`;
    }
    if (v.dono === null) return '';
    const dono = jogo.jogadores[v.dono];
    const rende = Math.min(v.nivel, 2);
    const fontes = v.setores.map(sid => jogo.setores[sid]).filter(s => s.tipo !== 'vazio')
      .map(s => `${R.NOMES[s.tipo]} no ${s.numero}`);
    return `<b>${etiquetaJogador(dono, `${NOME_NIVEL[v.nivel]} de ${dono.nome}`)}</b>
      <span>Recebe ${rende} de cada: ${fontes.join(', ') || 'nada (só Deserto ao redor)'}.</span>
      ${v.entreposto ? `<span>Troca ${R.NOMES[v.entreposto]} a 2 por 1 (entreposto).</span>` : ''}
      ${v.nivel === 3 ? '<span>Bastião: o Bando não derruba.</span>' : ''}`;
  }

  function moverDica(evento) {
    const caixa = $('#dica-mapa');
    const el = jogo && evento.target.closest ? evento.target.closest('[data-dica]') : null;
    const texto = el ? textoDaDica(el.dataset.dica) : '';
    if (!texto) {
      caixa.classList.add('oculto');
      return;
    }
    caixa.innerHTML = texto;
    caixa.classList.remove('oculto');
    const palco = $('#palco').getBoundingClientRect();
    const x = Math.min(evento.clientX - palco.left + 18, palco.width - caixa.offsetWidth - 8);
    const y = Math.min(evento.clientY - palco.top + 18, palco.height - caixa.offsetHeight - 8);
    caixa.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
  }

  // ---------- narração: o que acabou de acontecer, por cima do mapa ----------

  function narrar() {
    const el = $('#narrador');
    const novas = jogo.diario.filter(e => e.n >= diarioVisto);
    diarioVisto = jogo.eventos;
    for (const e of novas.slice(-4)) {
      const fala = document.createElement('div');
      fala.className = 'fala';
      fala.style.setProperty('--cor', jogo.jogadores[e.autor].cor);
      fala.textContent = e.texto;
      fala.addEventListener('animationend', () => fala.remove());
      el.appendChild(fala);
    }
    while (el.children.length > 4) el.firstChild.remove();
  }

  // Faixa grande no meio do mapa quando a vez passa para alguém.
  function anunciarVez() {
    if (jogo.fase === 'preparacao' || jogo.fase === 'fim' || jogo.turno === turnoAnunciado) return;
    turnoAnunciado = jogo.turno;
    const j = R.jogadorAtual(jogo);
    const minha = !j.bot && !variosHumanos();
    $('#faixa').innerHTML = `<div class="faixa-vez${minha ? ' minha' : ''}" style="--cor:${j.cor}">${minha ? 'Sua vez' : `Vez de ${j.nome}`}</div>`;
  }

  // ---------- pedaços reaproveitados ----------

  const ficha = (recurso, quantidade, classe = '') =>
    `<span class="chip r-${recurso}${quantidade ? '' : ' zerado'}${classe}" title="${R.NOMES[recurso]}">${icone(recurso)}${quantidade}</span>`;

  const fichasDe = mao => R.TODOS.filter(r => mao[r]).map(r => ficha(r, mao[r])).join('');

  // Custo com destaque no que o jogador ainda não tem.
  const custoHtml = (custo, jogador) => R.RECURSOS.filter(r => custo[r]).map(r =>
    ficha(r, custo[r], jogador && jogador.recursos[r] < custo[r] ? ' falta' : '')).join('');

  function botoesRecurso(lista, acao, selecionado, habilitado, rotulo) {
    return lista.map(r => {
      const texto = rotulo ? rotulo(r) : '';
      const ativo = selecionado === r || (selecionado === true && texto);
      return `<button class="recurso r-${r}${ativo ? ' ativo' : ''}" data-acao="${acao}" data-valor="${r}"
        title="${R.NOMES[r]}" aria-label="${R.NOMES[r]}" ${habilitado(r) ? '' : 'disabled'}>${icone(r)}${
        texto ? `<small>${texto}</small>` : ''}</button>`;
    }).join('');
  }

  // O que falta para pagar um custo, em palavras.
  function oQueFalta(jogador, custo) {
    const faltas = R.RECURSOS.filter(r => jogador.recursos[r] < (custo[r] || 0))
      .map(r => `${custo[r] - jogador.recursos[r]} ${R.NOMES[r]}`);
    const cobre = R.coringas(jogador);
    return `falta ${faltas.join(' e ')}${cobre ? ` (seu Ouro cobre ${cobre})` : ''}`;
  }

  // ---------- barra de status ----------

  function desenharStatus() {
    const atual = R.jogadorAtual(jogo);
    const fim = jogo.fase === 'fim';
    const titulo = fim ? `${jogo.jogadores[jogo.vencedor].nome} venceu`
      : jogo.fase === 'preparacao' ? `Preparação · vez de ${atual.nome}`
      : `Turno ${jogo.turno} · vez de ${atual.nome}`;
    const cor = fim ? jogo.jogadores[jogo.vencedor].cor : atual.cor;

    // Em que passo do turno estamos.
    const passo = jogo.fase === 'preparacao' || fim ? 0
      : ['rolar', 'descartar', 'anomalia', 'roubar', 'escolher'].includes(jogo.fase) ? 1 : 2;
    const passos = jogo.fase === 'preparacao'
      ? '<ol class="passos"><li class="agora">Preparação: 2 Casas e 2 ligações cada um</li></ol>'
      : fim ? ''
      : `<ol class="passos">
          <li class="${passo === 1 ? 'agora' : 'feito'}">1 Rolar</li>
          <li class="${passo === 2 ? 'agora' : ''}">2 Construir e trocar</li>
          <li>3 Encerrar</li></ol>`;

    let dados = '';
    if (jogo.dados) {
      const chave = jogo.turno + ':' + jogo.dados.join(',');
      const novo = chave !== dadosMostrados;
      dadosMostrados = chave;
      // Com o módulo Bando, o primeiro dado é o "vermelho" (vale para os Sinais) e há um dado de evento.
      const evento = jogo.enxame && jogo.enxame.dado ? dadoEvento(jogo.enxame.dado) : '';
      dados = `<span class="dados${novo ? ' rolando' : ''}" style="--cor:${atual.cor}"><small>${atual.nome} tirou</small>${
        dado(jogo.dados[0], jogo.enxame ? ' vermelho' : '')}${dado(jogo.dados[1])}${evento}<b>${jogo.dados[0] + jogo.dados[1]}</b></span>`;
    }
    $('#dados-mesa').innerHTML = dados; // os dados ficam grandes, no canto do mapa
    let alerta = '';
    if (jogo.enxame) {
      const e = jogo.enxame;
      const ataque = R.forcaBando(jogo);
      const defesa = R.defesaTotal(jogo);
      const pontos = Array.from({ length: R.PASSOS_ENXAME }, (_, i) => `<i${i < e.passo ? ' class="cheio"' : ''}></i>`).join('');
      alerta = `<span class="alerta${ataque > defesa ? ' perigo' : ''}" title="O Bando ataca quando a trilha enche. Força do ataque = Cabeçotes e Bastiões no mapa. Defesa = Sentinelas ativas de todos os jogadores.">
        Bando ${pontos}<small>força ${ataque} · defesa ${defesa}</small></span>`;
    }
    // Ritmo dos bots: pausar para olhar com calma, ou mudar a velocidade.
    const ritmo = jogo.jogadores.some(j => j.bot) && !fim ? `
      <span class="ritmo" title="Ritmo das jogadas dos bots">
        ${velocidade === 'passo'
          ? `<button data-acao="passo" class="ativo" ${atual.bot ? '' : 'disabled'}>Próxima jogada ▶</button>`
          : `<button data-acao="pausa" class="${pausado ? 'ativo' : ''}">${pausado ? '▶ Continuar' : '❚❚ Pausar'}</button>`}
        <button data-acao="velocidade">Bots: ${NOME_VELOCIDADE[velocidade]}</button>
      </span>` : '';
    $('#status').innerHTML = `
      <span class="vez" style="--cor:${cor}"><span class="bolinha"></span>${titulo}</span>
      ${passos}
      ${jogo.fase === 'preparacao' || fim ? '' : `<ol class="ordem" title="Ordem dos turnos">${jogo.jogadores.map(j =>
        `<li class="${j.id === jogo.atual ? 'agora' : ''}" style="--cor:${j.cor}"><span class="bolinha"></span>${j.nome}</li>`).join('')}</ol>`}
      ${alerta}
      <span class="baralho" title="Cartas de ação que restam no baralho">baralho ${jogo.baralho.length}</span>
      ${ritmo}`;
  }

  // ---------- placar: todos os jogadores, sem revelar a mão de ninguém ----------

  // Deixa uma linha do diário curta: sem o nome de quem fez e sem os detalhes da rolagem.
  function resumir(texto, j) {
    let t = texto.startsWith(j.nome + ' ') ? texto.slice(j.nome.length + 1) : texto;
    const rolagem = t.match(/^tirou (\d+)/);
    if (rolagem) t = `tirou ${rolagem[1]}`;
    return (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\.$/, '');
  }

  // O que o jogador fez no turno dele mais recente.
  function feitosDe(j) {
    const meus = jogo.diario.filter(e => e.autor === j.id && e.turno > 0);
    if (!meus.length) return null;
    const turno = meus[meus.length - 1].turno;
    return { turno, itens: meus.filter(e => e.turno === turno).map(e => resumir(e.texto, j)).slice(-5) };
  }

  function desenharPlacar() {
    const fim = jogo.fase === 'fim';
    const producao = jogo.ultimaProducao && jogo.ultimaProducao.turno === jogo.turno && jogo.fase !== 'rolar' ? jogo.ultimaProducao.ganhos : null;
    $('#placar').innerHTML = jogo.jogadores.map(j => {
      const ativo = !fim && jogo.atual === j.id;
      const pecas = R.contarPecas(jogo, j.id);
      const selos = [];
      if (jogo.donoRede === j.id) selos.push('<span class="selo ouro" title="Maior Rede: +2 pontos">Rede +2</span>');
      if (j.pioneiro) selos.push(`<span class="selo ouro" title="Ilhas novas alcançadas">Pioneiro +${j.pioneiro * R.PONTOS_PIONEIRO}</span>`);
      if (j.defesas) selos.push(`<span class="selo ouro" title="Vezes em que foi quem mais defendeu contra o Bando">Defensor +${j.defesas * R.PONTOS_DEFENSOR}</span>`);
      if (j.pontosContratos) selos.push(`<span class="selo ouro" title="Pontos de contratos">Contratos +${j.pontosContratos}</span>`);
      j.tecnologias.forEach(t => selos.push(`<span class="selo" title="${R.TECNOLOGIAS[t].descricao}">${R.TECNOLOGIAS[t].nome}</span>`));
      const pontos = fim ? j.pontosTotais : j.pontos;
      const feitos = jogo.fase === 'preparacao' ? null : feitosDe(j);
      const recebeu = producao && R.totalRecursos(producao[j.id]) ? `<div class="pj-recebeu">recebeu ${fichasDe(producao[j.id])}</div>` : '';
      return `
        <article class="pj${ativo ? ' ativo' : ''}${jogo.vencedor === j.id ? ' vencedor' : ''}" style="--cor:${j.cor}">
          <div class="pj-topo">
            <span class="bolinha"></span><b>${j.nome}</b>${j.bot ? '<em>bot</em>' : ''}
            ${ativo ? `<span class="pj-vez">${j.bot && !pausado ? 'jogando' : 'na vez'}</span>` : ''}
            <span class="pontos" title="Pontos visíveis">${pontos}<small>/${R.PONTOS_VITORIA}</small></span>
          </div>
          <div class="pj-barra"><i style="width:${Math.min(100, pontos / R.PONTOS_VITORIA * 100)}%"></i></div>
          <div class="pj-mao">
            <span title="Recursos na mão (você não vê quais)"><i class="verso"></i>${R.totalRecursos(j.recursos)} recursos</span>
            <span title="Cartas de ação na mão"><i class="verso carta"></i>${j.cartas.length} cartas</span>
          </div>
          <div class="pj-nums">
            <span title="Casas · Cabeçotes · Bastiões no mapa">${pecas.postos} Ca · ${pecas.cidadelas} Cb${pecas.bastioes ? ` · ${pecas.bastioes} B` : ''}</span>
            <span title="Maior caminho contínuo de Rotas e Barcos (ramificações não contam)">rede ${j.maiorRede}</span>
            ${jogo.enxame ? `<span title="Força das Sentinelas ativas deste jogador">defesa ${R.contribuicao(jogo, j.id)}</span>` : ''}
          </div>
          ${selos.length ? `<div class="pj-selos">${selos.join('')}</div>` : ''}
          ${recebeu}
          ${feitos ? `<div class="pj-feitos"><small>${ativo ? 'Neste turno' : `No turno ${feitos.turno}`}</small>
            <ol>${feitos.itens.map(t => `<li>${t}</li>`).join('')}</ol></div>` : ''}
        </article>`;
    }).join('');
  }

  // ---------- a sua mão ----------

  function desenharMao() {
    const j = jogadorEmFoco();
    const atual = R.jogadorAtual(jogo);
    const minhaVez = vezDoFoco();

    let botao;
    if (jogo.fase === 'fim') botao = '<button class="primario" data-acao="nova">Nova partida</button>';
    else if (!minhaVez && atual.bot && velocidade === 'passo') botao = `<button class="primario" data-acao="passo">Próxima jogada de ${atual.nome} ▶</button>`;
    else if (!minhaVez) botao = `<button class="primario" disabled>Vez de ${atual.nome}…</button>`;
    else if (jogo.fase === 'rolar') botao = '<button class="primario" data-acao="rolar">Rolar os dados</button>';
    else if (jogo.fase === 'acoes') botao = '<button class="primario" data-acao="encerrar">Encerrar turno</button>';
    else if (['preparacao', 'anomalia', 'pulso'].includes(jogo.fase)) botao = '<button class="primario" disabled>Escolha no mapa</button>';
    else botao = '<button class="primario" disabled>Escolha no painel</button>';

    if (!maoVisivel()) {
      $('#mao').innerHTML = `<div class="mao-escondida">Mãos escondidas enquanto não é a vez de um jogador humano.</div>${botao}`;
      return;
    }

    const recursos = R.TODOS.map(r => `
      <div class="carta-recurso r-${r}${j.recursos[r] ? '' : ' zerado'}" title="${R.NOMES[r]}${r === 'ouro' ? ` — ${R.TAXA_OURO} Ouro cobrem 1 recurso que faltar numa compra` : ''}">
        <i class="arte" style="background-image:url('${PINTURA[r]}')"></i><b>${j.recursos[r]}</b><span>${icone(r)}${R.NOMES[r]}</span>
      </div>`).join('');

    const cartas = j.cartas.map((c, i) => {
      const info = R.CARTAS[c.tipo];
      if (info.passiva) {
        return `<div class="carta-acao passiva"><b>${info.nome}</b><span>${info.descricao}</span><small>+1 ponto</small></div>`;
      }
      const pode = minhaVez && R.cartaJogavel(jogo, i);
      const nota = c.turno === jogo.turno ? 'só no próximo turno'
        : pode ? 'clique para jogar'
        : jogo.cartaJogada && minhaVez ? 'já jogou uma neste turno' : 'agora não';
      return `<button class="carta-acao" data-acao="carta" data-valor="${i}" ${pode ? '' : 'disabled'}>
        <b>${info.nome}</b><span>${info.descricao}</span><small>${nota}</small></button>`;
    }).join('');

    $('#mao').innerHTML = `
      <div class="mao-dono" style="--cor:${j.cor}">
        <span class="bolinha"></span><b>Mão de ${j.nome}</b>
        <small>${plural(j.pontosTotais, 'ponto', 'pontos')} · ${plural(R.totalRecursos(j.recursos), 'recurso', 'recursos')}</small>
      </div>
      <div class="mao-recursos">${recursos}</div>
      <div class="mao-cartas">${cartas || '<span class="sem-cartas">sem cartas de ação</span>'}</div>
      ${botao}`;
  }

  // ---------- painel: o que fazer agora ----------

  // Proposta de troca em aberto: mostra a resposta de cada rival.
  // Humanos respondem aqui mesmo (o jogo é no mesmo computador).
  function painelDaProposta() {
    const p = jogo.proposta;
    const autor = jogo.jogadores[p.de];
    const linhas = jogo.jogadores.filter(j => j.id !== p.de).map(j => {
      const resposta = p.respostas[j.id];
      let estado;
      if (resposta === true) {
        estado = autor.bot ? '<span class="sim">aceitou</span>'
          : `<button data-acao="fechar-troca" data-valor="${j.id}">Fechar com ${j.nome}</button>`;
      } else if (resposta === false) {
        estado = '<span class="nao">não aceitou</span>';
      } else {
        estado = `<button data-acao="responder" data-jogador="${j.id}" data-valor="sim">Aceitar</button>
          <button data-acao="responder" data-jogador="${j.id}" data-valor="nao">Recusar</button>`;
      }
      return `<li style="--cor:${j.cor}"><span class="bolinha"></span><b>${j.nome}</b>${estado}</li>`;
    }).join('');
    return `
      <p class="dica-agora">${autor.nome} propõe uma troca</p>
      <div class="proposta">
        <div><span>dá</span>${fichasDe(p.oferta)}</div>
        <div><span>quer</span>${fichasDe(p.pedido)}</div>
      </div>
      <ul class="respostas">${linhas}</ul>
      ${autor.bot ? '' : '<button data-acao="cancelar-troca">Cancelar proposta</button>'}`;
  }

  // Depois de um 7: quem tem recursos demais escolhe o que descartar, mesmo fora da sua vez.
  function painelDoDescarte() {
    const quem = humanoAgindo();
    if (quem === null) return '<p class="dica-agora espera">Saiu 7: os outros jogadores estão descartando.</p>';
    const j = jogo.jogadores[quem];
    if (!maoVisivel()) return `<p class="dica-agora espera">Saiu 7: ${j.nome} precisa descartar.</p>`;
    const deve = jogo.descartes[quem];
    const marcados = R.TODOS.reduce((s, r) => s + (descarte[r] || 0), 0);
    return `
      <p class="dica-agora">Saiu 7. ${variosHumanos() ? `${j.nome} tem` : 'Você tem'} ${R.totalRecursos(j.recursos)} recursos, mais do que ${R.LIMITE_MAO}: descarte ${deve}.</p>
      <div class="linha-recursos">${botoesRecurso(R.TODOS, 'descarte-mais', true,
        r => marcados < deve && j.recursos[r] > (descarte[r] || 0), r => descarte[r] || '')}</div>
      <div class="dupla">
        <button data-acao="descarte-ok" ${marcados === deve ? '' : 'disabled'}>Descartar ${marcados} de ${deve}</button>
        <button data-acao="descarte-limpar" ${marcados ? '' : 'disabled'}>Limpar</button>
      </div>`;
  }

  const DICA_PLANEJAR = 'Clique num lugar destacado para deixar uma marca; clique de novo para tirar. Nada é gasto agora: você constrói na sua vez, com um clique na marca.';

  function oQueFazerAgora() {
    if (jogo.fase === 'fim') return `<p class="dica-agora">${jogo.jogadores[jogo.vencedor].nome} venceu a partida.</p>`;
    if (jogo.fase === 'troca') return painelDaProposta();
    if (jogo.fase === 'descartar') return painelDoDescarte();
    const atual = R.jogadorAtual(jogo);
    if (atual.bot) {
      if (planejando()) return `<p class="dica-agora no-mapa">Planejando ${NOME_MODO[modo]} enquanto ${atual.nome} joga. ${DICA_PLANEJAR}</p>`;
      const convite = podePlanejar() ? ' Enquanto isso, clique numa ação abaixo para ver onde você poderia construir e marcar os seus planos.' : '';
      return `<p class="dica-agora espera">${atual.nome} está jogando${pausado ? ' (em pausa)' : ''}.${convite}</p>`;
    }
    if (!maoVisivel()) return `<p class="dica-agora espera">Vez de ${atual.nome}.</p>`;
    switch (jogo.fase) {
      case 'preparacao': {
        if (jogo.etapa === 'posto') {
          return '<p class="dica-agora">Clique num ponto destacado do mapa para fundar uma Casa. Ele precisa ficar a pelo menos dois pontos de qualquer outra construção, e não pode ser numa ilhota.</p>';
        }
        const naves = R.arestasIniciais(jogo, 'nave').length > 0;
        return `<p class="dica-agora">Agora ligue a Casa: clique numa aresta destacada.</p>
          ${naves ? `<p class="explica">Esta Casa está na costa: a ligação pode ser uma Rota (por terra) ou um Barco (pelo mar).</p>
          <div class="dupla">
            <button class="${pecaInicial === 'rota' ? 'ativo' : ''}" data-acao="peca-inicial" data-valor="rota">Rota</button>
            <button class="${pecaInicial === 'nave' ? 'ativo' : ''}" data-acao="peca-inicial" data-valor="nave">Barco</button>
          </div>` : ''}`;
      }
      case 'rolar':
        return `<p class="dica-agora">Role os dados para começar o turno.${planejando() ? ` Você está planejando ${NOME_MODO[modo]}.` : ''}</p>`;
      case 'anomalia':
        return `<p class="dica-agora">Clique no setor para onde o Ladrão vai${jogo.semRoubo ? ' (sem roubo)'
          : '. Ele para de produzir e você rouba 1 recurso de quem tem construção lá'}.</p>`;
      case 'pulso':
        return '<p class="dica-agora">Safra Extra: clique no setor que vai produzir agora.</p>';
      case 'roubar':
        return '<p class="dica-agora">De quem você rouba 1 recurso?</p>' + jogo.alvosRoubo.map(id =>
          `<button class="acao pode" data-acao="roubar" data-valor="${id}"><span class="nome"><b>${jogo.jogadores[id].nome}</b></span>
            <span class="estado">${plural(R.totalRecursos(jogo.jogadores[id].recursos), 'recurso', 'recursos')} na mão</span></button>`).join('');
      case 'escolher':
        return `<p class="dica-agora">Escolha ${plural(jogo.escolhasPendentes, 'recurso', 'recursos')}.</p>
          <div class="linha-recursos">${botoesRecurso(R.RECURSOS, 'escolher', null, () => true)}</div>`;
      default: {
        const dica = modo === 'rota' ? 'Clique numa aresta destacada para abrir a Rota.'
          : modo === 'nave' ? 'Clique numa aresta destacada para lançar o Barco.'
          : modo === 'mover-nave' ? (naveEscolhida
            ? 'Agora clique na aresta destacada para onde o Barco vai.'
            : 'Clique no Barco destacado que vai mudar de lugar (só o da ponta de uma rota aberta).')
          : modo === 'posto' ? 'Clique num ponto destacado para fundar a Casa.'
          : modo === 'cidadela' ? 'Clique numa das suas Casas para erguer o Cabeçote.'
          : modo === 'bastiao' ? 'Clique num dos seus Cabeçotes para fortificar.'
          : modo === 'sentinela' ? 'Clique num ponto destacado da sua rede para postar a Sentinela. Ela entra inativa.'
          : modo === 'ativar' ? 'Clique numa Sentinela sua inativa (só o contorno) para ativá-la.'
          : modo === 'promover' ? 'Clique na Sentinela que vai subir de nível.'
          : modo === 'expulsar' ? 'Clique na Sentinela que vai expulsar o Ladrão. Depois, escolha o novo setor.'
          : modo === 'mover' ? (sentinelaEscolhida
            ? 'Agora clique no destino: um ponto vazio da sua rede ou uma Sentinela rival mais fraca.'
            : 'Clique na Sentinela que vai se mover.')
          : 'Construa, troque ou jogue uma carta quantas vezes quiser. Depois, encerre o turno.';
        return `<p class="dica-agora${modo ? ' no-mapa' : ''}">${dica}</p>`;
      }
    }
  }

  // Na sua vez: o que cada rival fez desde que você encerrou a anterior, uma linha por turno.
  function resumoDaEspera(eu) {
    if (!vezDoFoco() || jogo.fase === 'preparacao') return '';
    const desde = marcos[eu.id] || 0;
    const turnos = [];
    for (const e of jogo.diario) {
      if (e.n < desde || e.turno < 1 || e.autor === eu.id) continue;
      let ultimo = turnos[turnos.length - 1];
      if (!ultimo || ultimo.turno !== e.turno) turnos.push(ultimo = { turno: e.turno, autor: jogo.jogadores[e.autor], itens: [] });
      ultimo.itens.push(resumir(e.texto, ultimo.autor));
    }
    if (!turnos.length) return '';
    return `
      <section class="resumo">
        <h3>Enquanto você esperava <small>os anéis no mapa mostram onde</small></h3>
        <ol>${turnos.slice(-6).map(t => `<li style="--cor:${t.autor.cor}">
          <b><span class="bolinha"></span>${t.autor.nome}</b><span>${t.itens.join(' · ')}</span></li>`).join('')}</ol>
      </section>`;
  }

  // Os planos marcados: quanto custam juntos e, na sua vez, um botão para fazer cada um.
  function caixaDePlanos(eu) {
    const meus = maoVisivel() ? planosDe(eu) : [];
    if (!meus.length) return '';
    const total = {};
    const itens = meus.map(p => {
      const custo = custoDaPeca(eu, p.modo);
      for (const r of R.RECURSOS) total[r] = (total[r] || 0) + (custo[r] || 0);
      return `<li>
        <b>${NOME_MODO[p.modo]}</b><span class="custo">${custoHtml(custo, eu)}</span>
        ${emAcao() ? `<button data-acao="plano-fazer" data-valor="${chavePlano(p)}" ${R.podePagar(eu, custo) ? '' : 'disabled'}>Fazer</button>` : ''}
        <button class="tirar" data-acao="plano-tirar" data-valor="${chavePlano(p)}" title="Tirar esta marca" aria-label="Tirar esta marca">×</button>
      </li>`;
    }).join('');
    return `
      <section class="planos">
        <h3>Seus planos <small>${plural(meus.length, 'marca', 'marcas')} no mapa</small></h3>
        <ul>${itens}</ul>
        <p class="total">Tudo junto: <span class="custo">${custoHtml(total, eu)}</span>
          <small>${R.podePagar(eu, total) ? 'você já consegue pagar tudo' : oQueFalta(eu, total)}</small></p>
        <button data-acao="plano-limpar">Tirar todas as marcas</button>
      </section>`;
  }

  // ---------- painel: tudo o que você pode fazer ----------

  // Uma linha de ação: sempre visível, com o custo e, quando não dá, o porquê.
  // Fora da vez, as ações de construir continuam clicáveis para planejar no mapa.
  function linhaAcao(eu, { nome, nota, acao, valor, custo, temOnde, semLugar, gratis }) {
    const minhaVez = vezDoFoco();
    const pago = gratis ? 'dá para fazer' : 'dá para pagar';
    let motivo = '';
    if (jogo.fase === 'fim') motivo = 'partida encerrada';
    else if (!maoVisivel()) motivo = 'aguarde a sua vez';
    else if (jogo.fase === 'preparacao') motivo = 'disponível depois da preparação';
    else if (!temOnde) motivo = semLugar;
    else if (!R.podePagar(eu, custo)) motivo = oQueFalta(eu, custo);
    else if (!minhaVez) motivo = `${pago} · aguarde a sua vez`;
    else if (jogo.fase === 'rolar') motivo = `${pago} · role os dados primeiro`;
    else if (jogo.fase !== 'acoes') motivo = 'termine a escolha em andamento';
    const pode = !motivo;
    const planeja = !pode && acao === 'modo' && PLANEJAVEIS.includes(valor) && podePlanejar() && temOnde;
    const quase = !pode && motivo.startsWith('dá para');
    const usaOuro = pode && R.faltaPara(eu, custo) > 0;
    const ativo = modo && modo === valor;
    const estado = ativo ? (planeja ? 'marque no mapa' : 'escolha no mapa') : pode ? `disponível${usaOuro ? ' · usa Ouro' : ''}` : motivo;
    const preco = gratis ? '<span class="gratis">grátis</span>' : custoHtml(custo, maoVisivel() ? eu : null);
    return `
      <button class="acao${ativo ? ' ativo' : ''}${pode ? ' pode' : ''}${quase ? ' quase' : ''}${planeja ? ' planeja' : ''}" data-acao="${acao}" data-valor="${valor || ''}" ${pode || planeja ? '' : 'disabled'}>
        <span class="nome"><b>${nome}</b>${nota ? ` <small>${nota}</small>` : ''}</span>
        <span class="custo">${preco}</span>
        <span class="estado">${estado}${planeja && !ativo ? '<em>planejar no mapa</em>' : ''}</span>
      </button>`;
  }

  function abaConstruir(eu) {
    const id = eu.id;
    const gratis = jogo.rotasGratis > 0 && vezDoFoco();
    const pecas = R.contarPecas(jogo, id);
    const lugarLigacao = peca => (pecas[peca === 'nave' ? 'naves' : 'rotas'] >= R.LIMITES[peca === 'nave' ? 'naves' : 'rotas']
      ? 'você já usou todas as peças'
      : peca === 'nave' ? 'precisa sair de uma construção sua na costa ou de outro Barco seu'
      : 'precisa encostar numa construção ou Rota sua');
    const linhas = [
      linhaAcao(eu, { nome: 'Rota', nota: 'por terra', acao: 'modo', valor: 'rota', gratis,
        custo: custoDaPeca(eu, 'rota'), temOnde: R.arestasParaLigacao(jogo, id, 'rota').length > 0, semLugar: lugarLigacao('rota') }),
      linhaAcao(eu, { nome: 'Barco', nota: 'pelo mar', acao: 'modo', valor: 'nave', gratis,
        custo: custoDaPeca(eu, 'nave'), temOnde: R.arestasParaLigacao(jogo, id, 'nave').length > 0, semLugar: lugarLigacao('nave') }),
      linhaAcao(eu, { nome: 'Mover Barco', nota: 'uma por turno', acao: 'modo', valor: 'mover-nave', custo: {}, gratis: true,
        temOnde: R.navesParaMover(jogo, id).length > 0 && !(vezDoFoco() && jogo.naveMovida),
        semLugar: vezDoFoco() && jogo.naveMovida ? 'você já moveu um Barco neste turno'
          : !pecas.naves ? 'você ainda não tem Barcos'
          : 'só sai o Barco da ponta de uma rota aberta, que não foi lançado neste turno e tem outro lugar para ir' }),
      linhaAcao(eu, { nome: 'Casa', nota: '1 ponto', acao: 'modo', valor: 'posto', custo: R.CUSTOS.posto,
        temOnde: R.verticesParaPosto(jogo, id).length > 0,
        semLugar: pecas.postos >= R.LIMITES.postos ? 'você já usou todas as Casas' : 'leve uma Rota ou um Barco até um ponto livre, a dois pontos de outra construção' }),
      linhaAcao(eu, { nome: 'Cabeçote', nota: '2 pontos · produz em dobro', acao: 'modo', valor: 'cidadela', custo: R.CUSTOS.cidadela,
        temOnde: R.postosParaEvoluir(jogo, id).length > 0,
        semLugar: pecas.cidadelas >= R.LIMITES.cidadelas ? 'você já usou todos os Cabeçotes' : 'você precisa de uma Casa para evoluir' }),
      linhaAcao(eu, { nome: 'Carta de ação', nota: `${jogo.baralho.length} no baralho`, acao: 'comprar-carta', custo: R.CUSTOS.carta,
        temOnde: jogo.baralho.length > 0, semLugar: 'o baralho acabou' }),
    ];
    return linhas.join('') + `
      <p class="explica">Peças restantes: ${R.LIMITES.rotas - pecas.rotas} Rotas · ${R.LIMITES.naves - pecas.naves} Barcos ·
        ${R.LIMITES.postos - pecas.postos} Casas · ${R.LIMITES.cidadelas - pecas.cidadelas} Cabeçotes</p>
      ${jogo.enxame ? '<p class="explica">Sentinelas e Bastiões ficam na aba Defesa. Uma Sentinela ocupa o ponto: ali ninguém funda Casa, e a de um rival barra as suas ligações.</p>' : ''}`;
  }

  // Como terminaria o ataque se ele acontecesse agora, em palavras.
  function previsaoDoAtaque() {
    const ataque = R.forcaBando(jogo);
    const partes = jogo.jogadores.map(j => R.contribuicao(jogo, j.id));
    const defesa = partes.reduce((a, b) => a + b, 0);
    if (!ataque) return 'Sem Cabeçotes no mapa, o Bando não tem o que atacar.';
    if (defesa >= ataque) {
      const lideres = jogo.jogadores.filter(j => partes[j.id] === Math.max(...partes));
      return lideres.length === 1
        ? `Se o ataque fosse agora, a defesa venceria e ${lideres[0].nome} ganharia ${R.PONTOS_DEFENSOR} ponto de Defensor.`
        : `Se o ataque fosse agora, a defesa venceria; ${lideres.map(j => j.nome).join(' e ')} empatariam e comprariam 1 carta cada.`;
    }
    const expostos = jogo.jogadores.filter(j => Object.values(jogo.vertices).some(v => v.dono === j.id && v.nivel === 2));
    const menor = Math.min(...expostos.map(j => partes[j.id]));
    const vitimas = expostos.filter(j => partes[j.id] === menor).map(j => j.nome);
    return vitimas.length
      ? `Se o ataque fosse agora, o Bando venceria e ${vitimas.join(' e ')} ${vitimas.length > 1 ? 'perderiam' : 'perderia'} um Cabeçote.`
      : 'Se o ataque fosse agora, o Bando venceria, mas só há Bastiões: nada cairia.';
  }

  // Resumo do último ataque, para quem não viu acontecer.
  function ultimoAtaque() {
    const u = jogo.enxame && jogo.enxame.ultimo;
    if (!u || !u.forca) return '';
    const nomes = ids => ids.map(id => jogo.jogadores[id].nome).join(' e ');
    const desfecho = !u.venceu
      ? (u.perdas.length ? `${nomes(u.perdas.map(p => p.jogador))} ${u.perdas.length > 1 ? 'perderam' : 'perdeu'} um Cabeçote` : 'nada caiu')
      : u.defensor !== null ? `${jogo.jogadores[u.defensor].nome} foi o Defensor`
      : 'empate na defesa';
    return `Último ataque (turno ${u.turno}): ${u.venceu ? 'repelido' : 'o Bando venceu'}, defesa ${u.defesa} contra força ${u.forca} · ${desfecho}.`;
  }

  function abaDefesa(eu) {
    const id = eu.id;
    const e = jogo.enxame;
    const ataque = R.forcaBando(jogo);
    const defesa = R.defesaTotal(jogo);
    const restam = R.PASSOS_ENXAME - e.passo;
    const minhas = R.sentinelasDe(jogo, id);
    const pecas = R.contarPecas(jogo, id);
    const escudos = R.temTecnologia(eu, 'escudos');
    const semSentinela = 'recrute uma Sentinela primeiro';
    const promoviveis = R.sentinelasParaPromover(jogo, id);
    const motivoPromover = !minhas.length ? semSentinela
      : minhas.some(v => v.sentinela.promovida === jogo.turno && v.sentinela.nivel < R.NIVEL_MAXIMO) ? 'cada Sentinela sobe 1 nível por turno'
      : !escudos && minhas.some(v => v.sentinela.nivel === R.NIVEL_MAXIMO - 1) ? 'o nível 3 exige a tecnologia Abrigos'
      : 'já estão no nível máximo';
    const partes = jogo.jogadores.map(j =>
      `<span style="--cor:${j.cor}"><span class="bolinha"></span>${j.nome} ${R.contribuicao(jogo, j.id)}</span>`).join('');
    const sinais = Object.values(R.SINAIS).map(s =>
      `<li class="${R.temTecnologia(eu, s.tecnologia) ? 'tem' : ''}"><b>${s.nome}</b> ${s.premio} · exige ${R.TECNOLOGIAS[s.tecnologia].nome}${
        R.temTecnologia(eu, s.tecnologia) ? ' (você tem)' : ''}</li>`).join('');

    return `
      <div class="cerco${ataque > defesa ? ' perigo' : ''}">
        <b>${restam === 1 ? 'O Bando ataca no próximo avanço' : `O Bando ataca em ${restam} avanços`}</b>
        <span>Força do ataque <b>${ataque}</b> <small>Cabeçotes e Bastiões no mapa</small></span>
        <span>Defesa <b>${defesa}</b> <small>Sentinelas ativas de todos</small></span>
        <div class="partes">${partes}</div>
        <p>${previsaoDoAtaque()}</p>
        ${ultimoAtaque() ? `<p class="passado">${ultimoAtaque()}</p>` : ''}
      </div>
      ${linhaAcao(eu, { nome: 'Recrutar Sentinela', nota: `${minhas.length}/${R.LIMITES.sentinelas} · entra inativa`, acao: 'modo', valor: 'sentinela',
        custo: R.CUSTOS.sentinela, temOnde: R.verticesParaSentinela(jogo, id).length > 0,
        semLugar: minhas.length >= R.LIMITES.sentinelas ? 'você já tem todas as Sentinelas' : 'precisa de um ponto vazio encostado numa Rota ou num Barco seu' })}
      ${linhaAcao(eu, { nome: 'Ativar', nota: 'só a ativa defende', acao: 'modo', valor: 'ativar', custo: R.CUSTOS.ativar,
        temOnde: R.sentinelasParaAtivar(jogo, id).length > 0, semLugar: minhas.length ? 'as suas Sentinelas já estão ativas' : semSentinela })}
      ${linhaAcao(eu, { nome: 'Promover', nota: '+1 de força', acao: 'modo', valor: 'promover', custo: R.CUSTOS.promover,
        temOnde: promoviveis.length > 0, semLugar: motivoPromover })}
      ${linhaAcao(eu, { nome: 'Mover', nota: 'desativa a Sentinela', acao: 'modo', valor: 'mover', custo: {}, gratis: true,
        temOnde: R.sentinelasParaMover(jogo, id).length > 0,
        semLugar: minhas.length ? 'só anda a Sentinela que já estava ativa antes deste turno, e para um ponto da sua rede' : semSentinela })}
      ${linhaAcao(eu, { nome: 'Expulsar o Ladrão', nota: 'desativa a Sentinela', acao: 'modo', valor: 'expulsar', custo: {}, gratis: true,
        temOnde: R.sentinelasParaExpulsar(jogo, id).length > 0,
        semLugar: minhas.length ? 'precisa de uma Sentinela já ativa encostada no setor do Ladrão' : semSentinela })}
      ${linhaAcao(eu, { nome: 'Bastião', nota: '3 pontos · o Bando não derruba', acao: 'modo', valor: 'bastiao', custo: R.CUSTOS.bastiao,
        temOnde: R.cidadelasParaFortificar(jogo, id).length > 0,
        semLugar: pecas.bastioes >= R.LIMITES.bastioes ? 'você já usou todos os Bastiões' : 'você precisa de um Cabeçote para fortificar' })}
      <h3>Como funciona</h3>
      <ul class="regras-defesa">
        <li>A cada rolagem, o dado de evento tem 3 faces que aproximam o Bando e 3 Sinais.</li>
        <li>Defesa maior ou igual à força: quem mais contribuiu ganha ${R.PONTOS_DEFENSOR} ponto. Em empate, 1 carta para cada.</li>
        <li>Defesa menor: quem menos contribuiu, entre os que têm Cabeçote, perde um (o que menos produz).</li>
        <li>Depois de cada ataque, todas as Sentinelas ficam inativas.</li>
      </ul>
      <h3>Sinais <small>vale se o dado vermelho ≤ seus Cabeçotes + 1</small></h3>
      <ul class="regras-defesa sinais">${sinais}</ul>`;
  }

  function abaPesquisa(eu) {
    return Object.entries(R.TECNOLOGIAS).map(([chave, t]) => {
      if (R.temTecnologia(eu, chave)) {
        return `<div class="acao feita"><span class="nome"><b>${t.nome}</b> <small>pesquisada</small></span><span class="estado">${t.descricao}</span></div>`;
      }
      return linhaAcao(eu, { nome: t.nome, nota: '1 ponto', acao: 'pesquisar', valor: chave, custo: t.custo, temOnde: true })
        .replace('</button>', `<span class="descricao">${t.descricao}</span></button>`);
    }).join('');
  }

  // Trocas: dá para montar a troca com calma fora da vez; ela só é feita na sua vez.
  function abaComercio(eu) {
    const minhaVez = emAcao();
    const mexe = podePensar();
    const visivel = maoVisivel();
    const taxa = r => R.taxaBanco(jogo, eu, r);
    const podeDar = r => mexe && eu.recursos[r] >= taxa(r);
    const temOferta = Object.keys(oferta.dar).length && Object.keys(oferta.pedir).length;
    const escolhida = troca.dar && troca.receber && podeDar(troca.dar);

    let contratos = '';
    if (jogo.contratos) {
      const itens = jogo.contratos.abertos.map(c => {
        const destino = jogo.entrepostos[c.entreposto];
        const letra = R.letraEntreposto(destino);
        const chego = R.alcancaEntreposto(jogo, eu.id, destino);
        const tenho = visivel && R.podePagar(eu, c.pedido);
        const pode = minhaVez && chego && tenho && !jogo.contratos.entregouNoTurno;
        const motivo = !visivel ? ''
          : !chego ? `você não chega ao Entreposto ${letra}`
          : !tenho ? oQueFalta(eu, c.pedido)
          : jogo.contratos.entregouNoTurno && minhaVez ? 'uma entrega por turno'
          : !minhaVez ? 'dá para entregar · aguarde a sua vez' : 'disponível';
        return `
          <li class="contrato r-${destino.recurso}">
            <div class="destino" title="Entreposto ${letra} (${R.NOMES[destino.recurso]})">${icone(destino.recurso)}<b>${letra}</b></div>
            <div class="carga"><span>${custoHtml(c.pedido, visivel ? eu : null)}</span>
              <small>${motivo ? motivo + ' · ' : ''}vence em ${plural(c.prazo, 'rodada', 'rodadas')}</small></div>
            <div class="premio">${c.premio.pontos ? `<b>+${c.premio.pontos} pt</b> ` : ''}${ficha('ouro', c.premio.ouro)}</div>
            <button data-acao="entregar" data-valor="${c.id}" ${pode ? '' : 'disabled'}>Entregar</button>
          </li>`;
      }).join('');
      contratos = `<h3>Contratos <small>leve a carga ao entreposto</small></h3><ul class="contratos">${itens}</ul>`;
    }

    return `
      <h3>Banco <small>o número é quantos você entrega por 1</small></h3>
      <div class="banco">
        <div><span>Dar</span>${botoesRecurso(R.RECURSOS, 'dar', troca.dar, podeDar, taxa)}</div>
        <div><span>Receber</span>${botoesRecurso(R.RECURSOS, 'receber', troca.receber, r => mexe && r !== troca.dar)}</div>
        <button data-acao="trocar" ${minhaVez && escolhida ? '' : 'disabled'}>${
          troca.dar && troca.receber
            ? `Trocar ${taxa(troca.dar)} ${R.NOMES[troca.dar]} por 1 ${R.NOMES[troca.receber]}${minhaVez ? '' : ' · na sua vez'}`
            : 'Escolha o que dar e o que receber'}</button>
      </div>
      <h3>Jogadores <small>clique para somar</small></h3>
      <div class="banco">
        <div><span>Você dá</span>${botoesRecurso(R.TODOS, 'oferta-dar', true,
          r => mexe && eu.recursos[r] > (oferta.dar[r] || 0) && !oferta.pedir[r], r => oferta.dar[r] || '')}</div>
        <div><span>Você pede</span>${botoesRecurso(R.TODOS, 'oferta-pedir', true,
          r => mexe && !oferta.dar[r] && (oferta.pedir[r] || 0) < 5, r => oferta.pedir[r] || '')}</div>
        <div class="dupla">
          <button data-acao="propor" ${minhaVez && temOferta ? '' : 'disabled'}>Propor troca${temOferta && !minhaVez ? ' · na sua vez' : ''}</button>
          <button data-acao="oferta-limpar" ${Object.keys(oferta.dar).length || Object.keys(oferta.pedir).length ? '' : 'disabled'}>Limpar</button>
        </div>
      </div>
      ${minhaVez ? '' : '<p class="explica">Monte a troca agora, com calma. Ela só é feita na sua vez, depois de rolar os dados.</p>'}
      ${contratos}`;
  }

  function abaRegistro() {
    return `<ol class="registro">${jogo.diario.slice(-60).reverse().map(e =>
      `<li style="--cor:${jogo.jogadores[e.autor].cor}"><span class="bolinha"></span>${e.texto}</li>`).join('')}</ol>`;
  }

  function desenharPainel() {
    const eu = jogadorEmFoco();
    const abas = [['construir', 'Construir'], ['comercio', 'Comércio'], ['pesquisa', 'Pesquisa'], ['registro', 'Registro']];
    if (jogo.enxame) abas.splice(1, 0, ['defesa', 'Defesa']);
    // Aviso do ataque: fica à vista por uma rodada inteira, para ninguém perder o que houve.
    const u = jogo.enxame && jogo.enxame.ultimo;
    const aviso = u && u.forca && jogo.turno - u.turno < jogo.jogadores.length
      ? `<p class="aviso-ataque${u.venceu ? ' bom' : ''}">${ultimoAtaque()}</p>` : '';
    const corpo = aba === 'defesa' && jogo.enxame ? abaDefesa(eu)
      : aba === 'comercio' ? abaComercio(eu)
      : aba === 'pesquisa' ? abaPesquisa(eu)
      : aba === 'registro' ? abaRegistro() : abaConstruir(eu);
    $('#painel').innerHTML = `
      <section class="agora">
        <h3>Agora</h3>
        ${aviso}
        ${avisoPlano ? `<p class="aviso-ataque">${avisoPlano}</p>` : ''}
        ${oQueFazerAgora()}
      </section>
      ${resumoDaEspera(eu)}
      ${caixaDePlanos(eu)}
      <section class="podes">
        <h3>O que você pode fazer</h3>
        <nav class="abas">${abas.map(([chave, nome]) =>
          `<button class="${aba === chave ? 'ativo' : ''}" data-acao="aba" data-valor="${chave}">${nome}</button>`).join('')}</nav>
        <div class="corpo-aba">${corpo}</div>
      </section>`;
  }

  // ---------- telas sobrepostas ----------

  // Com vários humanos no mesmo computador: confirma quem está com o dispositivo antes de mostrar a mão.
  function desenharPassagem() {
    const el = $('#passar');
    const quem = humanoAgindo();
    if (quem === null || !variosHumanos() || reveladoPara === quem) {
      el.classList.add('oculto');
      return;
    }
    const j = jogo.jogadores[quem];
    el.innerHTML = `
      <div class="cartao-fim" role="dialog" aria-label="Passar a vez" style="--cor:${j.cor}">
        <p class="sobretitulo">Mão escondida</p>
        <h2>Vez de ${j.nome}</h2>
        <p class="explica">Passe o dispositivo para ${j.nome}. A mão só aparece depois do clique.</p>
        <button class="primario" data-acao="revelar">Sou ${j.nome}, mostrar minha mão</button>
      </div>`;
    el.classList.remove('oculto');
  }

  function desenharFim() {
    const el = $('#fim');
    if (jogo.fase !== 'fim' || fimDispensado) {
      el.classList.add('oculto');
      return;
    }
    const vencedor = jogo.jogadores[jogo.vencedor];
    const linhas = [...jogo.jogadores].sort((a, b) => b.pontosTotais - a.pontosTotais).map(j => {
      const reliquias = j.pontosTotais - j.pontos;
      return `<li style="--cor:${j.cor}"><span class="bolinha"></span><b>${j.nome}</b>
        <small>${reliquias ? `${plural(reliquias, 'Relíquia revelada', 'Relíquias reveladas')}` : ''}</small>
        <span class="pontos">${j.pontosTotais}</span></li>`;
    }).join('');
    el.innerHTML = `
      <div class="cartao-fim" role="dialog" aria-label="Fim de jogo" style="--cor:${vencedor.cor}">
        <p class="sobretitulo">Fim de jogo · turno ${jogo.turno}</p>
        <h2>${vencedor.nome} venceu</h2>
        <ol>${linhas}</ol>
        <button class="primario" data-acao="nova">Nova partida</button>
        <button data-acao="fechar-fim">Ver o mapa</button>
      </div>`;
    el.classList.remove('oculto');
  }

  // ---------- cliques fora do mapa ----------

  function cliqueAcao(evento) {
    const botao = evento.target.closest('[data-acao]');
    if (!botao || botao.disabled) return;
    const { acao, valor } = botao.dataset;
    avisoPlano = '';
    if (acao === 'nova') return voltarAoInicio();
    switch (acao) { // o que vale a qualquer momento
      case 'fechar-fim': fimDispensado = true; return atualizar();
      case 'aba': aba = valor; return atualizar();
      case 'revelar': reveladoPara = humanoAgindo(); return atualizar();
      case 'pausa': pausado = !pausado; return atualizar();
      case 'passo': // passo a passo: o bot faz uma jogada por clique
        if (jogo.fase !== 'fim' && R.jogadorAtual(jogo).bot) Bot.jogar(jogo);
        return atualizar();
      case 'velocidade': {
        const ordem = Object.keys(VELOCIDADES);
        velocidade = ordem[(ordem.indexOf(velocidade) + 1) % ordem.length];
        return atualizar();
      }
      // Responder a uma proposta vale mesmo fora da sua vez.
      case 'responder':
        R.responderTroca(jogo, Number(botao.dataset.jogador), valor === 'sim');
        return atualizar();
    }
    // Descartar depois de um 7 também vale fora da sua vez.
    if (acao.startsWith('descarte-')) {
      const quem = humanoAgindo();
      if (jogo.fase !== 'descartar' || quem === null || !maoVisivel()) return;
      if (acao === 'descarte-mais') descarte[valor] = (descarte[valor] || 0) + 1;
      else if (acao === 'descarte-limpar') descarte = {};
      else if (R.descartar(jogo, quem, descarte)) descarte = {};
      return atualizar();
    }
    // Pensar na jogada: planos e montagem de trocas valem na vez dos rivais também.
    if (podePensar()) {
      const eu = jogadorEmFoco();
      switch (acao) {
        case 'plano-tirar': planos = planos.filter(p => !(p.jogador === eu.id && chavePlano(p) === valor)); return atualizar();
        case 'plano-limpar': planos = planos.filter(p => p.jogador !== eu.id); return atualizar();
        case 'dar':
          troca.dar = valor;
          if (troca.receber === valor) troca.receber = null;
          return atualizar();
        case 'receber': troca.receber = valor; return atualizar();
        case 'oferta-dar': oferta.dar[valor] = (oferta.dar[valor] || 0) + 1; return atualizar();
        case 'oferta-pedir': oferta.pedir[valor] = (oferta.pedir[valor] || 0) + 1; return atualizar();
        case 'oferta-limpar': oferta = { dar: {}, pedir: {} }; return atualizar();
        case 'modo':
          if (!emAcao()) { // fora da hora de construir, a ação vira plano
            if (PLANEJAVEIS.includes(valor)) modo = modo === valor ? null : valor;
            return atualizar();
          }
      }
    }
    if (!vezDoFoco()) return;
    const eu = R.jogadorAtual(jogo);
    switch (acao) {
      case 'rolar': R.rolar(jogo); break;
      case 'peca-inicial': pecaInicial = valor; break;
      case 'roubar': R.roubar(jogo, Number(valor)); break;
      case 'escolher': R.escolherRecurso(jogo, valor); break;
      case 'modo':
        modo = modo === valor ? null : valor;
        sentinelaEscolhida = null;
        naveEscolhida = null;
        break;
      case 'plano-fazer':
        usarPlano(planosDe(eu).find(p => chavePlano(p) === valor));
        break;
      case 'pesquisar': R.pesquisar(jogo, valor); break;
      case 'comprar-carta': R.comprarCarta(jogo); break;
      case 'entregar': R.entregarContrato(jogo, Number(valor)); break;
      case 'carta':
        modo = null;
        R.jogarCarta(jogo, Number(valor));
        // Rota Fantasma: já deixa o mapa pronto para o clique.
        if (jogo.rotasGratis > 0) {
          modo = R.arestasParaLigacao(jogo, eu.id, 'rota').length ? 'rota' : 'nave';
          aba = 'construir';
        }
        break;
      case 'trocar':
        R.trocarBanco(jogo, troca.dar, troca.receber);
        if (eu.recursos[troca.dar] < R.taxaBanco(jogo, eu, troca.dar)) troca.dar = null;
        break;
      case 'propor':
        if (R.proporTroca(jogo, oferta.dar, oferta.pedir)) {
          modo = null;
          Bot.responderPropostas(jogo); // os bots respondem na hora
          oferta = { dar: {}, pedir: {} };
        }
        break;
      case 'fechar-troca': R.fecharTroca(jogo, Number(valor)); break;
      case 'cancelar-troca': R.cancelarTroca(jogo); break;
      case 'encerrar':
        R.encerrarTurno(jogo);
        modo = null;
        sentinelaEscolhida = null;
        naveEscolhida = null;
        troca = { dar: null, receber: null };
        oferta = { dar: {}, pedir: {} };
        novidades.clear(); // você já viu o que os rivais fizeram
        marcos[eu.id] = jogo.eventos; // daqui em diante é "enquanto você esperava"
        break;
    }
    atualizar();
  }

  // ---------- ciclo principal ----------

  function atualizar() {
    // Depois de um 7, os bots descartam na hora; os humanos escolhem no painel.
    if (jogo.fase === 'descartar') Bot.descartar(jogo);
    if (jogo.fase !== 'descartar') descarte = {};
    // Ações que não se planejam (mover, ativar...) só ficam escolhidas na hora de agir.
    if (modo && !emAcao() && !PLANEJAVEIS.includes(modo)) {
      modo = null;
      sentinelaEscolhida = null;
      naveEscolhida = null;
    }
    limparPlanosInvalidos();
    notarNovidades();
    desenharStatus();
    desenharPlacar();
    desenharTabuleiro();
    desenharMao();
    desenharPainel();
    desenharPassagem();
    desenharFim();
    narrar();
    anunciarVez();
    clearTimeout(temporizadorBot);
    // Se um bot propôs uma troca e falta um humano responder, o jogo espera o clique.
    const p = jogo.proposta;
    const esperandoHumano = p && p.respostas.some((resposta, id) =>
      resposta === null && id !== p.de && !jogo.jogadores[id].bot);
    const esperandoDescarte = jogo.fase === 'descartar' && humanoAgindo() !== null;
    if (jogo.fase !== 'fim' && R.jogadorAtual(jogo).bot && !pausado && velocidade !== 'passo' && !esperandoHumano && !esperandoDescarte) {
      temporizadorBot = setTimeout(() => {
        Bot.jogar(jogo);
        atualizar();
      }, VELOCIDADES[velocidade]);
    }
  }

  prepararTexturas();
  montarConfiguracao();
  $('#comecar').addEventListener('click', comecar);
  $('#tabuleiro').addEventListener('click', cliqueTabuleiro);
  $('#palco').addEventListener('mousemove', moverDica);
  $('#palco').addEventListener('mouseleave', () => $('#dica-mapa').classList.add('oculto'));
  for (const id of ['#status', '#painel', '#mao', '#fim', '#passar']) $(id).addEventListener('click', cliqueAcao);

  // Para experimentar pelo console do navegador (F12): VilasEVelas.jogo
  window.VilasEVelas = { get jogo() { return jogo; }, atualizar: () => jogo && atualizar() };
})();
