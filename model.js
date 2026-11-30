(() => {
  "use strict";

  const regions = {
    feno: {
      name: "Feno", title: "Campina", production: "feno",
      description: "Os carros de feno descem pelo caminho aberto entre os campos de trigo.",
    },
    pedra: {
      name: "Pedra", title: "Pedreira", production: "pedra",
      description: "Cunhas e martelos soltam blocos de granito das bancadas da pedreira.",
    },
    ovelha: {
      name: "Ovelha", title: "Pasto", production: "ovelha",
      description: "As ovelhas pastam entre cercas de pedra seca. Os pastores conduzem o rebanho até os currais ao cair da tarde.",
    },
    madeira: {
      name: "Madeira", title: "Floresta", production: "madeira",
      description: "Carreiros de lenhadores ligam as clareiras de corte às pilhas de toras na orla da mata.",
    },
    barro: {
      name: "Barro", title: "Barreiro", production: "barro",
      description: "A corrente abriu a margem do rio e expôs a argila vermelha que abastece os fornos de olaria.",
    },
    deserto: {
      name: "Deserto", title: "Deserto", production: null,
      description: "O vento cobre os rastros nas dunas. As caravanas preferem os corredores de cascalho firme.",
    },
    mar: {
      name: "Mar", title: "Mar", production: null,
      description: "As velas seguem a corrente pelo canal até os atracadouros protegidos da arrebentação.",
    },
  };

  const frontiers = {};
  const frontierId = (a, b) => [a, b].sort().join("-");
  const descriptions = [
    ["feno", "pedra", "Escada dos canteiros", "Os sulcos de lavoura terminam numa rampa de brita por onde descem os carros de pedra."],
    ["feno", "ovelha", "Porteira da campina", "Um muro baixo separa o rebanho do trigo. A porteira abre passagem para os carros da colheita."],
    ["feno", "madeira", "Orla dos ceifeiros", "O trigo cresce até a linha de sombra dos carvalhos. Uma vereda contorna as últimas fileiras de árvores."],
    ["feno", "barro", "Vala do moinho", "Uma vala drena os talhões para a margem vermelha do rio. Uma ponte curta une as duas estradas de carroça."],
    ["feno", "deserto", "Último rego", "Depois do último canal de irrigação, os restolhos dão lugar a torrões secos e areia levada pelo vento."],
    ["feno", "mar", "Cais dos celeiros", "Os carros de grão seguem a descida entre os campos até os armazéns sobre a enseada."],
    ["pedra", "ovelha", "Passo dos pastores", "O pasto sobe entre rochas soltas. Um desfiladeiro estreito deixa passar ovelhas junto à pedreira."],
    ["pedra", "madeira", "Passagem das escoras", "O caminho das toras sai da mata e entra no corte da montanha, onde a madeira sustenta os andaimes dos canteiros."],
    ["pedra", "barro", "Ravina da olaria", "A água corre das bancadas de granito e deposita silte no barreiro. Uma estrada acompanha a crista seca."],
    ["pedra", "deserto", "Garganta de pedra", "O paredão protege um corredor de cascalho. A areia se acumula do lado abrigado das rochas."],
    ["pedra", "mar", "Ancoradouro da falésia", "Um caminho em zigue-zague desce pelo granito até o cais estreito encaixado entre as falésias."],
    ["ovelha", "madeira", "Clareira do aprisco", "O pasto avança sob árvores espaçadas. Um cercado de troncos fecha o rebanho junto à trilha da floresta."],
    ["ovelha", "barro", "Vau do rebanho", "As ovelhas descem pelo capim pisado até as lajes que atravessam a água rasa do barreiro."],
    ["ovelha", "deserto", "Vereda do poço", "Ao redor do poço ainda cresce capim. Fora do alcance da água, a vereda continua por terra seca."],
    ["ovelha", "mar", "Prado das marés", "O capim curto da encosta encontra um brejo salobro. Um passadiço cruza a lama até o atracadouro."],
    ["madeira", "barro", "Ponte dos carvoeiros", "Os amieiros firmam a margem argilosa. Uma ponte de toras liga a trilha de carvão aos fornos da olaria."],
    ["madeira", "deserto", "Leito dos tamarindos", "A mata acompanha um leito sazonal e rareia nas primeiras dunas, onde o caminho ganha terreno firme."],
    ["madeira", "mar", "Estaleiro da enseada", "Uma rampa de toras sai do bosque até a lâmina d’água. Ali os cascos ganham mastros antes de zarpar."],
    ["barro", "deserto", "Planície das gretas", "Os poços de argila secam em placas rachadas. Uma faixa de seixos conduz as carroças por fora do solo quebradiço."],
    ["barro", "mar", "Foz da argila", "A água avermelhada do rio se mistura à maré. Os barcos atracam em estacas fincadas na margem lodosa."],
    ["deserto", "mar", "Porto das dunas", "A duna desce até uma faixa úmida de areia compacta. Barqueiros esperam as caravanas na enseada protegida."],
  ];
  for (const [a, b, name, description] of descriptions) {
    const id = frontierId(a, b);
    frontiers[id] = { id, a, b, name, description, coast: a === "mar" || b === "mar" };
  }
  const frontier = (a, b) => frontiers[frontierId(a, b)];

  const costs = {
    estrada: { madeira: 1, barro: 1 },
    barco: { madeira: 1, ovelha: 1 },
    casa: { madeira: 1, barro: 1, ovelha: 1, feno: 1 },
    cabecote: { pedra: 3, feno: 2 },
  };
  const pieces = { estrada: "Estrada", barco: "Barco", casa: "Casa", cabecote: "Cabeçote" };
  const basicResources = Object.keys(regions).filter(id => regions[id].production);
  const result = (ok, message) => ({ok, message});

  function create() {
    const sites = Object.fromEntries(Object.keys(frontiers).map(id => [id, {building: null, route: null}]));
    return {
      turn: 1, occupied: null, sites,
      stock: { feno: 12, pedra: 12, ovelha: 10, madeira: 16, barro: 12 },
    };
  }

  function canBuild(state, a, b, type) {
    const border = frontier(a, b);
    if (!border || !Object.hasOwn(costs, type)) return result(false, "Escolha uma fronteira e uma construção.");
    const site = state.sites[border.id];
    if (type === "casa" && site.building) return result(false, "Este local já tem uma construção.");
    if (type === "cabecote" && site.building !== "casa") return result(false, "O Cabeçote precisa de uma Casa neste local.");
    if (type === "barco" && !border.coast) return result(false, "O Barco precisa de uma fronteira com o mar.");
    if ((type === "barco" || type === "estrada") && site.route) return result(false, "A passagem já tem uma ligação.");
    const missing = Object.entries(costs[type]).filter(([id, quantity]) => state.stock[id] < quantity);
    if (missing.length > 0) {
      const list = missing.map(([id, quantity]) => (quantity - state.stock[id]) + " de " + regions[id].name.toLowerCase());
      return result(false, "Faltam recursos: " + list.join(", ") + ".");
    }
    return result(true, "Construção disponível.");
  }

  function build(state, a, b, type) {
    const valid = canBuild(state, a, b, type);
    if (!valid.ok) return valid;
    const border = frontier(a, b);
    for (const [id, quantity] of Object.entries(costs[type])) state.stock[id] -= quantity;
    const site = state.sites[border.id];
    if (type === "casa" || type === "cabecote") site.building = type;
    else site.route = type;
    return result(true, pieces[type] + " em " + border.name + ".");
  }

  function occupy(state, id) {
    if (!Object.hasOwn(regions, id)) return result(false, "Escolha a região da ocupação.");
    if (state.occupied === id) return result(false, "A cavalaria já ocupa esta região.");
    state.occupied = id;
    return result(true, id === "mar" ? "A cavalaria controla os atracadouros da costa." : "A cavalaria ocupa a região de " + regions[id].title + ".");
  }

  function canShip(state, a, b, resource) {
    const border = frontier(a, b);
    if (!border) return result(false, "Escolha uma fronteira para a remessa.");
    const site = state.sites[border.id];
    if (!site.route) return result(false, "Construa uma Estrada ou um Barco nesta fronteira.");
    if (site.lastShipment === state.turn) return result(false, "Esta fronteira já fez uma remessa neste turno.");
    if (!basicResources.includes(resource)) return result(false, "Escolha um recurso para receber.");

    if (site.route === "estrada") {
      if (!site.building) return result(false, "A estrada precisa de uma Casa ou de um Cabeçote nesta fronteira.");
      if (resource !== border.a && resource !== border.b) return result(false, "A estrada só transporta recursos desta fronteira.");
      if (state.occupied === resource) return result(false, "A cavalaria bloqueia a saída deste recurso.");
      return result(true, "Receber 1 de " + regions[resource].name.toLowerCase() + " pela estrada.");
    }

    if (site.route !== "barco" || !border.coast) return result(false, "A ligação não permite remessas.");
    const cargo = border.a === "mar" ? border.b : border.a;
    if (!regions[cargo].production) return result(false, "Esta costa não produz carga para exportar.");
    if (cargo === resource) return result(false, "Escolha um recurso diferente da carga exportada.");
    if (state.occupied === "mar" || state.occupied === cargo) return result(false, "A cavalaria bloqueia o embarque nesta costa.");
    if (state.stock[cargo] < 2) return result(false, "O embarque exige 2 de " + regions[cargo].name.toLowerCase() + ".");
    return result(true, "Trocar 2 de " + regions[cargo].name.toLowerCase() + " por 1 de " + regions[resource].name.toLowerCase() + ".");
  }

  function ship(state, a, b, resource) {
    const valid = canShip(state, a, b, resource);
    if (!valid.ok) return valid;
    const border = frontier(a, b);
    const site = state.sites[border.id];
    if (site.route === "barco") {
      const cargo = border.a === "mar" ? border.b : border.a;
      state.stock[cargo] -= 2;
    }
    state.stock[resource] += 1;
    site.lastShipment = state.turn;
    return result(true, "Remessa recebida em " + border.name + ". +1 de " + regions[resource].name.toLowerCase() + ".");
  }

  function nextTurn(state) {
    const gains = Object.fromEntries(basicResources.map(id => [id, 0]));
    for (const [id, site] of Object.entries(state.sites)) {
      if (!site.building) continue;
      const border = frontiers[id];
      const yieldPerRegion = site.building === "cabecote" ? 2 : 1;
      for (const region of [border.a, border.b]) {
        if (regions[region].production && state.occupied !== region) gains[region] += yieldPerRegion;
      }
    }
    for (const [id, quantity] of Object.entries(gains)) state.stock[id] += quantity;
    state.turn += 1;
    const harvest = Object.entries(gains).filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => "+" + quantity + " " + regions[id].name.toLowerCase());
    return { ok: true, gains, message: harvest.length ? "Produção: " + harvest.join(", ") + "." : "Nenhum recurso produzido neste turno." };
  }

  window.Vilas = {regions, frontiers, frontier, costs, create, canBuild, build, occupy, nextTurn, canShip, ship};
})();
