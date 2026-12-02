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
  const B = BaralhoVisuais;
  const textoDaMesa = texto => texto
    .replace(/cartas de ação/gi, 'Develops')
    .replace(/uma carta de ação/gi, 'um Develop')
    .replace(/carta de ação/gi, 'Develop')
    .replace(/a cavalaria real/gi, 'o ladrão')
    .replace(/da cavalaria real/gi, 'do ladrão');
  let previaBaralho = new URLSearchParams(location.search).get('previa') === 'baralho';
  let cartasAbertas = null;
  let cartasHtml = '';
  let consulta = null;
  let consultaHtml = '';
  let maoRenderizada = null;
  let focarAposCarta = false;
  let focarAposPesquisa = false;
  // Milissegundos entre jogadas dos bots. "passo": o bot só joga quando você clica em "Próxima jogada".
  const VELOCIDADES = { lento: 1900, normal: 1100, rapido: 350, passo: 0 };
  const NOME_VELOCIDADE = { lento: 'Lento', normal: 'Normal', rapido: 'Rápido', passo: 'Passo a passo' };
  const CORES = ['#ff5d73', '#4db5ff', '#ffd23f', '#f4f1ff'];

  // Ações que dá para planejar no mapa fora da vez (as que põem uma peça num lugar).
  const PLANEJAVEIS = ['rota', 'nave', 'posto', 'cidadela', 'bastiao', 'sentinela'];
  const NOME_MODO = { rota: 'Rota', nave: 'Barco', posto: 'Casa', cidadela: 'Cabeçote', bastiao: 'Bastião', sentinela: 'Sentinela' };
  const NOME_NIVEL = { 1: 'Casa', 2: 'Cabeçote', 3: 'Bastião' };
  let jogo = null;
  let online = null; // sala e assento permanecem fixos até sair da mesa
  const totalDaMao = j => j.totalRecursos ?? R.totalRecursos(j.recursos);
  const totalDeCartas = j => j.totalCartas ?? j.cartas.length;
  const baralhoRestante = () => jogo.baralhoRestante ?? jogo.baralho.length;
  const pontosFinais = j => j.pontosFinais ?? j.pontosTotais ?? j.pontos;

  // Somente o servidor aceita comandos online. O próximo snapshot traz
  // inclusive os efeitos aleatórios e os resultados privados deste assento.
  function agir(tipo, args = [], aceito) {
    if (!online) {
      const ok = R[tipo](jogo, ...args);
      if (ok) aceito?.();
      return ok;
    }
    const sessao = online;
    if (sessao.enviando) return;
    const foraDaVez = tipo === 'responderTroca' || tipo === 'descartar';
    if (foraDaVez ? args[0] !== sessao.assento : jogo.atual !== sessao.assento) return;
    sessao.enviando = true;
    sessao.erro = '';
    Promise.resolve().then(() => online === sessao && window.SalasOnline.enviarAcao({tipo, args: foraDaVez ? args.slice(1) : args})).then(ok => {
      if (online === sessao && ok !== false) aceito?.();
    }).catch(error => {
      if (online === sessao) sessao.erro = error?.message || 'Não foi possível enviar a jogada.';
    }).finally(() => {
      sessao.enviando = false;
      if (online === sessao) atualizar();
    });
  }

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
  let velocidade = previaBaralho ? 'passo' : 'normal';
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

  const RV = window.RecursosVisuais;
  const icone = RV.icone;
  const nomeRecurso = key => RV.obter(key).nome;
  $('#legenda-recursos').innerHTML = RV.itens.map(r =>
    '<li class="rv-'+r.id+'">'+icone(r.id)+'<span>'+r.nome+'</span></li>').join('');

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
    const dica = s ? `${s.nome}: ${textoDaMesa(s.premio)} para quem pesquisou ${R.TECNOLOGIAS[s.tecnologia].nome}, se o dado vermelho não passar dos seus Cabeçotes + 1`
      : 'O Bando avançou um passo';
    return `<span class="dado evento ${face}" title="${dica}"><svg viewBox="-15 -15 30 30" aria-label="${s ? s.nome : 'Bando'}">${FACES[face]}</svg></span>`;
  }

  const voce = j => online ? j.id === online.assento : !j.bot && j.nome === 'Você';
  const vezDe = j => voce(j) ? 'Sua vez' : 'Vez de ' + j.nome;
  const construcaoDe = (nivel, j) => voce(j) ? (nivel === 1 ? 'Sua Casa' : 'Seu ' + NOME_NIVEL[nivel]) : NOME_NIVEL[nivel] + ' de ' + j.nome;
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
    clearTimeout(temporizadorBot);
    const semente = crypto.getRandomValues(new Uint32Array(1))[0];
    jogo = R.novoJogo({
      jogadores, semente,
      mapa: $('#config-mapa').value,
      enxame: $('#config-enxame').checked,
      contratos: $('#config-contratos').checked,
    });
    prepararMesa();
    definirInicio(false);
    atualizar();
  }

  function prepararMesa() {
    fecharCartas(false);
    focarAposCarta = false;
    focarAposPesquisa = false;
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
    contadorNovidades = 0;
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
    $('#inicio').classList.add('oculto');
    $('#partida').classList.remove('oculto');
  }

  function aplicarOnline(visao, assento, partidaId) {
    if (!Number.isInteger(assento) || !visao?.jogadores?.[assento] || partidaId == null) return false;
    clearTimeout(temporizadorBot);
    if (!online || online.id !== partidaId || online.assento !== assento) {
      online = {id: partidaId, assento, enviando: false, erro: ''};
      jogo = visao;
      prepararMesa();
      foco = assento;
      diarioVisto = jogo.eventos;
    } else {
      // As coleções geográficas são imutáveis durante uma partida. Sua
      // identidade mantém o terreno, o zoom e a janela de visita na mesma região.
      const {setores, mares, entrepostos} = jogo;
      Object.assign(jogo, visao, {setores, mares, entrepostos});
    }
    atualizar();
    return true;
  }

  function reiniciarPartida() {
    if (!jogo || online) return false;
    const configuracao = {
      jogadores: jogo.jogadores.map(({nome, bot}) => ({nome, bot})),
      semente: jogo.semente, mapa: jogo.formato,
      enxame: !!jogo.enxame, contratos: !!jogo.contratos,
    };
    clearTimeout(temporizadorBot);
    document.dispatchEvent(new CustomEvent('partida:inicio'));
    jogo = R.novoJogo(configuracao);
    prepararMesa();
    definirInicio(false);
    atualizar();
    $('#tabuleiro').focus({preventScroll: true});
    return true;
  }

  function voltarAoInicio() {
    fecharCartas(false);
    focarAposCarta = false;
    focarAposPesquisa = false;
    clearTimeout(temporizadorBot);
    const eraOnline = !!online;
    if (!eraOnline && jogo) salvarPartida();
    online = null;
    jogo = null;
    maoRenderizada = null;
    // The review fixture never replaces the saved local game. Once exited,
    // normal starts/resumes must use normal persistence and stay at the menu.
    if (previaBaralho) {
      previaBaralho = false;
      const url = new URL(location.href);
      url.searchParams.delete('previa');
      history.replaceState(null, '', url);
      delete document.documentElement.dataset.previaBaralho;
    }
    definirInicio(true);
    for (const id of ['#mao', '#painel', '#placar', '#status', '#dados-mesa', '#narrador', '#faixa', '#passar', '#fim']) $(id).replaceChildren();
    exibirContinuar();
    document.dispatchEvent(new CustomEvent('partida:inicio'));
    $('#fim').classList.add('oculto');
    $('#passar').classList.add('oculto');
    $('#partida').classList.add('oculto');
    $('#inicio').classList.remove('oculto');
    if (eraOnline) window.SalasOnline?.sairDaMesa();
    (eraOnline ? $('#jogar-online') : $('#continuar').hidden ? $('#comecar') : $('#continuar')).focus({preventScroll: true});
  }

  // ---------- quem joga, quem vê o quê ----------

  const humanoDaVez = () => jogo && jogo.fase !== 'fim' && !R.jogadorAtual(jogo).bot;
  const variosHumanos = () => !online && jogo.jogadores.filter(j => !j.bot).length > 1;

  // Qual humano precisa agir agora: o da vez ou, depois de um 7, o primeiro que ainda
  // deve descartar (mesmo fora da vez dele). null = só bots agindo.
  function humanoAgindo() {
    if (!jogo || jogo.fase === 'fim') return null;
    if (online) return (jogo.fase === 'descartar' ? jogo.descartes[online.assento] : jogo.atual === online.assento) ? online.assento : null;
    if (jogo.fase === 'descartar') {
      const pendente = jogo.jogadores.find(j => !j.bot && jogo.descartes[j.id]);
      return pendente ? pendente.id : null;
    }
    return R.jogadorAtual(jogo).bot ? null : jogo.atual;
  }

  // O jogador "em foco" é o dono da mão e do painel: o humano que está agindo;
  // durante o turno de um bot, continua sendo o último humano que jogou.
  function jogadorEmFoco() {
    if (online) return jogo.jogadores[online.assento];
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

  function executarPlano(p, aceito) {
    switch (p.modo) {
      case 'rota':
      case 'nave': return agir('construirLigacao', [p.id, p.modo], aceito);
      case 'posto': return agir('construirPosto', [p.id], aceito);
      case 'cidadela': return agir('evoluir', [p.id], aceito);
      case 'bastiao': return agir('fortificar', [p.id], aceito);
      case 'sentinela': return agir('recrutar', [p.id], aceito);
      default: return false;
    }
  }

  // Clique numa marca: na sua vez, constrói; fora dela, tira a marca.
  function usarPlano(p) {
    if (!p) return;
    const eu = jogadorEmFoco();
    if (emAcao()) {
      const custo = custoDaPeca(eu, p.modo);
      if (executarPlano(p, () => { planos = planos.filter(x => x !== p); }) === false) avisoPlano = `Ainda não dá para fazer o plano de ${NOME_MODO[p.modo]}: ${oQueFalta(eu, custo)}.`;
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

  function desenharTabuleiro() {
    window.MapaVivo.draw({
      jogo, svg: $('#tabuleiro'), alvos: alvosValidos(), modo, foco,
      soma: jogo.dados && jogo.fase !== 'rolar' ? jogo.dados[0] + jogo.dados[1] : 0,
      planos: maoVisivel() ? planosDe(jogadorEmFoco()) : [], novidades, sentinelaEscolhida, naveEscolhida,
      pecaInicial, cor: jogadorEmFoco().cor, planejando: planejando(),
    });
  }

  function cliqueTabuleiro(evento) {
    const alvo = evento.target.closest('[data-tipo]');
    if (alvo) executarAlvo(alvo.dataset.tipo, alvo.dataset.id);
  }

  function executarAlvo(tipo, valor) {
    if (!jogo || online?.enviando || !maoVisivel() || jogadorEmFoco().bot) return false;
    const id = tipo === 'setor' ? Number(valor) : String(valor);
    if (tipo === 'plano') {
      if (!planosDe(jogadorEmFoco()).some(p => chavePlano(p) === id)) return false;
    } else {
      const classe = {vertice: 'vertices', aresta: 'arestas', setor: 'setores'}[tipo];
      if (!classe || !alvosValidos()[classe]?.has(id)) return false;
    }
    aplicarAlvo(tipo, id);
    return true;
  }

  function aplicarAlvo(tipo, id) {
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
        agir('colocarPostoInicial', [id]);
        pecaInicial = 'rota';
      } else if (modo === 'posto') agir('construirPosto', [id]);
      else if (modo === 'cidadela') agir('evoluir', [id]);
      else if (modo === 'bastiao') agir('fortificar', [id]);
      else if (modo === 'sentinela') agir('recrutar', [id]);
      else if (modo === 'ativar') agir('ativar', [id]);
      else if (modo === 'promover') agir('promover', [id]);
      else if (modo === 'expulsar') agir('expulsarTempestade', [id]);
      else if (modo === 'mover') {
        if (!sentinelaEscolhida) { // primeiro clique: qual Sentinela; segundo: para onde
          sentinelaEscolhida = id;
          return atualizar();
        }
        agir('moverSentinela', [sentinelaEscolhida, id]);
      }
      modo = null;
      sentinelaEscolhida = null;
    } else if (tipo === 'aresta') {
      if (jogo.fase === 'preparacao') {
        agir('colocarRotaInicial', [id, pecaInicial]);
      } else if (modo === 'mover-nave') {
        if (!naveEscolhida) { // primeiro clique: qual Barco; segundo: para onde
          naveEscolhida = id;
          return atualizar();
        }
        agir('moverBarco', [naveEscolhida, id]);
        modo = null;
        naveEscolhida = null;
      } else if (modo === 'rota' || modo === 'nave') {
        const peca = modo;
        agir('construirLigacao', [id, peca], () => {
          const eu = jogadorEmFoco();
          if (!emAcao() || !R.podePagar(eu, R.custoLigacao(jogo, eu, peca))) modo = null;
        });
      }
    } else if (tipo === 'setor') {
      if (jogo.fase === 'pulso') agir('ativarSetor', [Number(id)]);
      else agir('moverTempestade', [Number(id)]);
    }
    atualizar();
  }

  // ---------- dica ao passar o mouse no mapa ----------

  const etiquetaJogador = (j, texto) => `<span class="de" style="--cor:${j.cor}"><span class="bolinha"></span>${texto}</span>`;

  function textoDaDica(chave) {
    const [tipo, id] = chave.split(':');
    if (tipo === 'setor') {
      const s = jogo.setores[id];
      if (!s) return '';
      const recurso = RV.obter(s.tipo);
      const produtor = recurso.produz && ProbabilidadeDados.combinacoes(s.numero) > 0;
      const quem = s.vertices.map(vid => jogo.vertices[vid]).filter(v => v.dono !== null)
        .map(v => etiquetaJogador(jogo.jogadores[v.dono], construcaoDe(v.nivel, jogo.jogadores[v.dono])));
      return `<b>${icone(s.tipo)} ${R.NOMES_SETOR[s.tipo]}${s.numero ? ` · ${s.numero}` : ''}</b>
        <span>${produtor ? `Produz ${recurso.nome} quando os dados somam ${s.numero}. ${ProbabilidadeDados.descricao(s.numero)}.` : 'Não produz recursos.'}</span>
        ${s.tipo === 'ouro' ? `<span>${R.TAXA_OURO} Ouro cobrem 1 recurso que faltar numa compra.</span>` : ''}
        ${s.ilhota ? '<span>Ilhota: ninguém começa a partida aqui.</span>' : ''}
        ${s.id === jogo.anomalia ? '<span class="aviso">Bloqueado pelo ladrão.' + (produtor ? ' Só construções protegidas por Abrigos recebem a produção deste terreno.' : '') + '</span>' : ''}
        ${quem.length ? `<div class="quem">${quem.join('')}</div>` : '<span class="fraco">Ninguém construiu aqui ainda.</span>'}`;
    }
    if (tipo === 'entreposto') {
      const e = jogo.entrepostos[id];
      if (!e) return '';
      const donos = [...new Set(e.vertices.map(vid => jogo.vertices[vid].dono).filter(d => d !== null))];
      const encomendas = jogo.contratos ? jogo.contratos.abertos.filter(c => c.entreposto === e.id).length : 0;
      return `<b>Entreposto ${R.letraEntreposto(e)} · ${icone(e.recurso)} ${nomeRecurso(e.recurso)} 2:1</b>
        <span>Quem constrói num dos dois pontos ligados troca 2 ${nomeRecurso(e.recurso)} por 1 recurso à escolha.</span>
        ${encomendas ? `<span>Tem ${plural(encomendas, 'contrato', 'contratos')} em aberto.</span>` : ''}
        ${donos.length ? `<div class="quem">${donos.map(d => etiquetaJogador(jogo.jogadores[d], jogo.jogadores[d].nome)).join('')}</div>` : '<span class="fraco">Ainda sem dono.</span>'}`;
    }
    if (tipo === 'aresta') {
      const a = jogo.arestas[id];
      if (!a || a.dono === null) return '';
      return '<b>' + (a.peca === 'nave' ? 'Barco' : 'Estrada') + ' · ' + jogo.jogadores[a.dono].nome + '</b>';
    }
    if (tipo !== 'vertice') return '';
    const v = jogo.vertices[id];
    if (!v) return '';
    if (v.sentinela) {
      const s = v.sentinela;
      return `<b>${voce(jogo.jogadores[s.dono]) ? 'Sua Sentinela' : 'Sentinela de ' + jogo.jogadores[s.dono].nome} · nível ${s.nivel}</b>
        <span>${s.ativa ? `Ativa: soma ${s.nivel} à defesa contra o Bando.` : 'Inativa: não defende até ser ativada.'}</span>
        <span>Ocupa o ponto: ninguém funda Casa aqui, e ela barra as ligações dos rivais.</span>`;
    }
    if (v.dono === null) return '';
    const dono = jogo.jogadores[v.dono];
    const rende = Math.min(v.nivel, 2);
    const fontes = v.setores.map(sid => jogo.setores[sid]).filter(s => s.tipo !== 'vazio')
      .map(s => `${nomeRecurso(s.tipo)} no ${s.numero}`);
    return `<b>${etiquetaJogador(dono, construcaoDe(v.nivel, dono))}</b>
      <span>Recebe ${rende} de cada: ${fontes.join(', ') || 'nada (só Deserto ao redor)'}.</span>
      ${v.entreposto ? `<span>Troca ${nomeRecurso(v.entreposto)} a 2 por 1 (entreposto).</span>` : ''}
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
      fala.textContent = textoDaMesa(e.texto);
      // Reduced motion disables the CSS animation. The notice still expires.
      setTimeout(() => fala.remove(), 8000);
      el.appendChild(fala);
    }
    while (el.children.length > 4) el.firstChild.remove();
  }

  // Faixa grande no meio do mapa quando a vez passa para alguém.
  function anunciarVez() {
    if (jogo.fase === 'preparacao' || jogo.fase === 'fim' || jogo.turno === turnoAnunciado) return;
    turnoAnunciado = jogo.turno;
    const j = R.jogadorAtual(jogo);
    const minha = online ? voce(j) : !j.bot && !variosHumanos();
    $('#faixa').innerHTML = `<div class="faixa-vez${minha ? ' minha' : ''}" style="--cor:${j.cor}">${minha ? 'Sua vez' : vezDe(j)}</div>`;
  }

  // ---------- pedaços reaproveitados ----------

  const ficha = (recurso, quantidade, classe = '') =>
    `<span class="chip r-${recurso}${quantidade ? '' : ' zerado'}${classe}" title="${quantidade} ${nomeRecurso(recurso)}" role="img" aria-label="${quantidade} ${nomeRecurso(recurso)}">${icone(recurso)}${quantidade}</span>`;

  const fichasDe = mao => R.TODOS.filter(r => mao[r]).map(r => ficha(r, mao[r])).join('');

  // Custo com destaque no que o jogador ainda não tem.
  const custoHtml = (custo, jogador) => R.RECURSOS.filter(r => custo[r]).map(r =>
    ficha(r, custo[r], jogador && jogador.recursos[r] < custo[r] ? ' falta' : '')).join('');

  function botoesRecurso(lista, acao, selecionado, habilitado, rotulo) {
    return lista.map(r => {
      const texto = rotulo ? rotulo(r) : '';
      const ativo = selecionado === r || (selecionado === true && texto);
      return `<button class="recurso r-${r}${ativo ? ' ativo' : ''}" data-acao="${acao}" data-valor="${r}"
        title="${nomeRecurso(r)}" aria-label="${nomeRecurso(r)}${texto ? ', '+texto : ''}" ${habilitado(r) ? '' : 'disabled'}>${icone(r)}${
        texto ? `<small>${texto}</small>` : ''}</button>`;
    }).join('');
  }

  // O que falta para pagar um custo, em palavras.
  function oQueFalta(jogador, custo) {
    const faltas = R.RECURSOS.filter(r => jogador.recursos[r] < (custo[r] || 0))
      .map(r => `${custo[r] - jogador.recursos[r]} ${nomeRecurso(r)}`);
    const cobre = R.coringas(jogador);
    return `falta ${faltas.join(' e ')}${cobre ? ` (seu Ouro cobre ${cobre})` : ''}`;
  }

  // ---------- barra de status ----------

  function desenharStatus() {
    const atual = R.jogadorAtual(jogo), fim = jogo.fase === 'fim';
    const etapa = fim ? 'Fim da partida' : jogo.fase === 'preparacao' ? 'Fundação' : `Turno ${jogo.turno}`;
    const nome = fim ? `${jogo.jogadores[jogo.vencedor].nome} venceu` : voce(atual) ? 'Sua vez' : atual.nome;
    $('#status').innerHTML = `<span class="vez" style="--cor:${atual.cor}"><span class="bolinha"></span><span class="turno-texto"><small class="turno-numero">${etapa}</small><strong>${nome}</strong></span></span>`;
    $('#ver-placar').setAttribute('aria-label', `${etapa}. ${fim || voce(atual) ? nome : 'Vez de ' + nome}. Ver jogadores e pontuação`);
    let dados = '';
    if (jogo.dados) {
      const chave = jogo.turno + ':' + jogo.dados.join(',');
      const novo = chave !== dadosMostrados;
      dadosMostrados = chave;
      const evento = jogo.enxame?.dado ? dadoEvento(jogo.enxame.dado) : '';
      const total = jogo.dados[0] + jogo.dados[1];
      dados = `<span class="dados${novo ? ' rolando' : ''}" role="group" aria-label="${atual.nome} tirou ${jogo.dados[0]} e ${jogo.dados[1]}, total ${total}" style="--cor:${atual.cor}">${dado(jogo.dados[0], jogo.enxame ? ' vermelho' : '')}${dado(jogo.dados[1])}${evento}<b aria-hidden="true">${total}</b></span>`;
    }
    $('#dados-mesa').innerHTML = dados;
    $('#dados-mesa').hidden = !dados;
    // Keep existing bot controls in settings, away from the board's turn row.
    const ritmo = $('#mesa-ritmo');
    if (ritmo) {
      ritmo.hidden = !!online || !jogo.jogadores.some(j => j.bot) || fim;
      const html = `<p>Ritmo dos rivais</p><div class="ritmo">${velocidade === 'passo'
        ? `<button data-acao="passo" ${atual.bot ? '' : 'disabled'}>Próxima jogada</button>`
        : `<button data-acao="pausa">${pausado ? 'Continuar' : 'Pausar'}</button>`}
        <button data-acao="velocidade">${NOME_VELOCIDADE[velocidade]}</button></div>`;
      if (ritmo.innerHTML !== html) {
        const acaoFocada = ritmo.contains(document.activeElement) ? document.activeElement.dataset.acao : null;
        ritmo.innerHTML = html;
        if (acaoFocada) {
          const alvo = ritmo.querySelector(`[data-acao="${acaoFocada}"]:not(:disabled)`);
          (alvo || ritmo.querySelector('[data-acao="velocidade"]'))?.focus({preventScroll: true});
        }
      }
    }
  }

  // ---------- placar: todos os jogadores, sem revelar a mão de ninguém ----------

  // Deixa uma linha do diário curta: sem o nome de quem fez e sem os detalhes da rolagem.
  function resumir(texto, j) {
    texto = textoDaMesa(texto);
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
      j.tecnologias.forEach(t => selos.push(`<span class="selo" title="${textoDaMesa(R.TECNOLOGIAS[t].descricao)}">${R.TECNOLOGIAS[t].nome}</span>`));
      const pontos = fim ? pontosFinais(j) : j.pontos;
      const feitos = jogo.fase === 'preparacao' ? null : feitosDe(j);
      const recebeu = producao?.[j.id] && R.totalRecursos(producao[j.id]) ? `<div class="pj-recebeu">recebeu ${fichasDe(producao[j.id])}</div>` : '';
      return `
        <article class="pj${ativo ? ' ativo' : ''}${jogo.vencedor === j.id ? ' vencedor' : ''}" style="--cor:${j.cor}">
          <div class="pj-topo">
            <span class="bolinha"></span><b>${j.nome}</b>${j.bot ? '<em>bot</em>' : ''}
            ${ativo ? `<span class="pj-vez">${j.bot && !pausado ? 'jogando' : 'na vez'}</span>` : ''}
            <span class="pontos" title="Pontos visíveis">${pontos}<small>/${R.PONTOS_VITORIA}</small></span>
          </div>
          <div class="pj-barra"><i style="width:${Math.min(100, pontos / R.PONTOS_VITORIA * 100)}%"></i></div>
          <div class="pj-mao">
            <span title="Recursos na mão (você não vê quais)"><i class="verso"></i>${totalDaMao(j)} recursos</span>
            <span title="Develops na mão"><i class="verso carta"></i>${totalDeCartas(j)} Develops</span>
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

  function estadoDaCarta(c, i) {
    if (R.CARTAS[c.tipo].passiva) return {classe: 'passive', rotulo: 'Passiva · +1 ponto', motivo: 'Passiva · 1 ponto por cópia, já contado.', pode: false};
    const pode = vezDoFoco() && !online?.enviando && (online ? jogo.cartasJogaveis.includes(i) : R.cartaJogavel(jogo, i));
    if (pode) return {classe: 'ready', rotulo: 'Disponível', motivo: 'Disponível para jogar neste turno.', pode: true};
    let motivo = 'Aguarde a fase de ações do seu turno.';
    if (c.turno === jogo.turno) motivo = 'Recém-comprada · disponível no seu próximo turno.';
    else if (jogo.fase === 'fim') motivo = 'A partida terminou.';
    else if (!vezDoFoco()) motivo = 'Aguarde a sua vez para jogar.';
    else if (online?.enviando) motivo = 'Aguarde a confirmação da jogada enviada.';
    else if (jogo.cartaJogada) motivo = 'Você já jogou uma carta neste turno.';
    else if (jogo.fase === 'acoes' && c.tipo === 'fantasma') motivo = 'Sem local válido para Rota ou Barco.';
    else if (jogo.fase === 'acoes' && c.tipo === 'contrabando') motivo = 'Nenhum rival pode ser roubado agora.';
    return {classe: c.turno === jogo.turno ? 'new' : 'waiting', rotulo: c.turno === jogo.turno ? 'Recém-comprada' : 'Aguarde', motivo, pode: false};
  }

  // A collection item represents a type, not a mutable position in the hand.
  function grupoDaCarta(tipo) {
    const copias = jogadorEmFoco().cartas.map((carta, indice) => ({carta, indice})).filter(item => item.carta.tipo === tipo);
    if (!copias.length) return {quantidade: 0, novas: 0, indice: -1, estado: {classe: 'missing', rotulo: 'Não possui', motivo: 'Você não tem esta carta.', pode: false}};
    const disponivel = copias.find(({carta, indice}) => estadoDaCarta(carta, indice).pode);
    const escolhida = disponivel || copias.find(({carta}) => carta.turno !== jogo.turno) || copias[0];
    return {quantidade: copias.length, novas: copias.filter(({carta}) => carta.turno === jogo.turno).length,
      indice: escolhida.indice, estado: estadoDaCarta(escolhida.carta, escolhida.indice)};
  }

  function estadoDaPesquisa(tipo) {
    const eu = jogadorEmFoco(), t = R.TECNOLOGIAS[tipo];
    if (R.temTecnologia(eu, tipo)) return {adquirida: true, classe: 'researched', rotulo: 'Pesquisada · permanente', motivo: 'Pesquisada · efeito permanente e +1 ponto já contado.', pode: false};
    let motivo = '';
    if (jogo.fase === 'fim') motivo = 'A partida terminou.';
    else if (online?.enviando) motivo = 'Aguarde a confirmação da jogada enviada.';
    else if (!vezDoFoco()) motivo = 'Aguarde a sua vez para pesquisar.';
    else if (jogo.fase !== 'acoes') motivo = 'Pesquise na fase de ações do seu turno.';
    else if (!R.podePagar(eu, t.custo)) motivo = oQueFalta(eu, t.custo);
    const ouro = R.faltaPara(eu, t.custo) * R.TAXA_OURO;
    return {adquirida: false, classe: 'missing', rotulo: motivo ? 'Não pesquisada' : 'Pode pesquisar',
      motivo: motivo || (ouro ? `Ao confirmar, paga o custo usando ${ouro} Ouro para cobrir recursos que faltam.` : 'Disponível · pague o custo para pesquisar.'), pode: !motivo};
  }

  function botaoDaColecao(categoria) {
    return categoria === 'pesquisas' ? $('#painel [data-acao="abrir-pesquisas"]') || $('#painel [data-acao="aba"][data-valor="pesquisa"]') : $('#mao [data-acao="abrir-cartas"]');
  }

  function fecharCartas(devolverFoco = true) {
    const categoria = cartasAbertas?.categoria;
    fecharConsulta(false);
    cartasAbertas = null;
    cartasHtml = '';
    const dialogo = $('#cartas-acao');
    if (dialogo.open) dialogo.close();
    dialogo.replaceChildren();
    const botao = botaoDaColecao(categoria);
    botao?.setAttribute('aria-expanded', 'false');
    if (devolverFoco) botao?.focus({preventScroll: true});
  }

  function abrirCartas(categoria = 'develops') {
    if (!jogo || !maoVisivel()) return;
    cartasAbertas = {partida: jogo, dono: jogadorEmFoco().id, categoria};
    desenharCartas();
    $('#cartas-acao').showModal();
    botaoDaColecao(categoria)?.setAttribute('aria-expanded', 'true');
    $('#cartas-voltar').focus({preventScroll: true});
  }

  function desenharCartas() {
    if (!cartasAbertas) return;
    if (!jogo || !maoVisivel() || cartasAbertas.partida !== jogo || cartasAbertas.dono !== jogadorEmFoco().id) return fecharCartas(false);
    const j = jogadorEmFoco(), dialogo = $('#cartas-acao');
    const pesquisa = cartasAbertas.categoria === 'pesquisas';
    const titulo = pesquisa ? 'Pesquisa' : 'Develops';
    const total = pesquisa ? `${j.tecnologias.length}/4` : j.cartas.length;
    const legenda = pesquisa ? 'Melhorias permanentes · +1 ponto cada. Consulte antes de pesquisar.' : 'Toque para consultar. Em cinza, as que você não tem.';
    const cartas = pesquisa ? Object.keys(B.pesquisas).map(tipo => B.pesquisa(tipo, estadoDaPesquisa(tipo), custoHtml(R.TECNOLOGIAS[tipo].custo))).join('')
      : Object.keys(B.acoes).map(tipo => {const grupo = grupoDaCarta(tipo); return B.acao(tipo, grupo.quantidade, grupo.estado);}).join('');
    const html = `<header class="cartas-topo"><div><h2 id="cartas-titulo">${titulo} <span>${total}</span></h2><p>${legenda}</p></div><button id="cartas-voltar" type="button" data-acao="fechar-cartas">Voltar ao tabuleiro</button></header>
      <div class="deck-action-list">${cartas}</div>`;
    if (cartasHtml === html) return;
    const lista = dialogo.querySelector('.deck-action-list');
    const rolagem = lista?.scrollTop || 0;
    const ativo = dialogo.contains(document.activeElement) ? document.activeElement : null;
    const indice = ativo?.dataset.valor;
    const fecharFocado = ativo?.id === 'cartas-voltar';
    cartasHtml = html;
    dialogo.innerHTML = html;
    dialogo.querySelector('.deck-action-list').scrollTop = rolagem;
    const foco = fecharFocado ? $('#cartas-voltar') : indice != null ? dialogo.querySelector(`[data-valor="${indice}"]`) : null;
    foco?.focus({preventScroll: true});
    manterCartaVisivel(foco);
  }

  function fecharConsulta(devolverFoco = true) {
    const anterior = consulta;
    consulta = null;
    consultaHtml = '';
    const dialogo = $('#consulta-carta');
    if (dialogo.open) dialogo.close();
    dialogo.replaceChildren(); // Do not retain private hand content in the DOM.
    if (devolverFoco && anterior && jogo && maoVisivel() && jogadorEmFoco().id === anterior.dono) {
      const acao = anterior.recurso ? 'consultar-recurso' : anterior.pesquisa ? 'consultar-pesquisa' : 'consultar-carta';
      const area = anterior.recurso ? $('#mao') : $('#cartas-acao');
      const alvo = area.querySelector(`[data-acao="${acao}"][data-valor="${anterior.recurso || anterior.tipo}"]`) || $('#mao [data-acao="abrir-cartas"]');
      alvo?.focus({preventScroll: true});
      manterCartaVisivel(alvo);
    }
  }

  function consultaValida() {
    if (!consulta || !jogo || !maoVisivel()) return false;
    const j = jogadorEmFoco();
    if (j.id !== consulta.dono || jogo !== consulta.partida) return false;
    if (consulta.recurso) return true;
    return Object.hasOwn(consulta.pesquisa ? B.pesquisas : B.acoes, consulta.tipo);
  }

  function abrirConsulta(recurso, tipo, pesquisa = false) {
    if (!jogo || !maoVisivel()) return;
    if (!recurso && !$('#cartas-acao').open) return;
    if (recurso ? !B.recursos.includes(recurso) : !Object.hasOwn(pesquisa ? B.pesquisas : B.acoes, tipo)) return;
    consulta = {dono: jogadorEmFoco().id, partida: jogo, recurso, tipo, pesquisa};
    desenharConsulta();
    $('#consulta-carta').showModal();
    $('#consulta-voltar').focus({preventScroll: true});
    $('#consulta-carta').scrollTop = 0;
  }

  function desenharConsulta() {
    if (!consulta) return;
    if (!consultaValida()) return fecharConsulta(false);
    const j = jogadorEmFoco();
    const r = consulta.recurso && RV.obter(consulta.recurso);
    const pesquisa = consulta.pesquisa && R.TECNOLOGIAS[consulta.tipo];
    const a = r ? null : (pesquisa ? B.pesquisas : B.acoes)[consulta.tipo];
    const grupo = a && !pesquisa && grupoDaCarta(consulta.tipo);
    const estado = pesquisa ? estadoDaPesquisa(consulta.tipo) : grupo?.estado;
    const passiva = a && !pesquisa && R.CARTAS[consulta.tipo].passiva;
    const titulo = r ? r.nome : pesquisa ? pesquisa.nome : R.CARTAS[consulta.tipo].nome;
    const quantidade = grupo && `${grupo.quantidade} na mão${grupo.novas && !passiva ? ` · ${grupo.novas} recém-comprada${grupo.novas > 1 ? 's' : ''}` : ''}`;
    const efeito = r ? `Você tem ${j.recursos[r.motor]} ${r.nome} na mão.` : a.efeito;
    const uso = r ? (r.id === 'ouro' ? `Nas compras, cada ${R.TAXA_OURO} Ouro cobrem 1 recurso que faltar.` : 'Use seus recursos para construir, negociar e comprar cartas. Os símbolos e as cores acompanham os mesmos materiais no mapa.') : a.uso;
    const html = `<article class="consulta-layout">
      <header class="consulta-cabecalho"><p class="consulta-tipo">${r ? 'Recurso do vale' : pesquisa ? 'Pesquisa permanente · +1 ponto' : passiva ? 'Develop passivo · +1 ponto por carta' : 'Develop'}</p><h2 id="consulta-titulo">${r ? RV.icone(r.id) : ''}${titulo}</h2></header>
      <div class="consulta-pintura">${B.imagem(r ? r.id : a.arte, r ? B.cenas[r.id] : a.cena)}</div>
      <div class="consulta-texto"><p class="consulta-efeito">${efeito}</p>
      ${pesquisa ? `<p class="consulta-custo">Custo <span class="custo">${custoHtml(pesquisa.custo, j)}</span></p>` : ''}
      ${estado ? `<p id="consulta-estado" class="consulta-estado deck-${estado.classe}" role="status">${quantidade ? quantidade + '<br>' : ''}${pesquisa ? estado.motivo : estado.pode ? 'Disponível neste turno' : estado.motivo}</p>` : ''}
      <details class="consulta-detalhes"><summary id="consulta-detalhes">Detalhes</summary><p>${uso}</p>${pesquisa ? `<p>Pesquise uma vez, na fase de ações do seu turno. O efeito é permanente e vale 1 ponto público. Não consome seu Develop do turno. Cada ${R.TAXA_OURO} Ouro cobre 1 recurso que faltar.</p>${jogo.enxame && a.bando ? `<p>${a.bando} O Sinal vale quando o dado vermelho não passa dos seus Cabeçotes e Bastiões + 1.</p>` : ''}` : a && !passiva ? '<p>Um Develop por turno. Cartas recém-compradas aguardam seu próximo turno.</p>' : ''}</details></div></article>
      <div class="consulta-botoes"><button id="consulta-voltar" type="button" data-acao="fechar-consulta">${r ? 'Voltar ao tabuleiro' : pesquisa ? 'Voltar às pesquisas' : 'Voltar aos Develops'}</button>
      ${pesquisa ? !estado.adquirida ? `<button type="button" id="consulta-pesquisar" class="primario" data-acao="confirmar-pesquisa" aria-label="Pesquisar ${titulo}" aria-describedby="consulta-estado" ${estado.pode ? '' : 'disabled'}>Pesquisar</button>` : '' : grupo?.quantidade && !passiva ? `<button type="button" id="consulta-jogar" class="primario" data-acao="confirmar-carta" aria-label="Jogar ${titulo}" aria-describedby="consulta-estado" ${estado.pode ? '' : 'disabled'}>Jogar Develop</button>` : ''}</div>`;
    const dialogo = $('#consulta-carta');
    // Do not replace focused controls on every online polling update.
    if (consultaHtml !== html) {
      consultaHtml = html;
      const focoAnterior = dialogo.contains(document.activeElement) ? document.activeElement.id : null;
      const detalhesAbertos = dialogo.querySelector('details')?.open;
      const rolagemDialogo = dialogo.scrollTop;
      const rolagemTexto = dialogo.querySelector('.consulta-texto')?.scrollTop || 0;
      dialogo.innerHTML = html;
      if (detalhesAbertos) dialogo.querySelector('details').open = true;
      if (focoAnterior) {
        const anterior = document.getElementById(focoAnterior);
        (anterior && !anterior.disabled ? anterior : $('#consulta-voltar'))?.focus({preventScroll: true});
      }
      dialogo.scrollTop = rolagemDialogo;
      dialogo.querySelector('.consulta-texto').scrollTop = rolagemTexto;
    }
  }

  function manterCartaVisivel(alvo) {
    const lista = alvo?.closest('.deck-action-list');
    if (!lista) return;
    const carta = alvo.getBoundingClientRect(), caixa = lista.getBoundingClientRect();
    if (carta.top < caixa.top + 3) lista.scrollTop -= caixa.top + 3 - carta.top;
    else if (carta.bottom > caixa.bottom - 3) lista.scrollTop += carta.bottom - caixa.bottom + 3;
    if (carta.left < caixa.left + 3) lista.scrollLeft -= caixa.left + 3 - carta.left;
    else if (carta.right > caixa.right - 3) lista.scrollLeft += carta.right - caixa.right + 3;
  }

  function desenharMao() {
    const j = jogadorEmFoco();
    const mesmaMao = maoRenderizada?.jogo === jogo && maoRenderizada?.dono === j.id && maoVisivel();
    const ativo = mesmaMao && $('#mao').contains(document.activeElement) ? document.activeElement : null;
    const focoMao = ativo?.dataset.acao ? {acao: ativo.dataset.acao, valor: ativo.dataset.valor} : null;
    maoRenderizada = maoVisivel() ? {jogo, dono: j.id} : null;
    const atual = R.jogadorAtual(jogo);
    const minhaVez = vezDoFoco();

    let botao;
    if (jogo.fase === 'fim') botao = '<button class="primario" data-acao="nova">Nova partida</button>';
    else if ((jogo.fase === 'descartar' && humanoAgindo() !== null && maoVisivel()) ||
      (jogo.fase === 'troca' && jogo.proposta?.respostas.some((res, i) => res === null && i !== jogo.proposta.de && !jogo.jogadores[i].bot))) {
      botao = '<button class="primario" disabled>Escolha no painel</button>';
    } else if (!minhaVez && atual.bot && velocidade === 'passo') botao = `<button class="primario" data-acao="passo">Próxima jogada de ${atual.nome} ▶</button>`;
    else if (!minhaVez) botao = `<button class="primario" disabled>${vezDe(atual)}…</button>`;
    else if (jogo.fase === 'rolar') botao = '<button class="primario" data-acao="rolar">Rolar os dados</button>';
    else if (jogo.fase === 'acoes') botao = '<button class="primario" data-acao="encerrar">Encerrar turno</button>';
    else if (['preparacao', 'anomalia', 'pulso'].includes(jogo.fase)) botao = '<button class="primario" disabled>Escolha no mapa</button>';
    else botao = '<button class="primario" disabled>Escolha no painel</button>';

    if (!maoVisivel()) {
      $('#mao').innerHTML = `<div class="mao-escondida">Mãos escondidas enquanto não é a vez de um jogador humano.</div>${botao}`;
      return;
    }

    const recursos = B.recursos.map(id => B.recurso(id, j.recursos[RV.obter(id).motor])).join('');
    $('#mao').innerHTML = `
      <div class="deck-toolbar"><div class="mao-dono" style="--cor:${j.cor}">
        <span class="bolinha"></span><b>${voce(j) ? 'Sua mão' : 'Mão de ' + j.nome}</b>
        <small>${plural(j.pontosTotais, 'ponto', 'pontos')} · ${plural(R.totalRecursos(j.recursos), 'recurso', 'recursos')}</small>
      </div><span class="deck-hint">Recursos do vale</span>
      <button type="button" class="deck-toggle" data-acao="abrir-cartas" aria-haspopup="dialog" aria-expanded="${cartasAbertas?.categoria === 'develops'}" aria-controls="cartas-acao">Develops <b>${j.cartas.length}</b></button>${botao}</div>
      <div id="deck-conteudo" class="deck-content">
        <section class="deck-resources" aria-label="Seus seis recursos">${recursos}</section>
      </div>`;
    if (focoMao) {
      const alvo = [...$('#mao').querySelectorAll('[data-acao]')].find(el => el.dataset.acao === focoMao.acao && el.dataset.valor === focoMao.valor);
      alvo?.focus({preventScroll: true});
      manterCartaVisivel(alvo);
    }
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
      const souAutor = !online || p.de === online.assento;
      if (resposta === true) {
        estado = autor.bot || !souAutor ? '<span class="sim">aceitou</span>'
          : `<button data-acao="fechar-troca" data-valor="${j.id}">Fechar com ${j.nome}</button>`;
      } else if (resposta === false) {
        estado = '<span class="nao">não aceitou</span>';
      } else if (online && j.id !== online.assento) {
        estado = '<span>Aguardando</span>';
      } else {
        const podeAceitar = !online || Object.entries(p.pedido).every(([r, n]) => j.recursos[r] >= n);
        estado = `<button ${podeAceitar ? '' : 'disabled title="Faltam recursos para a troca"'} data-acao="responder" data-jogador="${j.id}" data-valor="sim">Aceitar</button>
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
      ${autor.bot || (online && p.de !== online.assento) ? '' : '<button data-acao="cancelar-troca">Cancelar proposta</button>'}`;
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
    if (atual.bot || (online && !voce(atual))) {
      if (planejando()) return `<p class="dica-agora no-mapa">Planejando ${NOME_MODO[modo]} enquanto ${atual.nome} joga. ${DICA_PLANEJAR}</p>`;
      const convite = podePlanejar() ? ' Enquanto isso, clique numa ação abaixo para ver onde você poderia construir e marcar os seus planos.' : '';
      return `<p class="dica-agora espera">${atual.nome} está jogando${pausado ? ' (em pausa)' : ''}.${convite}</p>`;
    }
    if (!maoVisivel()) return `<p class="dica-agora espera">${vezDe(atual)}.</p>`;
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
        return `<p class="dica-agora">Escolha o setor que o ladrão vai ocupar. A produção local para enquanto o ladrão permanecer lá.${jogo.semRoubo ? '' : ' Se houver um adversário com recursos e construção nesse setor, você rouba 1 recurso.'}</p>`;
      case 'pulso':
        return '<p class="dica-agora">Safra Extra: clique no setor que vai produzir agora.</p>';
      case 'roubar':
        return '<p class="dica-agora">De quem você rouba 1 recurso?</p>' + jogo.alvosRoubo.map(id =>
          `<button class="acao pode" data-acao="roubar" data-valor="${id}"><span class="nome"><b>${jogo.jogadores[id].nome}</b></span>
            <span class="estado">${plural(totalDaMao(jogo.jogadores[id]), 'recurso', 'recursos')} na mão</span></button>`).join('');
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
          : modo === 'expulsar' ? 'Clique na Sentinela que vai expulsar o ladrão. Depois, escolha o novo setor.'
          : modo === 'mover' ? (sentinelaEscolhida
            ? 'Agora clique no destino: um ponto vazio da sua rede ou uma Sentinela rival mais fraca.'
            : 'Clique na Sentinela que vai se mover.')
          : 'Construa e troque livremente. Você pode jogar um Develop por turno. Depois, encerre o turno.';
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
      linhaAcao(eu, { nome: 'Develop', nota: `${baralhoRestante()} no baralho`, acao: 'comprar-carta', custo: R.CUSTOS.carta,
        temOnde: baralhoRestante() > 0, semLugar: 'o baralho acabou' }),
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
      `<li class="${R.temTecnologia(eu, s.tecnologia) ? 'tem' : ''}"><b>${s.nome}</b> ${textoDaMesa(s.premio)} · exige ${R.TECNOLOGIAS[s.tecnologia].nome}${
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
      ${linhaAcao(eu, { nome: 'Expulsar o ladrão', nota: 'desativa a Sentinela', acao: 'modo', valor: 'expulsar', custo: {}, gratis: true,
        temOnde: R.sentinelasParaExpulsar(jogo, id).length > 0,
        semLugar: minhas.length ? 'precisa de uma Sentinela já ativa encostada no setor do ladrão' : semSentinela })}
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
    return `<p class="explica">Quatro melhorias permanentes. Cada pesquisa vale 1 ponto.</p>
      <button type="button" class="research-open" data-acao="abrir-pesquisas" aria-haspopup="dialog" aria-expanded="${cartasAbertas?.categoria === 'pesquisas'}" aria-controls="cartas-acao" ${maoVisivel() ? '' : 'disabled'}>Ver cartas de pesquisa <b>${eu.tecnologias.length}/4</b></button>`;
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
            <div class="destino" title="Entreposto ${letra} (${nomeRecurso(destino.recurso)})">${icone(destino.recurso)}<b>${letra}</b></div>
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
            ? `Trocar ${taxa(troca.dar)} ${nomeRecurso(troca.dar)} por 1 ${nomeRecurso(troca.receber)}${minhaVez ? '' : ' · na sua vez'}`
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
      `<li style="--cor:${jogo.jogadores[e.autor].cor}"><span class="bolinha"></span>${textoDaMesa(e.texto)}</li>`).join('')}</ol>`;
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
        <h2>${vezDe(j)}</h2>
        <p class="explica">${voce(j) ? 'Pegue o dispositivo para jogar.' : 'Passe o dispositivo para ' + j.nome + '.'} A mão só aparece depois da confirmação.</p>
        <button class="primario" data-acao="revelar">${voce(j) ? 'Mostrar minha mão' : 'Sou ' + j.nome + ', mostrar minha mão'}</button>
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
    const linhas = [...jogo.jogadores].sort((a, b) => pontosFinais(b) - pontosFinais(a)).map(j => {
      const reliquias = pontosFinais(j) - j.pontos;
      return `<li style="--cor:${j.cor}"><span class="bolinha"></span><b>${j.nome}</b>
        <small>${reliquias ? `${plural(reliquias, 'Relíquia revelada', 'Relíquias reveladas')}` : ''}</small>
        <span class="pontos">${pontosFinais(j)}</span></li>`;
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
    if (acao === 'fechar-consulta') return fecharConsulta();
    if (acao === 'consultar-carta') return abrirConsulta(null, valor);
    if (acao === 'consultar-recurso') return abrirConsulta(valor);
    if (acao === 'consultar-pesquisa') return abrirConsulta(null, valor, true);
    if (acao === 'abrir-pesquisas') return abrirCartas('pesquisas');
    if (acao === 'abrir-cartas') return abrirCartas();
    if (acao === 'fechar-cartas') return fecharCartas();
    if (acao === 'confirmar-pesquisa') {
      if (!consultaValida() || !consulta.pesquisa) return fecharConsulta(false);
      const tipo = consulta.tipo;
      if (!estadoDaPesquisa(tipo).pode) return desenharConsulta();
      fecharCartas(false);
      agir('pesquisar', [tipo], () => {focarAposPesquisa = true;});
      atualizar();
      botaoDaColecao('pesquisas')?.focus({preventScroll: true});
      return;
    }
    if (acao === 'confirmar-carta') {
      if (!consultaValida() || consulta.recurso || consulta.pesquisa) return fecharConsulta(false);
      // Resolve the current playable copy at confirmation, including server updates.
      const grupo = grupoDaCarta(consulta.tipo);
      if (!grupo.estado.pode) return desenharConsulta();
      const indice = grupo.indice;
      fecharCartas(false);
      modo = null;
      agir('jogarCarta', [indice], () => {
        focarAposCarta = true;
        if (jogo.rotasGratis > 0) {
          modo = R.arestasParaLigacao(jogo, jogadorEmFoco().id, 'rota').length ? 'rota' : 'nave';
          aba = 'construir';
        }
      });
      atualizar();
      if (online) $('#mao .deck-toggle')?.focus({preventScroll: true});
      return;
    }
    if (online?.enviando && acao !== 'aba') return;
    if (online) online.erro = '';
    switch (acao) { // o que vale a qualquer momento
      case 'fechar-fim': fimDispensado = true; return atualizar();
      case 'aba':
        aba = valor; atualizar();
        if (valor === 'pesquisa') abrirCartas('pesquisas');
        return;
      case 'revelar': reveladoPara = humanoAgindo(); return atualizar();
      case 'pausa': pausado = !pausado; return atualizar();
      case 'passo': // passo a passo: o bot faz uma jogada por clique
        if (!online && jogo.fase !== 'fim' && R.jogadorAtual(jogo).bot) Bot.jogar(jogo);
        return atualizar();
      case 'velocidade': {
        const ordem = Object.keys(VELOCIDADES);
        velocidade = ordem[(ordem.indexOf(velocidade) + 1) % ordem.length];
        return atualizar();
      }
      // Responder a uma proposta vale mesmo fora da sua vez.
      case 'responder':
        agir('responderTroca', [Number(botao.dataset.jogador), valor === 'sim']);
        return atualizar();
    }
    // Descartar depois de um 7 também vale fora da sua vez.
    if (acao.startsWith('descarte-')) {
      const quem = humanoAgindo();
      if (jogo.fase !== 'descartar' || quem === null || !maoVisivel()) return;
      if (acao === 'descarte-mais') descarte[valor] = (descarte[valor] || 0) + 1;
      else if (acao === 'descarte-limpar') descarte = {};
      else if (acao === 'descarte-ok') agir('descartar', [quem, descarte], () => { descarte = {}; });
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
      case 'rolar': agir('rolar'); break;
      case 'peca-inicial': pecaInicial = valor; break;
      case 'roubar': agir('roubar', [Number(valor)]); break;
      case 'escolher': agir('escolherRecurso', [valor]); break;
      case 'modo':
        modo = modo === valor ? null : valor;
        sentinelaEscolhida = null;
        naveEscolhida = null;
        break;
      case 'plano-fazer':
        usarPlano(planosDe(eu).find(p => chavePlano(p) === valor));
        break;
      case 'pesquisar': agir('pesquisar', [valor]); break;
      case 'comprar-carta': agir('comprarCarta'); break;
      case 'entregar': agir('entregarContrato', [Number(valor)]); break;
      case 'trocar':
        agir('trocarBanco', [troca.dar, troca.receber], () => {
          const euAgora = jogadorEmFoco();
          if (euAgora.recursos[troca.dar] < R.taxaBanco(jogo, euAgora, troca.dar)) troca.dar = null;
        });
        break;
      case 'propor':
        agir('proporTroca', [oferta.dar, oferta.pedir], () => {
          modo = null;
          if (!online) Bot.responderPropostas(jogo); // os bots respondem na hora
          oferta = { dar: {}, pedir: {} };
        });
        break;
      case 'fechar-troca': agir('fecharTroca', [Number(valor)]); break;
      case 'cancelar-troca': agir('cancelarTroca'); break;
      case 'encerrar':
        agir('encerrarTurno', [], () => {
          modo = null;
          sentinelaEscolhida = null;
          naveEscolhida = null;
          troca = { dar: null, receber: null };
          oferta = { dar: {}, pedir: {} };
          novidades.clear();
          marcos[eu.id] = jogo.eventos;
        });
        break;
    }
    atualizar();
  }

  // ---------- ciclo principal ----------

  function atualizar() {
    const focoPesquisa = document.activeElement?.dataset.acao === 'abrir-pesquisas';
    const focoMapa = $('#tabuleiro').contains(document.activeElement);
    const alvoFocado = focoMapa ? document.activeElement.closest('[data-id]') : null;
    const focoAlvo = alvoFocado ? {id: alvoFocado.dataset.id, tipo: alvoFocado.dataset.tipo} : null;
    // Depois de um 7, os bots descartam na hora; os humanos escolhem no painel.
    if (!online && jogo.fase === 'descartar') Bot.descartar(jogo);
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
    if (focoMapa) {
      const alvo = focoAlvo && [...$('#tabuleiro').querySelectorAll('[data-id][tabindex]')].find(el => el.dataset.id === focoAlvo.id && el.dataset.tipo === focoAlvo.tipo);
      (alvo || $('#tabuleiro')).focus({preventScroll: true});
    }
    desenharMao();
    desenharCartas();
    desenharConsulta();
    desenharPainel();
    if (focoPesquisa || focarAposPesquisa) {
      focarAposPesquisa = false;
      botaoDaColecao('pesquisas')?.focus({preventScroll: true});
    }
    if (online?.enviando || online?.erro) {
      const aviso = document.createElement('p');
      aviso.setAttribute('role', online.erro ? 'alert' : 'status');
      aviso.textContent = online.erro || 'Enviando jogada…';
      $('#painel').prepend(aviso);
    }
    desenharPassagem();
    desenharFim();
    narrar();
    anunciarVez();
    salvarPartida();
    document.dispatchEvent(new CustomEvent('partida:atualizada', {detail: {jogo, modo, foco, maoVisivel: maoVisivel()}}));
    // Online confirmation arrives after the server snapshot. Focus the next
    // decision only after that accepted state has been rendered.
    if (focarAposCarta) {
      focarAposCarta = false;
      if (['pulso', 'anomalia'].includes(jogo.fase)) $('#tabuleiro').focus({preventScroll: true});
      else $('#mao .deck-toggle')?.focus({preventScroll: true});
    }
    clearTimeout(temporizadorBot);
    // Se um bot propôs uma troca e falta um humano responder, o jogo espera o clique.
    const p = jogo.proposta;
    const esperandoHumano = p && p.respostas.some((resposta, id) =>
      resposta === null && id !== p.de && !jogo.jogadores[id].bot);
    const esperandoDescarte = jogo.fase === 'descartar' && humanoAgindo() !== null;
    if (!online && jogo.fase !== 'fim' && R.jogadorAtual(jogo).bot && !pausado && velocidade !== 'passo' && !esperandoHumano && !esperandoDescarte) {
      temporizadorBot = setTimeout(() => {
        Bot.jogar(jogo);
        atualizar();
      }, VELOCIDADES[velocidade]);
    }
  }

  // Os dados do mapa são reproduzíveis pela semente. Guardamos só as peças
  // e o estado da partida, incluindo a posição exata do gerador aleatório.
  const CHAVE_PARTIDA = 'vivelas.expedicao.partida.v1';
  const CHAVE_MENU = 'vivelas.expedicao.menu.v1';
  const FASES = ['preparacao', 'rolar', 'descartar', 'anomalia', 'roubar', 'escolher', 'acoes', 'pulso', 'troca', 'fim'];
  const uint32 = n => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  function assinatura(texto) {
    let soma = 2166136261;
    for (let i = 0; i < texto.length; i++) soma = Math.imul(soma ^ texto.charCodeAt(i), 16777619);
    return soma >>> 0;
  }
  function definirInicio(aberto) {
    if (previaBaralho) return;
    try { localStorage.setItem(CHAVE_MENU, aberto ? '1' : '0'); } catch {}
  }
  function menuSalvo() {
    try { return localStorage.getItem(CHAVE_MENU) === '1'; } catch { return false; }
  }
  function salvarPartida() {
    if (!jogo || online || previaBaralho) return;
    const {setores, mares, entrepostos, vertices, arestas, rng, ...estado} = jogo;
    const construcoes = Object.values(vertices).filter(v => v.dono !== null || v.sentinela)
      .map(({id, dono, nivel, sentinela}) => ({id, dono, nivel, sentinela}));
    const ligacoes = Object.values(arestas).filter(a => a.dono !== null || a.turno != null)
      .map(({id, dono, peca, turno}) => ({id, dono, peca, turno}));
    const ui = {pecaInicial, modo, sentinelaEscolhida, naveEscolhida, aba, troca, oferta, descarte,
      planos, velocidade, pausado, foco, marcos, fimDispensado};
    const payload = JSON.stringify({estado, construcoes, ligacoes, ui, rng: rng.estado()});
    try {
      localStorage.setItem(CHAVE_PARTIDA, JSON.stringify({versao: 1, assinatura: assinatura(payload), payload}));
    } catch {
      document.dispatchEvent(new CustomEvent('partida:gravacao-indisponivel'));
    }
  }
  function lerPartida() {
    try {
      const raw = localStorage.getItem(CHAVE_PARTIDA);
      if (!raw) return null;
      const envelope = JSON.parse(raw);
      if (envelope.versao !== 1 || typeof envelope.payload !== 'string' || assinatura(envelope.payload) !== envelope.assinatura) return null;
      const s = JSON.parse(envelope.payload);
      const {estado: e, ui} = s;
      if (!uint32(s.rng) || !uint32(e.semente) || !Object.hasOwn(R.FORMATOS, e.formato) ||
          !FASES.includes(e.fase) || !Number.isInteger(e.turno) || e.turno < 0 ||
          !Array.isArray(e.jogadores) || e.jogadores.length < 2 || e.jogadores.length > 4 ||
          !e.jogadores[e.atual] || !e.jogadores[ui.foco] || !Object.hasOwn(VELOCIDADES, ui.velocidade)) return null;
      const jogadores = e.jogadores;
      const valido = jogadores.every((j, i) => j.id === i && typeof j.bot === 'boolean' &&
        typeof j.nome === 'string' && j.nome.length > 0 && j.nome.length <= 14 && !/[<>&"']/.test(j.nome) &&
        R.TODOS.every(r => Number.isInteger(j.recursos[r]) && j.recursos[r] >= 0) &&
        j.cartas.every(c => Object.hasOwn(R.CARTAS, c.tipo)) && j.tecnologias.every(t => Object.hasOwn(R.TECNOLOGIAS, t)));
      if (!valido || !Array.isArray(e.diario) || !Array.isArray(e.registro) || !Array.isArray(ui.planos)) return null;
      const base = R.novoJogo({jogadores, semente: e.semente, mapa: e.formato, enxame: !!e.enxame, contratos: !!e.contratos});
      if (!base.setores[e.anomalia] || Object.keys(base).some(k => !['rng', 'setores', 'mares', 'entrepostos', 'vertices', 'arestas'].includes(k) && !Object.hasOwn(e, k))) return null;
      for (const v of s.construcoes) {
        if (!Object.hasOwn(base.vertices, v.id) || (v.dono !== null && !jogadores[v.dono]) ||
            ![0, 1, 2, 3].includes(v.nivel) || (v.sentinela && !jogadores[v.sentinela.dono])) return null;
        Object.assign(base.vertices[v.id], {dono: v.dono, nivel: v.nivel, sentinela: v.sentinela});
      }
      for (const a of s.ligacoes) {
        if (!Object.hasOwn(base.arestas, a.id) || (a.dono === null ? a.peca !== null : !jogadores[a.dono] || !['rota', 'nave'].includes(a.peca))) return null;
        Object.assign(base.arestas[a.id], {dono: a.dono, peca: a.peca});
        if (a.turno != null) base.arestas[a.id].turno = a.turno;
      }
      for (const k of Object.keys(e)) if (Object.hasOwn(base, k) && !['rng', 'setores', 'mares', 'entrepostos', 'vertices', 'arestas'].includes(k)) base[k] = e[k];
      base.rng = Tabuleiro.criarRng(s.rng);
      return {jogo: base, ui};
    } catch { return null; }
  }
  function exibirContinuar() {
    const botao = $('#continuar');
    if (botao) botao.hidden = !lerPartida();
  }
  function continuar() {
    if (previaBaralho) return false;
    if (jogo) return false;
    const salvo = lerPartida();
    if (!salvo) return false;
    const ui = salvo.ui;
    jogo = salvo.jogo;
    ({pecaInicial, modo, sentinelaEscolhida, naveEscolhida, aba, troca, oferta, descarte,
      planos, velocidade, pausado, foco, marcos, fimDispensado} = ui);
    reveladoPara = null; // a passagem entre pessoas precisa de nova confirmação após abrir
    dadosMostrados = '';
    diarioVisto = jogo.eventos;
    turnoAnunciado = -1;
    retrato = null;
    novidades = new Map();
    contadorNovidades = 0;
    $('#narrador').replaceChildren();
    $('#faixa').replaceChildren();
    $('#inicio').classList.add('oculto');
    $('#partida').classList.remove('oculto');
    definirInicio(false);
    atualizar();
    return true;
  }

  montarConfiguracao();
  $('#comecar').addEventListener('click', comecar);
  $('#tabuleiro').addEventListener('click', cliqueTabuleiro);
  $('#palco').addEventListener('mousemove', moverDica);
  $('#palco').addEventListener('mouseleave', () => $('#dica-mapa').classList.add('oculto'));
  for (const id of ['#mesa-ritmo', '#painel', '#mao', '#fim', '#passar', '#consulta-carta', '#cartas-acao']) $(id)?.addEventListener('click', cliqueAcao);

  $('#cartas-acao').addEventListener('cancel', e => { e.preventDefault(); fecharCartas(); });
  $('#consulta-carta').addEventListener('cancel', e => { e.preventDefault(); fecharConsulta(); });

  // Para experimentar pelo console do navegador (F12): VilasEVelas.jogo
  window.VilasEVelas = {
    aplicarOnline,
    get jogo() { return jogo; },
    get online() { return !!online; },
    get modo() { return modo; },
    get pecaInicial() { return pecaInicial; },
    alvos: () => jogo ? alvosValidos() : {vertices: new Set(), arestas: new Set(), setores: new Set(), plano: false},
    executarAlvo,
    atualizar: () => jogo && atualizar(), voltarAoInicio, reiniciarPartida, continuar, temPartida: () => !!lerPartida(),
  };
  $('#continuar')?.addEventListener('click', continuar);
  exibirContinuar();
  if (!menuSalvo()) continuar();
})();
