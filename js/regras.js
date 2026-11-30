// Vilas e Velas — motor de regras.
// Tudo aqui é lógica pura: recebe o estado do jogo, valida a jogada e altera o estado.
// Não toca na tela. Isso permite reaproveitar o motor num servidor (multiplayer online)
// ou rodar milhares de partidas de bots para balancear o jogo.
const Regras = (() => {
  const Tab = (typeof module !== 'undefined' && module.exports) ? require('./tabuleiro.js') : Tabuleiro;

  // Recursos básicos (entram nos custos e no banco) e o Ouro, que é coringa.
  const RECURSOS = ['concreto', 'minerio', 'cereal', 'flora', 'comida'];
  const TODOS = [...RECURSOS, 'ouro'];
  const NOMES = {
    concreto: 'Pedra', minerio: 'Barro', cereal: 'Feno', flora: 'Madeira', comida: 'Ovelha', ouro: 'Ouro',
  };
  const NOMES_SETOR = {
    concreto: 'Pedreira',
    minerio: 'Barreiro',
    cereal: 'Campina',
    flora: 'Floresta',
    comida: 'Pasto',
    ouro: 'Garimpo',
    vazio: 'Deserto',
  };
  const CORES = ['#ff5d73', '#4db5ff', '#ffd23f', '#f4f1ff'];

  const CUSTOS = {
    rota: { flora: 1, minerio: 1 },      // ligação por terra (aresta que encosta numa ilha)
    nave: { flora: 1, comida: 1 },       // Barco, ligação pelo mar: madeira e mantimentos
    posto: { flora: 1, minerio: 1, comida: 1, cereal: 1 },
    cidadela: { concreto: 3, cereal: 2 },
    carta: { concreto: 1, comida: 1, cereal: 1 },
    // Só com o módulo Bando:
    // Os custos da defesa e das tecnologias foram calibrados por simulação (centenas de partidas
    // de bots) para que os cinco recursos sejam aproveitados na mesma proporção.
    sentinela: { concreto: 1, comida: 1 },           // recruta uma Sentinela (entra inativa)
    ativar: { cereal: 1 },                           // só Sentinela ativa defende e age
    promover: { concreto: 1, comida: 1 },            // sobe 1 nível (o nível 3 exige Abrigos)
    bastiao: { minerio: 2, comida: 2 },              // fortifica um Cabeçote: o Bando não o derruba
  };

  // Módulo Bando (opcional): um bando de saqueadores que se aproxima e ataca de tempos em tempos.
  // Junto com os dados de produção rola um dado de evento. Metade das faces aproxima o Bando;
  // as outras são Sinais que premiam quem investiu em tecnologia e em Cabeçotes.
  const PASSOS_ENXAME = 6;    // avanços até o ataque
  const NIVEL_MAXIMO = 3;     // níveis de Sentinela
  const PONTOS_DEFENSOR = 1;  // para quem mais contribuiu numa defesa vitoriosa
  const FACES_EVENTO = ['enxame', 'enxame', 'enxame', 'comercio', 'ciencia', 'defesa'];
  const SINAIS = {
    comercio: { nome: 'Sinal de Comércio', tecnologia: 'mercado', premio: '+1 Ouro' },
    ciencia: { nome: 'Sinal de Ciência', tecnologia: 'sondas', premio: '+1 carta de ação' },
    defesa: { nome: 'Sinal de Defesa', tecnologia: 'escudos', premio: '1 Sentinela ativada de graça' },
  };

  // Módulo Contratos (opcional): os entrepostos encomendam cargas.
  const CONTRATOS_ABERTOS = 3; // quantos contratos ficam à vista
  const PRAZO_CONTRATO = 5;    // rodadas até um contrato vencer e ser trocado por outro

  // Trocas com o banco: 4 iguais por 1. Com Mercado, 3 por 1.
  // Quem tem construção num entreposto troca aquele recurso a 2 por 1.
  const LIMITE_MAO = 7; // quando sai 7, quem tem mais recursos do que isso descarta a metade
  const TAXA_OURO = 2;  // 2 Ouro valem 1 recurso básico à escolha
  const TAXA_BANCO = 4;
  const TAXA_MERCADO = 3;
  const TAXA_ENTREPOSTO = 2;

  // O bot difícil joga como o normal, mas começa a partida com estes recursos a mais.
  const BONUS_DIFICIL = { flora: 1, minerio: 1, cereal: 1, comida: 1 };

  const TECNOLOGIAS = {
    propulsao: {
      nome: 'Engenharia',
      custo: { concreto: 2, minerio: 3 },
      descricao: 'Rotas custam só 1 Barro e Barcos só 1 Madeira.',
    },
    escudos: {
      nome: 'Abrigos',
      custo: { minerio: 2, cereal: 2, comida: 1 },
      descricao: 'A cavalaria real não bloqueia sua produção e ninguém rouba de você.',
    },
    mercado: {
      nome: 'Mercado',
      custo: { concreto: 2, flora: 3 },
      descricao: 'Troca com o banco a 3:1 em vez de 4:1.',
    },
    sondas: {
      nome: 'Batedores',
      custo: { cereal: 3, concreto: 2 },
      descricao: 'No seu turno, se os dados não renderem nada a você, pegue 1 recurso à escolha.',
    },
  };

  // Baralho de cartas de ação. "passiva" = nunca é jogada, só conta pontos.
  const CARTAS = {
    pulso: {
      nome: 'Safra Extra', quantidade: 5,
      descricao: 'Escolha um setor: ele produz agora, como se o número dele tivesse saído.',
    },
    desvio: {
      nome: 'Vento Forte', quantidade: 4,
      descricao: 'Mova a cavalaria real para qualquer setor, sem roubar.',
    },
    contrabando: {
      nome: 'Pedágio', quantidade: 3,
      descricao: 'Pegue 1 recurso aleatório de cada rival.',
    },
    veio: {
      nome: 'Pepita', quantidade: 4,
      descricao: 'Receba 4 Ouro (cobrem 2 recursos à sua escolha).',
    },
    fantasma: {
      nome: 'Mutirão', quantidade: 4,
      descricao: 'Construa 1 Rota ou 1 Barco sem pagar.',
    },
    reliquia: {
      nome: 'Relíquia', quantidade: 4, passiva: true,
      descricao: 'Vale 1 ponto. Fica escondida dos rivais até o fim.',
    },
  };

  const LIMITES = { rotas: 15, naves: 10, postos: 5, cidadelas: 4, bastioes: 2, sentinelas: 4 };
  const PONTOS_VITORIA = 12;
  const REDE_MINIMA = 5; // ligações (Rotas + Barcos) necessárias para disputar a Maior Rede
  const PONTOS_REDE = 2;
  const PONTOS_PIONEIRO = 1; // por ilha nova onde o jogador funda uma construção

  // ---------- utilidades ----------

  const maoVazia = () => ({ concreto: 0, minerio: 0, cereal: 0, flora: 0, comida: 0, ouro: 0 });
  const totalRecursos = mao => TODOS.reduce((s, r) => s + mao[r], 0);
  const jogadorAtual = jogo => jogo.jogadores[jogo.atual];
  const temTecnologia = (jogador, tec) => jogador.tecnologias.includes(tec);

  // O jogador tem Casa ou Cabeçote num entreposto desse recurso?
  const temEntreposto = (jogo, jogador, recurso) => jogo.entrepostos.some(e =>
    e.recurso === recurso && e.vertices.some(id => jogo.vertices[id].dono === jogador.id));

  // Quantos desse recurso o jogador entrega ao banco para receber 1 de outro.
  function taxaBanco(jogo, jogador, recurso) {
    if (temEntreposto(jogo, jogador, recurso)) return TAXA_ENTREPOSTO;
    return temTecnologia(jogador, 'mercado') ? TAXA_MERCADO : TAXA_BANCO;
  }

  // Custo de uma ligação: peca 'rota' ou 'nave'.
  // A carta Rota Fantasma deixa a próxima de graça.
  function custoLigacao(jogo, jogador, peca) {
    if (jogo.rotasGratis > 0) return {};
    const propulsao = temTecnologia(jogador, 'propulsao');
    if (peca === 'nave') return propulsao ? { flora: 1 } : CUSTOS.nave;
    return propulsao ? { minerio: 1 } : CUSTOS.rota;
  }

  // Quantos recursos básicos faltam para pagar um custo. O Ouro cobre o que faltar,
  // à razão de TAXA_OURO de Ouro por recurso.
  const faltaPara = (jogador, custo) =>
    RECURSOS.reduce((s, r) => s + Math.max(0, (custo[r] || 0) - jogador.recursos[r]), 0);
  const coringas = jogador => Math.floor(jogador.recursos.ouro / TAXA_OURO); // recursos que o Ouro dele cobre
  const podePagar = (jogador, custo) => faltaPara(jogador, custo) <= coringas(jogador);

  // Paga com o que tem e completa com Ouro. Devolve quanto Ouro foi usado.
  function pagar(jogador, custo) {
    let ouro = 0;
    for (const r of RECURSOS) {
      const preco = custo[r] || 0;
      const usar = Math.min(preco, jogador.recursos[r]);
      jogador.recursos[r] -= usar;
      jogador.gasto[r] += usar;
      ouro += (preco - usar) * TAXA_OURO;
    }
    jogador.gasto.ouro += ouro;
    jogador.recursos.ouro -= ouro;
    return ouro;
  }
  const notaOuro = ouro => (ouro ? ` (usou ${ouro} Ouro)` : '');

  // O registro é o texto corrido; o diário guarda também em que turno foi e de quem era a vez,
  // para a interface mostrar o que cada jogador fez.
  function registrar(jogo, texto) {
    jogo.registro.push(texto);
    if (jogo.registro.length > 200) jogo.registro.shift();
    jogo.diario.push({ n: jogo.eventos++, turno: jogo.turno, autor: jogo.atual, texto });
    if (jogo.diario.length > 400) jogo.diario.shift();
  }

  const descreverMao = mao => TODOS.filter(r => mao[r] > 0).map(r => `${mao[r]} ${NOMES[r]}`).join(', ');
  const nomeSetor = s => (s.numero ? `${NOMES_SETOR[s.tipo]} ${s.numero}` : 'o Deserto');

  function resumoGanhos(jogo, ganhos) {
    return jogo.jogadores
      .filter(p => totalRecursos(ganhos[p.id]) > 0)
      .map(p => `${p.nome} +${descreverMao(ganhos[p.id])}`)
      .join(' · ') || 'Ninguém produziu.';
  }

  // ---------- criação da partida ----------

  function novoJogo(config) {
    const rng = config.semente != null ? Tab.criarRng(config.semente) : Math.random;
    // Estilo do arquipélago: o pedido na configuração ou, em partida nova, um sorteado pela semente.
    const estilo = Object.hasOwn(Tab.ESTILOS, config.estilo || '') ? config.estilo
      : Tab.sortearEstilo(config.semente != null ? config.semente : Math.floor(Math.random() * 0x100000000));
    const tab = Tab.criarTabuleiro(rng, config.mapa, estilo);
    const n = config.jogadores.length;

    // Ordem "cobra": 1, 2, 3 ... 3, 2, 1. Quem começa por último escolhe duas vezes seguidas.
    const ordem = [];
    for (let i = 0; i < n; i++) ordem.push(i);
    for (let i = n - 1; i >= 0; i--) ordem.push(i);

    const baralho = [];
    for (const [tipo, carta] of Object.entries(CARTAS)) {
      for (let i = 0; i < carta.quantidade; i++) baralho.push(tipo);
    }
    Tab.embaralhar(baralho, rng);

    const jogo = {
      semente: config.semente,
      formato: tab.formato,
      estilo: tab.estilo,
      setores: tab.setores,
      mares: tab.mares,
      vertices: tab.vertices,
      arestas: tab.arestas,
      entrepostos: tab.entrepostos,
      rng,
      baralho,
      jogadores: config.jogadores.map((j, i) => ({
        id: i,
        nome: j.nome,
        bot: !!j.bot,
        nivel: j.bot ? (['facil', 'dificil'].includes(j.nivel) ? j.nivel : 'normal') : null, // força do bot
        cor: CORES[i],
        recursos: Object.assign(maoVazia(), j.bot && j.nivel === 'dificil' ? BONUS_DIFICIL : null),
        // Contadores para medir o equilíbrio dos recursos (não afetam as regras):
        produzido: maoVazia(), // o que os dados renderam
        gasto: maoVazia(),     // o que pagou em compras
        despejado: maoVazia(), // o que entregou ao banco em trocas
        tecnologias: [],
        cartas: [],      // cartas de ação na mão: { tipo, turno em que foi comprada }
        defesas: 0,      // vezes em que foi o maior defensor contra o Bando (módulo Bando)
        entregas: 0,     // contratos cumpridos (módulo Contratos)
        pontosContratos: 0,
        ilhasNatais: [], // ilhas onde ficaram as Casas iniciais
        pioneiro: 0,     // ilhas novas alcançadas depois da preparação
        pontos: 0,       // pontos visíveis a todos
        pontosTotais: 0, // pontos visíveis + Relíquias escondidas
        maiorRede: 0,
      })),
      // fases: preparacao → (rolar → [descartar → anomalia → roubar | escolher] → acoes)* → fim
      // dentro de 'acoes', uma carta pode abrir as fases 'pulso' ou 'anomalia' e voltar,
      // e uma proposta de troca abre a fase 'troca' e volta.
      fase: 'preparacao',
      etapa: 'posto', // dentro da preparação: 'posto' ou 'rota'
      ordemPreparacao: ordem,
      indicePreparacao: 0,
      atual: 0,
      turno: 0,
      dados: null,
      anomalia: tab.setores.find(s => s.tipo === 'vazio').id,
      donoRede: null,
      // Módulo Bando: null quando desligado.
      // passo: quanto o Bando já avançou; dado: última face do dado de evento;
      // ultimo: resumo do último ataque, para a interface mostrar.
      enxame: config.enxame ? { passo: 0, ataques: 0, dado: null, ultimo: null } : null,
      // Módulo Contratos: null quando desligado.
      contratos: config.contratos && tab.entrepostos.length
        ? { abertos: [], proximoId: 1, entregouNoTurno: false } : null,
      escolhasPendentes: 0,
      descartes: {},      // depois de um 7: id do jogador → quantos recursos ainda deve descartar
      alvosRoubo: [],
      ultimoPosto: null,
      ultimoRoubo: null,
      proposta: null,       // troca entre jogadores em aberto: { de, oferta, pedido, respostas }
      propostasNoTurno: 0,
      cartaJogada: false, // só uma carta de ação por turno
      rotasGratis: 0,
      naveMovida: false,  // só se move um Barco por turno
      semRoubo: false,    // a carta Desvio move a cavalaria real sem roubar
      vencedor: null,
      registro: [],
      diario: [],            // { n, turno, autor, texto }
      eventos: 0,            // contador de entradas do diário
      ultimaProducao: null,  // { turno, ganhos } da última rolagem que produziu
      rolagens: Array(11).fill(0), // quantas vezes saiu cada soma, do 2 (posição 0) ao 12 (posição 10)
    };
    // Sentinela parada no vértice: { dono, nivel, ativa, turno em que foi ativada } ou null.
    for (const v of Object.values(jogo.vertices)) v.sentinela = null;
    registrar(jogo, 'Preparação: cada jogador coloca 2 Casas e 2 ligações.');
    // Os contratos já ficam à vista na preparação, para pesar na escolha de onde começar.
    if (jogo.contratos) {
      while (jogo.contratos.abertos.length < CONTRATOS_ABERTOS) jogo.contratos.abertos.push(novoContrato(jogo));
    }
    return jogo;
  }

  // ---------- consultas (o que é permitido agora?) ----------

  // Um vértice está livre se toca alguma ilha (não se constrói em mar aberto)
  // e ninguém construiu nele nem em nenhum vértice vizinho. Uma Sentinela parada ali
  // (de qualquer jogador) também ocupa o ponto.
  function verticeLivre(jogo, v) {
    return v.dono === null && !v.sentinela && v.setores.length > 0
      && v.vizinhos.every(id => jogo.vertices[id].dono === null);
  }

  function contarPecas(jogo, jogadorId) {
    const pecas = { rotas: 0, naves: 0, postos: 0, cidadelas: 0, bastioes: 0 };
    for (const v of Object.values(jogo.vertices)) {
      if (v.dono !== jogadorId) continue;
      if (v.nivel === 1) pecas.postos++;
      else if (v.nivel === 2) pecas.cidadelas++;
      else if (v.nivel === 3) pecas.bastioes++;
    }
    for (const a of Object.values(jogo.arestas)) {
      if (a.dono !== jogadorId) continue;
      if (a.peca === 'nave') pecas.naves++;
      else pecas.rotas++;
    }
    return pecas;
  }

  // Na preparação ninguém começa numa ilhota: é lá que fica o Ouro, e só se chega de Barco.
  function verticesIniciais(jogo) {
    return Object.values(jogo.vertices).filter(v => verticeLivre(jogo, v) && !jogo.setores[v.setores[0]].ilhota);
  }

  // A aresta aceita essa peça? Rota pede terra de pelo menos um lado; Barco pede mar de pelo menos um.
  const aceita = (aresta, peca) => (peca === 'nave' ? aresta.agua : aresta.terra);

  // Na preparação, a ligação sai da Casa recém-fundada. Na costa pode ser um Barco.
  function arestasIniciais(jogo, peca = 'rota') {
    const v = jogo.vertices[jogo.ultimoPosto];
    return v ? v.arestas.map(id => jogo.arestas[id]).filter(a => a.dono === null && aceita(a, peca)) : [];
  }

  // Onde se pode construir uma ligação:
  //   - a aresta precisa estar vazia e aceitar a peça;
  //   - a peça precisa encostar numa construção sua, ou em outra peça sua DO MESMO TIPO
  //     (Rota continua Rota, Barco continua Barco);
  //   - para passar de Rota o Barco, ou o contrário, tem de haver uma construção sua no ponto de junção;
  //   - não se passa por um ponto ocupado pela construção ou pela Sentinela de outro jogador.
  const sentinelaRival = (v, jogadorId) => !!v.sentinela && v.sentinela.dono !== jogadorId;

  function arestaValida(jogo, jogadorId, aresta, peca) {
    if (aresta.dono !== null || !aceita(aresta, peca)) return false;
    return [aresta.a, aresta.b].some(vid => {
      const v = jogo.vertices[vid];
      if (v.dono === jogadorId) return true;
      if (v.dono !== null || sentinelaRival(v, jogadorId)) return false;
      return v.arestas.some(id => id !== aresta.id
        && jogo.arestas[id].dono === jogadorId && jogo.arestas[id].peca === peca);
    });
  }

  // Arestas onde o jogador pode pôr uma Rota (peca 'rota') ou um Barco (peca 'nave').
  function arestasParaLigacao(jogo, jogadorId, peca) {
    const pecas = contarPecas(jogo, jogadorId);
    if ((peca === 'nave' ? pecas.naves : pecas.rotas) >= (peca === 'nave' ? LIMITES.naves : LIMITES.rotas)) return [];
    return Object.values(jogo.arestas).filter(a => arestaValida(jogo, jogadorId, a, peca));
  }

  // Todas as ligações possíveis agora, dos dois tipos: lista de { aresta, peca }.
  function ligacoesPossiveis(jogo, jogadorId) {
    return ['rota', 'nave'].flatMap(peca =>
      arestasParaLigacao(jogo, jogadorId, peca).map(aresta => ({ aresta, peca })));
  }

  function verticesParaPosto(jogo, jogadorId) {
    if (contarPecas(jogo, jogadorId).postos >= LIMITES.postos) return [];
    return Object.values(jogo.vertices).filter(v =>
      verticeLivre(jogo, v) && v.arestas.some(id => jogo.arestas[id].dono === jogadorId));
  }

  function postosParaEvoluir(jogo, jogadorId) {
    if (contarPecas(jogo, jogadorId).cidadelas >= LIMITES.cidadelas) return [];
    return Object.values(jogo.vertices).filter(v => v.dono === jogadorId && v.nivel === 1);
  }

  const podeSerRoubado = jogador => totalRecursos(jogador.recursos) > 0 && !temTecnologia(jogador, 'escudos');

  // A carta nessa posição da mão do jogador da vez pode ser jogada agora?
  function cartaJogavel(jogo, indice) {
    const j = jogadorAtual(jogo);
    const carta = j.cartas[indice];
    if (jogo.fase !== 'acoes' || jogo.cartaJogada || !carta) return false;
    if (CARTAS[carta.tipo].passiva || carta.turno === jogo.turno) return false; // não vale no turno da compra
    if (carta.tipo === 'fantasma') return ligacoesPossiveis(jogo, j.id).length > 0;
    if (carta.tipo === 'contrabando') return jogo.jogadores.some(p => p.id !== j.id && podeSerRoubado(p));
    return true;
  }

  // ---------- pontuação ----------

  // Maior caminho contínuo de ligações: uma linha só, sem contar ramificações e sem passar
  // duas vezes pela mesma peça (voltas contam). A construção ou a Sentinela de um rival
  // interrompe o caminho, e Rota só emenda em Barco onde houver uma construção do próprio jogador.
  function tamanhoRede(jogo, jogadorId) {
    const usadas = new Set();
    let maior = 0;
    // Segue em frente a partir de "verticeId", por onde a peça "aresta" acabou de chegar.
    function andar(aresta, verticeId, comprimento) {
      if (comprimento > maior) maior = comprimento;
      const v = jogo.vertices[verticeId];
      if ((v.dono !== null && v.dono !== jogadorId) || sentinelaRival(v, jogadorId)) return;
      for (const id of v.arestas) {
        const outra = jogo.arestas[id];
        if (outra.dono !== jogadorId || usadas.has(id)) continue;
        if (v.dono !== jogadorId && outra.peca !== aresta.peca) continue;
        usadas.add(id);
        andar(outra, outra.a === verticeId ? outra.b : outra.a, comprimento + 1);
        usadas.delete(id);
      }
    }
    for (const a of Object.values(jogo.arestas)) {
      if (a.dono !== jogadorId) continue;
      usadas.add(a.id);
      andar(a, a.a, 1);
      andar(a, a.b, 1);
      usadas.delete(a.id);
    }
    return maior;
  }

  // Em quais ilhas o jogador tem alguma construção.
  function ilhasOcupadas(jogo, jogadorId) {
    const ilhas = new Set();
    for (const v of Object.values(jogo.vertices)) {
      if (v.dono === jogadorId) ilhas.add(jogo.setores[v.setores[0]].ilha);
    }
    return [...ilhas];
  }

  // Título disputado (Maior Rede): fica com quem tem o maior valor, a partir de um mínimo.
  // Em empate, quem já tinha o título fica com ele; se ninguém tinha, ninguém leva.
  function donoDoTitulo(jogo, donoAtualId, valorDe, minimo) {
    const melhor = Math.max(...jogo.jogadores.map(valorDe));
    if (melhor < minimo) return null;
    if (donoAtualId !== null && valorDe(jogo.jogadores[donoAtualId]) === melhor) return donoAtualId;
    const lideres = jogo.jogadores.filter(j => valorDe(j) === melhor);
    return lideres.length === 1 ? lideres[0].id : null;
  }

  function atualizarPontuacao(jogo) {
    for (const j of jogo.jogadores) j.maiorRede = tamanhoRede(jogo, j.id);

    const donoRede = donoDoTitulo(jogo, jogo.donoRede, j => j.maiorRede, REDE_MINIMA);
    if (donoRede !== jogo.donoRede) {
      jogo.donoRede = donoRede;
      if (donoRede !== null) registrar(jogo, `${jogo.jogadores[donoRede].nome} agora tem a Maior Rede (+${PONTOS_REDE}).`);
    }

    for (const j of jogo.jogadores) {
      const pecas = contarPecas(jogo, j.id);
      j.pioneiro = ilhasOcupadas(jogo, j.id).filter(ilha => !j.ilhasNatais.includes(ilha)).length;
      j.pontos = pecas.postos + 2 * pecas.cidadelas + 3 * pecas.bastioes + j.tecnologias.length
        + j.pioneiro * PONTOS_PIONEIRO
        + (jogo.donoRede === j.id ? PONTOS_REDE : 0)
        + j.defesas * PONTOS_DEFENSOR
        + j.pontosContratos;
      j.pontosTotais = j.pontos + j.cartas.filter(c => c.tipo === 'reliquia').length;
    }

    // Só se vence no próprio turno.
    if (jogo.fase !== 'preparacao' && jogo.fase !== 'fim') {
      const a = jogadorAtual(jogo);
      if (a.pontosTotais >= PONTOS_VITORIA) {
        jogo.fase = 'fim';
        jogo.vencedor = a.id;
        registrar(jogo, `${a.nome} venceu com ${a.pontosTotais} pontos!`);
      }
    }
  }

  // ---------- preparação ----------

  function colocarPostoInicial(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    if (jogo.fase !== 'preparacao' || jogo.etapa !== 'posto' || !v || !verticeLivre(jogo, v)) return false;
    const j = jogadorAtual(jogo);
    v.dono = j.id;
    v.nivel = 1;
    jogo.ultimoPosto = verticeId;
    jogo.etapa = 'rota';
    const ilha = jogo.setores[v.setores[0]].ilha;
    if (!j.ilhasNatais.includes(ilha)) j.ilhasNatais.push(ilha);
    // A segunda Casa já rende 1 recurso de cada setor vizinho.
    if (jogo.indicePreparacao >= jogo.jogadores.length) {
      for (const sid of v.setores) {
        const s = jogo.setores[sid];
        if (s.tipo !== 'vazio') j.recursos[s.tipo]++;
      }
    }
    registrar(jogo, `${j.nome} fundou uma Casa.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function colocarRotaInicial(jogo, arestaId, peca = 'rota') {
    const a = jogo.arestas[arestaId];
    if (jogo.fase !== 'preparacao' || jogo.etapa !== 'rota' || !a) return false;
    if (!arestasIniciais(jogo, peca).includes(a)) return false;
    a.dono = jogo.atual;
    a.peca = peca;
    jogo.indicePreparacao++;
    if (jogo.indicePreparacao >= jogo.ordemPreparacao.length) {
      jogo.fase = 'rolar';
      jogo.atual = 0;
      jogo.turno = 1;
      jogo.ultimoPosto = null;
      registrar(jogo, 'A disputa pelo arquipélago começou!');
    } else {
      jogo.atual = jogo.ordemPreparacao[jogo.indicePreparacao];
      jogo.etapa = 'posto';
    }
    atualizarPontuacao(jogo);
    return true;
  }

  // ---------- turno ----------

  // Faz os setores da lista produzirem. Casa rende 1; Cabeçote e Bastião rendem 2.
  function produzir(jogo, setores) {
    const ganhos = jogo.jogadores.map(maoVazia);
    for (const s of setores) {
      if (s.tipo === 'vazio') continue;
      for (const vid of s.vertices) {
        const v = jogo.vertices[vid];
        if (v.dono === null) continue;
        const dono = jogo.jogadores[v.dono];
        if (s.id === jogo.anomalia && !temTecnologia(dono, 'escudos')) continue;
        const rende = Math.min(v.nivel, 2);
        ganhos[dono.id][s.tipo] += rende;
        dono.recursos[s.tipo] += rende;
        dono.produzido[s.tipo] += rende;
      }
    }
    return ganhos;
  }

  // ---------- módulo Bando ----------
  // O Bando se aproxima a cada face "enxame" do dado de evento e, ao chegar, ataca.
  // A força do ataque é o número de Cabeçotes e Bastiões no mapa; a defesa é a soma dos
  // níveis das Sentinelas ATIVAS de todos os jogadores. Todos defendem juntos:
  //   - defesa >= força: quem mais contribuiu ganha 1 ponto de Defensor (em empate, 1 carta cada);
  //   - defesa <  força: quem menos contribuiu, entre os que têm Cabeçote, perde um (vira Casa).
  // Depois do ataque todas as Sentinelas ficam inativas e o Bando volta ao início.

  const sentinelasDe = (jogo, jogadorId) =>
    Object.values(jogo.vertices).filter(v => v.sentinela && v.sentinela.dono === jogadorId);
  const cidadesDe = (jogo, jogadorId) =>
    Object.values(jogo.vertices).filter(v => v.dono === jogadorId && v.nivel >= 2).length;
  const forcaBando = jogo =>
    Object.values(jogo.vertices).filter(v => v.dono !== null && v.nivel >= 2).length;
  const contribuicao = (jogo, jogadorId) =>
    sentinelasDe(jogo, jogadorId).reduce((s, v) => s + (v.sentinela.ativa ? v.sentinela.nivel : 0), 0);
  const defesaTotal = jogo => jogo.jogadores.reduce((s, j) => s + contribuicao(jogo, j.id), 0);

  // Quanto um ponto produz: soma das chances (em 36) dos setores ao redor.
  const valorDoPonto = (jogo, v) => v.setores.reduce((s, sid) => {
    const numero = jogo.setores[sid].numero;
    return s + (numero ? 6 - Math.abs(7 - numero) : 0);
  }, 0);

  function cartaGratis(jogo, jogador) {
    if (!jogo.baralho.length) return false;
    jogador.cartas.push({ tipo: jogo.baralho.pop(), turno: jogo.turno });
    return true;
  }

  function ataqueDoBando(jogo) {
    const e = jogo.enxame;
    const forca = forcaBando(jogo);
    const partes = jogo.jogadores.map(j => contribuicao(jogo, j.id));
    const defesa = partes.reduce((a, b) => a + b, 0);
    const resultado = { turno: jogo.turno, forca, defesa, partes, venceu: defesa >= forca, defensor: null, premiados: [], perdas: [] };
    e.passo = 0;
    e.ultimo = resultado;
    if (forca === 0) {
      registrar(jogo, 'O Bando chegou, não achou nenhum Cabeçote para atacar e recuou.');
      return;
    }
    e.ataques++;
    const placar = `defesa ${defesa} contra força ${forca}`;
    if (resultado.venceu) {
      const maior = Math.max(...partes);
      const lideres = jogo.jogadores.filter(j => partes[j.id] === maior);
      if (lideres.length === 1) {
        lideres[0].defesas++;
        resultado.defensor = lideres[0].id;
        registrar(jogo, `Ataque do Bando repelido (${placar}). ${lideres[0].nome} foi quem mais defendeu: Defensor +${PONTOS_DEFENSOR}.`);
      } else {
        resultado.premiados = lideres.filter(j => cartaGratis(jogo, j)).map(j => j.id);
        registrar(jogo, `Ataque do Bando repelido (${placar}). ${lideres.map(j => j.nome).join(' e ')} empataram na defesa${
          resultado.premiados.length ? ' e compram 1 carta de ação cada' : ''}.`);
      }
    } else {
      // Perde quem menos defendeu entre os que têm Cabeçote para perder. Bastião é imune.
      const cidadelas = j => Object.values(jogo.vertices).filter(v => v.dono === j.id && v.nivel === 2);
      const expostos = jogo.jogadores.filter(j => cidadelas(j).length);
      const menor = Math.min(...expostos.map(j => partes[j.id]));
      for (const j of expostos.filter(p => partes[p.id] === menor)) {
        // Cai o Cabeçote que menos produz.
        const alvo = cidadelas(j).reduce((a, b) => (valorDoPonto(jogo, b) < valorDoPonto(jogo, a) ? b : a));
        alvo.nivel = 1;
        resultado.perdas.push({ jogador: j.id, vertice: alvo.id });
      }
      const nomes = resultado.perdas.map(p => jogo.jogadores[p.jogador].nome).join(' e ');
      registrar(jogo, `O Bando venceu (${placar}). ${nomes
        ? `${nomes} ${resultado.perdas.length > 1 ? 'perderam' : 'perdeu'} um Cabeçote, que voltou a ser Casa.`
        : 'Só havia Bastiões: nada foi derrubado.'}`);
    }
    for (const v of Object.values(jogo.vertices)) if (v.sentinela) v.sentinela.ativa = false;
  }

  // Sinal: premia quem pesquisou a tecnologia do sinal, desde que o dado vermelho
  // (o primeiro dado de produção) não passe do número de Cabeçotes e Bastiões do jogador + 1.
  function sinal(jogo, face) {
    const s = SINAIS[face];
    const vermelho = jogo.dados[0];
    const premiados = [];
    for (let i = 0; i < jogo.jogadores.length; i++) {
      const j = jogo.jogadores[(jogo.atual + i) % jogo.jogadores.length];
      if (!temTecnologia(j, s.tecnologia) || vermelho > cidadesDe(jogo, j.id) + 1) continue;
      if (face === 'comercio') {
        j.recursos.ouro++;
      } else if (face === 'ciencia') {
        if (!cartaGratis(jogo, j)) continue;
      } else {
        const paradas = sentinelasDe(jogo, j.id).filter(v => !v.sentinela.ativa);
        if (!paradas.length) continue;
        const alvo = paradas.reduce((a, b) => (b.sentinela.nivel > a.sentinela.nivel ? b : a));
        alvo.sentinela.ativa = true;
        alvo.sentinela.turno = jogo.turno;
      }
      premiados.push(j.nome);
    }
    if (premiados.length) registrar(jogo, `${s.nome} (dado vermelho ${vermelho}): ${s.premio} para ${premiados.join(' e ')}.`);
  }

  // Rola o dado de evento. Devolve uma nota curta para o registro da rolagem.
  function rolarEvento(jogo) {
    const e = jogo.enxame;
    e.dado = FACES_EVENTO[Math.floor(jogo.rng() * FACES_EVENTO.length)];
    if (e.dado !== 'enxame') return '';
    e.passo++;
    if (e.passo < PASSOS_ENXAME) return ` — o Bando avançou (${e.passo}/${PASSOS_ENXAME})`;
    ataqueDoBando(jogo);
    return '';
  }

  // --- Sentinelas ---

  // Onde recrutar: num ponto vazio (sem construção e sem Sentinela) encostado numa ligação sua.
  // A regra de distância das construções não vale para Sentinelas.
  function verticesParaSentinela(jogo, jogadorId) {
    if (!jogo.enxame || sentinelasDe(jogo, jogadorId).length >= LIMITES.sentinelas) return [];
    return Object.values(jogo.vertices).filter(v => v.dono === null && !v.sentinela
      && v.arestas.some(id => jogo.arestas[id].dono === jogadorId));
  }

  const sentinelasParaAtivar = (jogo, jogadorId) =>
    sentinelasDe(jogo, jogadorId).filter(v => !v.sentinela.ativa);

  // Cada Sentinela sobe no máximo 1 nível por turno. O nível 3 exige a tecnologia Abrigos.
  function sentinelasParaPromover(jogo, jogadorId) {
    const teto = temTecnologia(jogo.jogadores[jogadorId], 'escudos') ? NIVEL_MAXIMO : NIVEL_MAXIMO - 1;
    return sentinelasDe(jogo, jogadorId).filter(v => v.sentinela.nivel < teto && v.sentinela.promovida !== jogo.turno);
  }

  // Só age a Sentinela que já estava ativa antes deste turno.
  const sentinelasProntas = (jogo, jogadorId) =>
    sentinelasDe(jogo, jogadorId).filter(v => v.sentinela.ativa && v.sentinela.turno !== jogo.turno);

  // Pontos alcançáveis a partir de "origem" andando pelas ligações de "donoId",
  // sem atravessar construção nem Sentinela de rival. "visitar" recebe cada ponto alcançado
  // (inclusive os ocupados por rival, onde a caminhada para) na ordem do mais perto ao mais longe.
  function percorrerRede(jogo, origem, donoId, visitar) {
    const vistos = new Set([origem.id]);
    const fila = [origem];
    while (fila.length) {
      const v = fila.shift();
      for (const id of v.arestas) {
        const a = jogo.arestas[id];
        if (a.dono !== donoId) continue;
        const outro = jogo.vertices[a.a === v.id ? a.b : a.a];
        if (vistos.has(outro.id)) continue;
        vistos.add(outro.id);
        const rival = (outro.dono !== null && outro.dono !== donoId) || sentinelaRival(outro, donoId);
        visitar(outro, rival);
        if (!rival) fila.push(outro);
      }
    }
  }

  // Para onde a Sentinela pode ir: um ponto vazio da rede do dono, ou o ponto de uma
  // Sentinela rival mais fraca (que é deslocada).
  function destinosDaSentinela(jogo, verticeId) {
    const origem = jogo.vertices[verticeId];
    const s = origem && origem.sentinela;
    if (!s) return [];
    const destinos = [];
    percorrerRede(jogo, origem, s.dono, (v, rival) => {
      if (!rival && v.dono === null && !v.sentinela) destinos.push(v);
      else if (v.dono === null && v.sentinela && v.sentinela.dono !== s.dono && v.sentinela.nivel < s.nivel) destinos.push(v);
    });
    return destinos;
  }

  const sentinelasParaMover = (jogo, jogadorId) =>
    sentinelasProntas(jogo, jogadorId).filter(v => destinosDaSentinela(jogo, v.id).length > 0);

  // Sentinelas prontas encostadas no setor onde está a cavalaria real.
  const sentinelasParaExpulsar = (jogo, jogadorId) =>
    sentinelasProntas(jogo, jogadorId).filter(v => v.setores.includes(jogo.anomalia));

  function recrutar(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, CUSTOS.sentinela)) return false;
    if (!verticesParaSentinela(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, CUSTOS.sentinela);
    v.sentinela = { dono: j.id, nivel: 1, ativa: false, turno: 0, promovida: 0 };
    registrar(jogo, `${j.nome} recrutou uma Sentinela${notaOuro(ouro)}.`);
    atualizarPontuacao(jogo); // a Sentinela pode cortar a rede de um rival
    return true;
  }

  // Ativar custa sempre o mesmo: 1 Feno.
  const custoDeAtivar = () => CUSTOS.ativar;

  function ativar(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    const custo = custoDeAtivar();
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, custo)) return false;
    if (!sentinelasParaAtivar(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, custo);
    v.sentinela.ativa = true;
    v.sentinela.turno = jogo.turno;
    registrar(jogo, `${j.nome} ativou uma Sentinela${notaOuro(ouro)}.`);
    return true;
  }

  function promover(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, CUSTOS.promover)) return false;
    if (!sentinelasParaPromover(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, CUSTOS.promover);
    v.sentinela.nivel++;
    v.sentinela.promovida = jogo.turno;
    registrar(jogo, `${j.nome} promoveu uma Sentinela ao nível ${v.sentinela.nivel}${notaOuro(ouro)}.`);
    return true;
  }

  // Mover custa a ativação. Se o destino tem uma Sentinela rival mais fraca, ela recua para
  // o ponto vazio mais próximo da rede do dono; sem ter para onde ir, sai do mapa.
  function moverSentinela(jogo, origemId, destinoId) {
    const origem = jogo.vertices[origemId];
    const destino = jogo.vertices[destinoId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !origem || !destino) return false;
    if (!sentinelasProntas(jogo, j.id).includes(origem)) return false;
    if (!destinosDaSentinela(jogo, origemId).includes(destino)) return false;
    const s = origem.sentinela;
    const deslocada = destino.sentinela;
    origem.sentinela = null;
    destino.sentinela = s;
    s.ativa = false;
    if (deslocada) {
      let refugio = null;
      percorrerRede(jogo, destino, deslocada.dono, (v, rival) => {
        if (!refugio && !rival && v.dono === null && !v.sentinela) refugio = v;
      });
      if (refugio) refugio.sentinela = deslocada;
      registrar(jogo, `${j.nome} moveu uma Sentinela e deslocou a de ${jogo.jogadores[deslocada.dono].nome}${
        refugio ? '' : ', que saiu do mapa'}.`);
    } else {
      registrar(jogo, `${j.nome} moveu uma Sentinela.`);
    }
    atualizarPontuacao(jogo);
    return true;
  }

  // Uma Sentinela ao lado da cavalaria real pode expulsá-la: o jogador move a cavalaria real e rouba, como quando sai 7.
  function expulsarTempestade(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !sentinelasParaExpulsar(jogo, j.id).includes(v)) return false;
    v.sentinela.ativa = false;
    jogo.semRoubo = false;
    jogo.fase = 'anomalia';
    registrar(jogo, `${j.nome === 'Você' && !j.bot ? 'Sua Sentinela' : 'Uma Sentinela de ' + j.nome} expulsou a cavalaria real.`);
    return true;
  }

  function cidadelasParaFortificar(jogo, jogadorId) {
    if (!jogo.enxame || contarPecas(jogo, jogadorId).bastioes >= LIMITES.bastioes) return [];
    return Object.values(jogo.vertices).filter(v => v.dono === jogadorId && v.nivel === 2);
  }

  // Cabeçote → Bastião: vale 3 pontos e o Bando nunca o derruba (mas ele ainda conta na força do ataque).
  function fortificar(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, CUSTOS.bastiao)) return false;
    if (!cidadelasParaFortificar(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, CUSTOS.bastiao);
    v.nivel = 3;
    registrar(jogo, `${j.nome} ergueu um Bastião${notaOuro(ouro)}.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function rolar(jogo) {
    if (jogo.fase !== 'rolar') return false;
    const d1 = 1 + Math.floor(jogo.rng() * 6);
    const d2 = 1 + Math.floor(jogo.rng() * 6);
    const soma = d1 + d2;
    const j = jogadorAtual(jogo);
    jogo.dados = [d1, d2];
    if (Array.isArray(jogo.rolagens)) jogo.rolagens[soma - 2]++;

    // Módulo Bando: o dado de evento se resolve antes da produção (um ataque pode
    // derrubar um Cabeçote antes de ele produzir); os Sinais, depois.
    const evento = jogo.enxame ? rolarEvento(jogo) : '';

    if (soma === 7) {
      // Ninguém produz. Quem tem mais de LIMITE_MAO recursos descarta a metade (arredondada
      // para baixo); depois o jogador da vez move a cavalaria real e rouba.
      jogo.descartes = {};
      for (const p of jogo.jogadores) {
        const total = totalRecursos(p.recursos);
        if (total > LIMITE_MAO) jogo.descartes[p.id] = Math.floor(total / 2);
      }
      const devem = jogo.jogadores.filter(p => jogo.descartes[p.id]).map(p => `${p.nome} descarta ${jogo.descartes[p.id]}`);
      registrar(jogo, `${j.nome} tirou 7. ${devem.length ? devem.join(' · ') + '.' : 'Ninguém precisa descartar.'}${evento}`);
      jogo.semRoubo = false;
      jogo.fase = devem.length ? 'descartar' : 'anomalia';
    } else {
      const ganhos = produzir(jogo, jogo.setores.filter(s => s.numero === soma));
      jogo.ultimaProducao = { turno: jogo.turno, ganhos };
      registrar(jogo, `${j.nome} tirou ${soma}. ${resumoGanhos(jogo, ganhos)}${evento}`);
      if (totalRecursos(ganhos[j.id]) === 0 && temTecnologia(j, 'sondas')) {
        jogo.escolhasPendentes = 1;
        jogo.fase = 'escolher';
      } else {
        jogo.fase = 'acoes';
      }
    }

    if (jogo.enxame) {
      if (jogo.enxame.dado !== 'enxame') sinal(jogo, jogo.enxame.dado);
      atualizarPontuacao(jogo); // Defensor, Cabeçote derrubado ou Relíquia comprada mudam os pontos
    }
    return true;
  }

  // Depois de um 7: o jogador entrega exatamente a quantidade que deve, escolhendo quais recursos.
  // Vale fora da vez. Quando todos descartaram, o jogador da vez move a cavalaria real.
  function descartar(jogo, jogadorId, mao) {
    const j = jogo.jogadores[jogadorId];
    const deve = j && jogo.descartes[jogadorId];
    if (jogo.fase !== 'descartar' || !deve) return false;
    mao = limparMao(mao);
    if (totalRecursos(Object.assign(maoVazia(), mao)) !== deve || !temRecursos(j, mao)) return false;
    for (const r of TODOS) j.recursos[r] -= mao[r] || 0;
    delete jogo.descartes[jogadorId];
    registrar(jogo, `${j.nome} descartou ${deve} recursos.`);
    if (!Object.keys(jogo.descartes).length) jogo.fase = 'anomalia';
    return true;
  }

  function tirarRecursoAleatorio(jogo, vitima) {
    const cartas = [];
    for (const r of TODOS) for (let i = 0; i < vitima.recursos[r]; i++) cartas.push(r);
    if (!cartas.length) return null;
    const recurso = cartas[Math.floor(jogo.rng() * cartas.length)];
    vitima.recursos[recurso]--;
    return recurso;
  }

  function moverTempestade(jogo, setorId) {
    const s = jogo.setores[setorId];
    if (jogo.fase !== 'anomalia' || !s || s.id === jogo.anomalia) return false;
    const j = jogadorAtual(jogo);
    jogo.anomalia = s.id;
    registrar(jogo, `${j.nome} enviou a cavalaria real para o setor ${nomeSetor(s).replace(/^o /, '')}.`);

    if (jogo.semRoubo) {
      jogo.semRoubo = false;
      jogo.fase = 'acoes';
      return true;
    }

    const alvos = new Set();
    for (const vid of s.vertices) {
      const v = jogo.vertices[vid];
      if (v.dono !== null && v.dono !== j.id && podeSerRoubado(jogo.jogadores[v.dono])) alvos.add(v.dono);
    }
    jogo.alvosRoubo = [...alvos];
    if (jogo.alvosRoubo.length === 0) {
      jogo.fase = 'acoes';
    } else if (jogo.alvosRoubo.length === 1) {
      jogo.fase = 'roubar';
      return roubar(jogo, jogo.alvosRoubo[0]);
    } else {
      jogo.fase = 'roubar';
    }
    return true;
  }

  function roubar(jogo, vitimaId) {
    if (jogo.fase !== 'roubar' || !jogo.alvosRoubo.includes(vitimaId)) return false;
    const j = jogadorAtual(jogo);
    const vitima = jogo.jogadores[vitimaId];
    const recurso = tirarRecursoAleatorio(jogo, vitima);
    j.recursos[recurso]++;
    jogo.alvosRoubo = [];
    jogo.fase = 'acoes';
    jogo.ultimoRoubo = { de: vitima.id, para: j.id, recurso }; // só os dois envolvidos sabem o que foi
    registrar(jogo, `${j.nome} roubou 1 recurso de ${!vitima.bot && vitima.nome === 'Você' ? 'você' : vitima.nome}.`);
    return true;
  }

  function escolherRecurso(jogo, recurso) {
    if (jogo.fase !== 'escolher' || !RECURSOS.includes(recurso)) return false;
    const j = jogadorAtual(jogo);
    j.recursos[recurso]++;
    jogo.escolhasPendentes--;
    registrar(jogo, `${j.nome} pegou 1 ${NOMES[recurso]}.`);
    if (jogo.escolhasPendentes <= 0) jogo.fase = 'acoes';
    return true;
  }

  // ---------- ações de construção ----------

  // Constrói uma Rota ou um Barco (peca) na aresta.
  function construirLigacao(jogo, arestaId, peca) {
    const a = jogo.arestas[arestaId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !a || (peca !== 'rota' && peca !== 'nave')) return false;
    const custo = custoLigacao(jogo, j, peca);
    if (!podePagar(j, custo) || !arestasParaLigacao(jogo, j.id, peca).includes(a)) return false;
    const gratis = jogo.rotasGratis > 0;
    if (gratis) jogo.rotasGratis--;
    const ouro = pagar(j, custo);
    a.dono = j.id;
    a.peca = peca;
    a.turno = jogo.turno; // Barco lançada neste turno ainda não pode ser movida
    registrar(jogo, `${j.nome} ${peca === 'nave' ? 'lançou um Barco' : 'abriu uma Rota'}${
      gratis ? ' (Mutirão)' : notaOuro(ouro)}.`);
    atualizarPontuacao(jogo);
    return true;
  }

  // --- mover um Barco ---
  // Uma vez por turno, de graça, o jogador pode recolocar o Barco da PONTA de uma rota marítima
  // aberta: a que tem um lado solto (sem construção sua e sem outro Barco seu). Uma rota que liga
  // duas construções suas está fechada e não se mexe. Não vale para o Barco lançada neste turno,
  // nem se a mudança deixar uma Sentinela sua sem ligação.

  function pontaSolta(jogo, aresta, verticeId) {
    const v = jogo.vertices[verticeId];
    if (v.dono === aresta.dono) return false;
    return !v.arestas.some(id => id !== aresta.id
      && jogo.arestas[id].dono === aresta.dono && jogo.arestas[id].peca === 'nave');
  }

  function isolariaSentinela(jogo, aresta, verticeId) {
    const v = jogo.vertices[verticeId];
    return !!v.sentinela && v.sentinela.dono === aresta.dono
      && !v.arestas.some(id => id !== aresta.id && jogo.arestas[id].dono === aresta.dono);
  }

  function naveSolta(jogo, aresta) {
    if (aresta.peca !== 'nave' || aresta.dono === null || aresta.turno === jogo.turno) return false;
    const pontas = [aresta.a, aresta.b];
    return pontas.some(vid => pontaSolta(jogo, aresta, vid)) && !pontas.some(vid => isolariaSentinela(jogo, aresta, vid));
  }

  // Para onde o Barco pode ir: qualquer aresta onde daria para lançar um Barco sem contar com ela mesma.
  function destinosDaBarco(jogo, arestaId) {
    const a = jogo.arestas[arestaId];
    if (!a || !naveSolta(jogo, a)) return [];
    const dono = a.dono;
    a.dono = null; // tira o Barco do mapa só para fazer a conta
    const destinos = Object.values(jogo.arestas).filter(x => x !== a && arestaValida(jogo, dono, x, 'nave'));
    a.dono = dono;
    return destinos;
  }

  const navesParaMover = (jogo, jogadorId) => Object.values(jogo.arestas)
    .filter(a => a.dono === jogadorId && destinosDaBarco(jogo, a.id).length > 0);

  function moverBarco(jogo, origemId, destinoId) {
    const origem = jogo.arestas[origemId];
    const destino = jogo.arestas[destinoId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || jogo.naveMovida || !origem || !destino || origem.dono !== j.id) return false;
    if (!destinosDaBarco(jogo, origemId).includes(destino)) return false;
    origem.dono = null;
    origem.peca = null;
    destino.dono = j.id;
    destino.peca = 'nave';
    destino.turno = jogo.turno;
    jogo.naveMovida = true;
    registrar(jogo, `${j.nome} moveu um Barco.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function construirPosto(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, CUSTOS.posto)) return false;
    if (!verticesParaPosto(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, CUSTOS.posto);
    const ilha = jogo.setores[v.setores[0]].ilha;
    const ilhaNova = !ilhasOcupadas(jogo, j.id).includes(ilha) && !j.ilhasNatais.includes(ilha);
    v.dono = j.id;
    v.nivel = 1;
    registrar(jogo, `${j.nome} fundou uma Casa${notaOuro(ouro)}${
      ilhaNova ? ` numa ilha nova: Pioneiro +${PONTOS_PIONEIRO}` : ''}.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function evoluir(jogo, verticeId) {
    const v = jogo.vertices[verticeId];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !v || !podePagar(j, CUSTOS.cidadela)) return false;
    if (!postosParaEvoluir(jogo, j.id).includes(v)) return false;
    const ouro = pagar(j, CUSTOS.cidadela);
    v.nivel = 2;
    registrar(jogo, `${j.nome} ergueu um Cabeçote${notaOuro(ouro)}.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function pesquisar(jogo, tec) {
    const t = TECNOLOGIAS[tec];
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || !t || temTecnologia(j, tec) || !podePagar(j, t.custo)) return false;
    const ouro = pagar(j, t.custo);
    j.tecnologias.push(tec);
    registrar(jogo, `${j.nome} pesquisou ${t.nome}${notaOuro(ouro)}.`);
    atualizarPontuacao(jogo);
    return true;
  }

  function trocarBanco(jogo, dar, receber) {
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || dar === receber) return false;
    if (!RECURSOS.includes(dar) || !RECURSOS.includes(receber)) return false;
    const taxa = taxaBanco(jogo, j, dar);
    if (j.recursos[dar] < taxa) return false;
    j.recursos[dar] -= taxa;
    j.despejado[dar] += taxa;
    j.recursos[receber]++;
    registrar(jogo, `${j.nome} trocou ${taxa} ${NOMES[dar]} por 1 ${NOMES[receber]}.`);
    return true;
  }

  // ---------- módulo Contratos ----------
  // Cada contrato pede uma carga num entreposto. Entrega quem tem a carga e chega lá
  // (uma construção no entreposto, ou uma Rota/Barco encostada nele). Uma entrega por turno.

  const letraEntreposto = entreposto => String.fromCharCode(65 + entreposto.id);

  function novoContrato(jogo) {
    const destino = jogo.entrepostos[Math.floor(jogo.rng() * jogo.entrepostos.length)];
    // O entreposto nunca pede o recurso que ele mesmo negocia.
    const outros = Tab.embaralhar(RECURSOS.filter(r => r !== destino.recurso), jogo.rng);
    const grande = jogo.rng() < 0.4;
    return {
      id: jogo.contratos.proximoId++,
      entreposto: destino.id,
      pedido: grande ? { [outros[0]]: 2, [outros[1]]: 2, [outros[2]]: 1 } : { [outros[0]]: 2, [outros[1]]: 1 },
      premio: grande ? { pontos: 1, ouro: 2 } : { pontos: 0, ouro: 4 },
      prazo: PRAZO_CONTRATO,
    };
  }

  function alcancaEntreposto(jogo, jogadorId, entreposto) {
    return entreposto.vertices.some(vid => {
      const v = jogo.vertices[vid];
      return v.dono === jogadorId || v.arestas.some(id => jogo.arestas[id].dono === jogadorId);
    });
  }

  function contratosEntregaveis(jogo, jogadorId) {
    const c = jogo.contratos;
    if (!c || c.entregouNoTurno) return [];
    const j = jogo.jogadores[jogadorId];
    return c.abertos.filter(contrato => podePagar(j, contrato.pedido)
      && alcancaEntreposto(jogo, jogadorId, jogo.entrepostos[contrato.entreposto]));
  }

  function entregarContrato(jogo, contratoId) {
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes') return false;
    const contrato = contratosEntregaveis(jogo, j.id).find(c => c.id === contratoId);
    if (!contrato) return false;
    const ouro = pagar(j, contrato.pedido);
    j.recursos.ouro += contrato.premio.ouro;
    j.pontosContratos += contrato.premio.pontos;
    j.entregas++;
    const c = jogo.contratos;
    c.entregouNoTurno = true;
    c.abertos[c.abertos.indexOf(contrato)] = novoContrato(jogo);
    registrar(jogo, `${j.nome} entregou ${descreverMao(contrato.pedido)} no Entreposto ${
      letraEntreposto(jogo.entrepostos[contrato.entreposto])}${notaOuro(ouro)}: ${
      contrato.premio.pontos ? `+${contrato.premio.pontos} ponto e ` : ''}+${contrato.premio.ouro} Ouro.`);
    atualizarPontuacao(jogo);
    return true;
  }

  // Ao fim de cada rodada os prazos correm; contrato vencido dá lugar a um novo.
  function envelhecerContratos(jogo) {
    const c = jogo.contratos;
    if (!c) return;
    let vencidos = 0;
    c.abertos = c.abertos.map(contrato => {
      contrato.prazo--;
      if (contrato.prazo > 0) return contrato;
      vencidos++;
      return novoContrato(jogo);
    });
    if (vencidos) registrar(jogo, `${vencidos} contrato${vencidos > 1 ? 's venceram' : ' venceu'} e ${
      vencidos > 1 ? 'foram trocados' : 'foi trocado'}.`);
  }

  // ---------- troca entre jogadores ----------
  // O jogador da vez propõe (fase 'troca'), cada rival responde, e quem propôs
  // fecha com um dos que aceitaram ou cancela. Vale qualquer recurso, inclusive Ouro.

  const temRecursos = (jogador, mao) => TODOS.every(r => jogador.recursos[r] >= (mao[r] || 0));

  function limparMao(mao) {
    const limpa = {};
    for (const r of TODOS) if (mao && mao[r] > 0) limpa[r] = Math.floor(mao[r]);
    return limpa;
  }

  function proporTroca(jogo, oferta, pedido) {
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes') return false;
    oferta = limparMao(oferta);
    pedido = limparMao(pedido);
    if (!Object.keys(oferta).length || !Object.keys(pedido).length) return false;
    if (TODOS.some(r => oferta[r] && pedido[r]) || !temRecursos(j, oferta)) return false;
    jogo.proposta = {
      de: j.id,
      oferta,
      pedido,
      // null = ainda não respondeu. Quem não tem o que foi pedido já entra como recusa.
      respostas: jogo.jogadores.map(p => (p.id === j.id || temRecursos(p, pedido) ? null : false)),
    };
    jogo.propostasNoTurno++;
    jogo.fase = 'troca';
    registrar(jogo, `${j.nome} propõe: dá ${descreverMao(oferta)} por ${descreverMao(pedido)}.`);
    return true;
  }

  function responderTroca(jogo, jogadorId, aceita) {
    const p = jogo.proposta;
    const rival = jogo.jogadores[jogadorId];
    if (jogo.fase !== 'troca' || !p || !rival || jogadorId === p.de) return false;
    if (aceita && !temRecursos(rival, p.pedido)) return false;
    p.respostas[jogadorId] = !!aceita;
    return true;
  }

  function fecharTroca(jogo, parceiroId) {
    const p = jogo.proposta;
    if (jogo.fase !== 'troca' || !p || p.respostas[parceiroId] !== true) return false;
    const a = jogo.jogadores[p.de];
    const b = jogo.jogadores[parceiroId];
    if (!temRecursos(a, p.oferta) || !temRecursos(b, p.pedido)) return false;
    for (const r of TODOS) {
      const vai = p.oferta[r] || 0;
      const vem = p.pedido[r] || 0;
      a.recursos[r] += vem - vai;
      b.recursos[r] += vai - vem;
    }
    registrar(jogo, `${a.nome} e ${b.nome} trocaram: ${descreverMao(p.oferta)} por ${descreverMao(p.pedido)}.`);
    jogo.proposta = null;
    jogo.fase = 'acoes';
    return true;
  }

  function cancelarTroca(jogo) {
    if (jogo.fase !== 'troca') return false;
    registrar(jogo, 'A proposta de troca não foi fechada.');
    jogo.proposta = null;
    jogo.fase = 'acoes';
    return true;
  }

  // ---------- cartas de ação ----------

  function comprarCarta(jogo) {
    const j = jogadorAtual(jogo);
    if (jogo.fase !== 'acoes' || jogo.baralho.length === 0 || !podePagar(j, CUSTOS.carta)) return false;
    const ouro = pagar(j, CUSTOS.carta);
    j.cartas.push({ tipo: jogo.baralho.pop(), turno: jogo.turno });
    registrar(jogo, `${j.nome} comprou uma carta de ação${notaOuro(ouro)}.`);
    atualizarPontuacao(jogo); // uma Relíquia pode ser o ponto que faltava
    return true;
  }

  function jogarCarta(jogo, indice) {
    if (!cartaJogavel(jogo, indice)) return false;
    const j = jogadorAtual(jogo);
    const [carta] = j.cartas.splice(indice, 1);
    jogo.cartaJogada = true;
    registrar(jogo, `${j.nome} jogou ${CARTAS[carta.tipo].nome}.`);

    switch (carta.tipo) {
      case 'pulso':
        jogo.fase = 'pulso'; // aguarda ativarSetor
        break;
      case 'desvio':
        jogo.semRoubo = true;
        jogo.fase = 'anomalia'; // aguarda moverTempestade
        break;
      case 'contrabando': {
        const pegou = [];
        for (const rival of jogo.jogadores) {
          if (rival.id === j.id || !podeSerRoubado(rival)) continue;
          const recurso = tirarRecursoAleatorio(jogo, rival);
          j.recursos[recurso]++;
          pegou.push(rival.nome);
        }
        registrar(jogo, `${j.nome} pegou 1 recurso de ${pegou.join(' e de ')}.`);
        break;
      }
      case 'veio':
        j.recursos.ouro += 4;
        break;
      case 'fantasma':
        jogo.rotasGratis = 1;
        break;
    }
    return true;
  }

  // Efeito do Pulso de Sonda: um setor produz fora de hora.
  function ativarSetor(jogo, setorId) {
    const s = jogo.setores[setorId];
    if (jogo.fase !== 'pulso' || !s || s.tipo === 'vazio') return false;
    const ganhos = produzir(jogo, [s]);
    registrar(jogo, `Safra extra em ${nomeSetor(s)}. ${resumoGanhos(jogo, ganhos)}`);
    jogo.fase = 'acoes';
    return true;
  }

  function encerrarTurno(jogo) {
    if (jogo.fase !== 'acoes') return false;
    jogo.atual = (jogo.atual + 1) % jogo.jogadores.length;
    jogo.turno++;
    jogo.dados = null;
    jogo.cartaJogada = false;
    jogo.rotasGratis = 0;
    jogo.propostasNoTurno = 0;
    jogo.naveMovida = false;
    jogo.fase = 'rolar';
    if (jogo.contratos) jogo.contratos.entregouNoTurno = false;
    if (jogo.atual === 0) envelhecerContratos(jogo); // fechou uma rodada
    atualizarPontuacao(jogo); // quem chega à sua vez já com os pontos necessários vence
    return true;
  }

  return {
    RECURSOS, TODOS, NOMES, NOMES_SETOR, CUSTOS, TECNOLOGIAS, CARTAS, LIMITES,
    PONTOS_VITORIA, REDE_MINIMA, PONTOS_REDE, PONTOS_PIONEIRO, FORMATOS: Tab.FORMATOS, ESTILOS: Tab.ESTILOS, BONUS_DIFICIL,
    TAXA_OURO, coringas,
    novoJogo, jogadorAtual, temTecnologia, temEntreposto, ilhasOcupadas, faltaPara, podePagar, custoLigacao, taxaBanco,
    totalRecursos, contarPecas, podeSerRoubado, cartaJogavel,
    verticeLivre, verticesIniciais, arestasIniciais, arestasParaLigacao, ligacoesPossiveis, aceita,
    verticesParaPosto, postosParaEvoluir,
    LIMITE_MAO, colocarPostoInicial, colocarRotaInicial, rolar, descartar, moverTempestade, roubar, escolherRecurso,
    construirLigacao, navesParaMover, destinosDaBarco, moverBarco, construirPosto, evoluir, pesquisar, trocarBanco,
    temRecursos, proporTroca, responderTroca, fecharTroca, cancelarTroca,
    PASSOS_ENXAME, NIVEL_MAXIMO, PONTOS_DEFENSOR, SINAIS,
    sentinelasDe, cidadesDe, forcaBando, contribuicao, defesaTotal,
    verticesParaSentinela, sentinelasParaAtivar, sentinelasParaPromover, sentinelasProntas,
    sentinelasParaMover, sentinelasParaExpulsar, destinosDaSentinela,
    recrutar, custoDeAtivar, ativar, promover, moverSentinela, expulsarTempestade,
    cidadelasParaFortificar, fortificar,
    PRAZO_CONTRATO, letraEntreposto, alcancaEntreposto, contratosEntregaveis, entregarContrato,
    comprarCarta, jogarCarta, ativarSetor, encerrarTurno,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Regras;
