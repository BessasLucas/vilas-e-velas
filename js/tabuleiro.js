// Vilas e Velas — geometria hexagonal e geração do mapa.
// Este arquivo não sabe nada de regras: só monta ilhas, mar, vértices, arestas e entrepostos.
const Tabuleiro = (() => {
  const TAMANHO = 58; // raio de cada hexágono, em pixels
  const RAIZ3 = Math.sqrt(3);

  // Coordenadas axiais (q, r) com hexágonos de "ponta para cima".
  const DIRECOES = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

  // Cada canto do hexágono numa grade de inteiros: assim dois hexágonos vizinhos
  // chegam exatamente à mesma chave para o canto que compartilham.
  const CANTOS = [[1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2]];

  const BASICOS = ['concreto', 'minerio', 'cereal', 'flora', 'comida'];

  // Formatos de mapa. Para criar um novo, basta acrescentar uma entrada aqui:
  //   raio        — tamanho da região (em hexágonos a partir do centro)
  //   terra       — quantos hexágonos são setores de ilha; o resto da região é mar
  //   ilhas       — em quantas ilhas a terra se divide
  //   ilhotas     — ilhas minúsculas e afastadas (2 setores), cada uma com uma Lua dourada.
  //                 O Ouro só existe nelas, e ninguém começa a partida numa ilhota.
  //   vazio       — quantos setores não produzem nada; o resto é dividido entre os básicos
  //   entrepostos — quantos portos de troca 2:1
  const FORMATOS = {
    pequeno: { nome: 'Pequeno', raio: 4, terra: 24, ilhas: 2, ilhotas: 1, vazio: 2, entrepostos: 4 },
    medio: { nome: 'Médio', raio: 4, terra: 32, ilhas: 3, ilhotas: 2, vazio: 3, entrepostos: 5 },
    grande: { nome: 'Grande', raio: 5, terra: 46, ilhas: 4, ilhotas: 2, vazio: 2, entrepostos: 7 },
  };
  const TAMANHO_ILHOTA = 2;

  // Estilos de arquipélago: mudam a quantidade, o tamanho e o feitio das ilhas dentro do mesmo
  // formato. Cada partida nova sorteia um (pela semente), então dois mapas seguidos raramente se parecem.
  //   ilhas / ilhotas / vazio — ajuste somado ao que o formato pede
  //   minIlhas / maxIlhas     — limites para o número de ilhas depois do ajuste
  //   principal               — quantas vezes a maior ilha pesa mais que as outras
  //   iguais                  — todas as ilhas do mesmo tamanho
  //   feitio                  — 'compacto' (padrão), 'macico' (redondas) ou 'longo' (compridas e finas)
  //   ilhotasNoMeio           — as ilhotas ficam no centro e as ilhas grandes nas bordas
  //   desertoJunto            — os Desertos formam uma faixa só, dentro da maior ilha
  // O estilo 'classico' é o gerador original: mesma semente, mesmo mapa de antes.
  const ESTILOS = {
    classico: { nome: 'Mar Aberto', descricao: 'Ilhas de tamanho parecido, espalhadas.' },
    continente: { nome: 'Terra Firme', descricao: 'Uma ilha grande e ilhas pequenas ao redor.', principal: 3.4 },
    irmas: { nome: 'Ilhas Irmãs', descricao: 'Mais ilhas, todas do mesmo tamanho.', ilhas: 1, ilhotas: -1, iguais: true, feitio: 'macico' },
    cordilheira: { nome: 'Cordilheira', descricao: 'Ilhas compridas e estreitas.', feitio: 'longo' },
    passagem: { nome: 'Passagem', descricao: 'Duas costas nas bordas e ilhotas de ouro no meio.', maxIlhas: 2, ilhotas: 1, ilhotasNoMeio: true, iguais: true },
    sertao: { nome: 'Sertão', descricao: 'Uma ilha grande cortada por uma faixa de Deserto.', ilhas: -1, minIlhas: 2, vazio: 1, principal: 2.4, desertoJunto: true },
  };

  // O que o formato vira depois de aplicado o estilo.
  function planoDoMapa(formato, estilo) {
    let ilhas = formato.ilhas + (estilo.ilhas || 0);
    ilhas = Math.max(estilo.minIlhas || 1, Math.min(estilo.maxIlhas || 9, ilhas));
    return Object.assign({}, formato, {
      ilhas,
      ilhotas: Math.max(1, formato.ilhotas + (estilo.ilhotas || 0)),
      vazio: formato.vazio + (estilo.vazio || 0),
    });
  }

  // Sorteia o estilo de uma partida nova a partir da semente, sem gastar o gerador do mapa.
  function sortearEstilo(semente) {
    const chaves = Object.keys(ESTILOS);
    let h = (semente >>> 0) ^ 0x9E3779B9;
    h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B);
    h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35);
    return chaves[((h ^ (h >>> 16)) >>> 0) % chaves.length];
  }

  // Peso de cada recurso na divisão dos terrenos. Rota e Casa pedem Madeira e Barro o tempo todo,
  // e a Pedra só entra em Cabeçote e Carta; por isso o mapa tem mais Floresta e Barreiro e menos
  // Pedreira. Os valores foram calibrados por simulação para os cinco serem aproveitados por igual.
  const PESOS_TERRENO = { flora: 1.15, minerio: 1.1, cereal: 1, comida: 0.95, concreto: 0.85 };

  // Ordem em que os números entram no mapa: qualquer quantidade fica equilibrada.
  const SEQUENCIA_NUMEROS = [6, 8, 5, 9, 4, 10, 3, 11, 5, 9, 4, 10, 6, 8, 3, 11, 2, 12];

  // Gerador pseudoaleatório com semente (mulberry32): mesma semente, mesmo mapa.
  function criarRng(semente) {
    let a = semente >>> 0;
    const proximo = () => {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    proximo.estado = () => a >>> 0;
    return proximo;
  }

  function embaralhar(lista, rng) {
    for (let i = lista.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [lista[i], lista[j]] = [lista[j], lista[i]];
    }
    return lista;
  }

  const chave = (q, r) => q + ',' + r;
  const distancia = (a, b) => Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r), Math.abs(a.q + a.r - b.q - b.r));

  function celulasDaRegiao(raio) {
    const celulas = [];
    for (let q = -raio; q <= raio; q++) {
      for (let r = -raio; r <= raio; r++) {
        if (Math.abs(q + r) <= raio) celulas.push({ q, r });
      }
    }
    return celulas;
  }

  // Sorteia um ponto de partida para cada ilha, o mais afastados que der.
  function escolherSementes(celulas, quantidade, raio, rng) {
    for (let minimo = raio + 1; minimo >= 3; minimo--) {
      for (let tentativa = 0; tentativa < 40; tentativa++) {
        const sementes = [];
        for (const c of embaralhar([...celulas], rng)) {
          if (sementes.every(s => distancia(s, c) >= minimo)) sementes.push(c);
          if (sementes.length === quantidade) return sementes;
        }
      }
    }
    return null;
  }

  // Faz as ilhas crescerem a partir das sementes, sem nunca encostarem uma na outra:
  // sempre sobra pelo menos um hexágono de mar entre duas ilhas.
  // Devolve um Map "q,r" → número da ilha.
  function gerarIlhas(formato, rng, estilo = ESTILOS.classico) {
    const celulas = celulasDaRegiao(formato.raio);
    const naRegiao = new Set(celulas.map(c => chave(c.q, c.r)));
    let melhor = null;

    for (let tentativa = 0; tentativa < 80; tentativa++) {
      const sementes = escolherSementes(celulas, formato.ilhas + formato.ilhotas, formato.raio, rng);
      if (!sementes) continue;
      // As sementes mais afastadas do centro viram ilhotas: ficam escondidas na borda do mapa.
      const centro = { q: 0, r: 0 };
      sementes.sort((a, b) => distancia(a, centro) - distancia(b, centro));
      // No estilo Passagem é o contrário: as ilhas grandes nas bordas e as ilhotas no meio.
      if (estilo.ilhotasNoMeio) sementes.reverse();
      const ehIlhota = i => i >= formato.ilhas;
      const dono = new Map();
      const ilhas = sementes.map((s, i) => { dono.set(chave(s.q, s.r), i); return [s]; });

      // Tamanho desejado de cada ilha, com alguma variação. Ilhota tem tamanho fixo.
      const terraDasIlhas = formato.terra - formato.ilhotas * TAMANHO_ILHOTA;
      const pesos = sementes.map(() => 0.75 + rng() * 0.5);
      if (estilo.iguais) pesos.fill(1);
      if (estilo.principal) pesos[0] *= estilo.principal;
      const somaPesos = pesos.slice(0, formato.ilhas).reduce((s, p) => s + p, 0);
      const cotas = pesos.map((p, i) => (ehIlhota(i) ? TAMANHO_ILHOTA
        : Math.max(3, Math.round(terraDasIlhas * p / somaPesos))));

      const fronteira = i => {
        const opcoes = new Map();
        for (const c of ilhas[i]) {
          for (const [dq, dr] of DIRECOES) {
            const q = c.q + dq;
            const r = c.r + dr;
            const k = chave(q, r);
            if (!naRegiao.has(k) || dono.has(k)) continue;
            // Não pode encostar em outra ilha.
            const encosta = DIRECOES.some(([aq, ar]) => {
              const vizinho = dono.get(chave(q + aq, r + ar));
              return vizinho !== undefined && vizinho !== i;
            });
            if (encosta) continue;
            const o = opcoes.get(k) || { q, r, peso: 0 };
            o.peso++;
            opcoes.set(k, o);
          }
        }
        return [...opcoes.values()];
      };

      const crescer = i => {
        const opcoes = fronteira(i);
        if (!opcoes.length) return false;
        // Células com mais vizinhos da própria ilha têm mais chance: ilhas compactas.
        // No feitio 'longo' é o inverso (a ilha estica); no 'macico' a preferência é ainda mais forte.
        const chance = estilo.feitio === 'longo' ? o => 1 / (o.peso * o.peso * o.peso)
          : estilo.feitio === 'macico' ? o => o.peso * o.peso * o.peso * o.peso
            : o => o.peso * o.peso;
        const total = opcoes.reduce((s, o) => s + chance(o), 0);
        let sorteio = rng() * total;
        let escolhida = opcoes[opcoes.length - 1];
        for (const o of opcoes) {
          sorteio -= chance(o);
          if (sorteio <= 0) { escolhida = o; break; }
        }
        dono.set(chave(escolhida.q, escolhida.r), i);
        ilhas[i].push({ q: escolhida.q, r: escolhida.r });
        return true;
      };

      // Primeiro respeitando as cotas; depois, se faltar terra, qualquer ilha pode crescer.
      for (const respeitarCota of [true, false]) {
        let cresceu = true;
        while (dono.size < formato.terra && cresceu) {
          cresceu = false;
          for (let i = 0; i < ilhas.length && dono.size < formato.terra; i++) {
            if ((respeitarCota || ehIlhota(i)) && ilhas[i].length >= cotas[i]) continue;
            if (crescer(i)) cresceu = true;
          }
        }
      }

      if (!melhor || dono.size > melhor.size) melhor = dono;
      if (dono.size === formato.terra) break;
    }
    return melhor;
  }

  const numeroForte = n => n === 6 || n === 8;

  function criarTabuleiro(rng = Math.random, nomeFormato = 'medio', nomeEstilo = 'classico') {
    if (!Object.hasOwn(ESTILOS, nomeEstilo)) nomeEstilo = 'classico';
    const estilo = ESTILOS[nomeEstilo];
    const formato = planoDoMapa(FORMATOS[nomeFormato] || FORMATOS.medio, estilo);
    const ilhaDe = gerarIlhas(formato, rng, estilo);

    const setores = []; // hexágonos de ilha (produzem recursos)
    const mares = [];   // hexágonos de mar (só servem de passagem para Barcos)
    for (const c of celulasDaRegiao(formato.raio)) {
      const celula = {
        q: c.q,
        r: c.r,
        x: RAIZ3 * TAMANHO * (c.q + c.r / 2),
        y: 1.5 * TAMANHO * c.r,
        vertices: [],
      };
      const ilha = ilhaDe.get(chave(c.q, c.r));
      if (ilha === undefined) {
        mares.push(Object.assign(celula, { id: mares.length }));
      } else {
        setores.push(Object.assign(celula, {
          id: setores.length, ilha, ilhota: ilha >= formato.ilhas, tipo: null, numero: null, vizinhos: [],
        }));
      }
    }

    // Tipos. O Ouro fica só nas ilhotas: uma Lua dourada em cada. Os Vazios ficam nas ilhas
    // grandes, e o resto é dividido igualmente entre os recursos básicos.
    const ouros = new Set();
    for (const ilha of new Set(setores.filter(s => s.ilhota).map(s => s.ilha))) {
      const daIlhota = setores.filter(s => s.ilha === ilha);
      ouros.add(daIlhota[Math.floor(rng() * daIlhota.length)].id);
    }
    const tipos = [];
    for (let i = 0; i < formato.vazio; i++) tipos.push('vazio');
    // Quantos terrenos de cada recurso: proporcional ao peso (PESOS_TERRENO), para o mapa oferecer
    // mais do que o jogo mais pede. As sobras do arredondamento vão para quem ficou mais longe da cota.
    const basicos = setores.length - ouros.size - formato.vazio;
    const somaPesos = BASICOS.reduce((s, r) => s + PESOS_TERRENO[r], 0);
    const cotas = BASICOS.map(r => {
      const exato = basicos * PESOS_TERRENO[r] / somaPesos;
      return { r, exato, n: Math.floor(exato) };
    });
    const sobra = basicos - cotas.reduce((s, c) => s + c.n, 0);
    [...cotas].sort((a, b) => (b.exato - b.n) - (a.exato - a.n)).slice(0, sobra).forEach(c => { c.n++; });
    for (const c of cotas) for (let i = 0; i < c.n; i++) tipos.push(c.r);
    embaralhar(tipos, rng);
    for (const s of setores.filter(x => x.ilhota)) {
      s.tipo = ouros.has(s.id) ? 'ouro' : tipos.splice(tipos.findIndex(t => t !== 'vazio'), 1)[0];
    }
    // Estilo Sertão: os Desertos formam uma faixa contínua atravessando a maior ilha.
    if (estilo.desertoJunto) {
      const daMaior = new Map(setores.filter(s => s.ilha === 0).map(s => [chave(s.q, s.r), s]));
      const faixa = [];
      const [dq, dr] = DIRECOES[Math.floor(rng() * DIRECOES.length)];
      let atual = [...daMaior.values()][Math.floor(rng() * daMaior.size)];
      while (atual && faixa.length < formato.vazio) {
        faixa.push(atual);
        daMaior.delete(chave(atual.q, atual.r));
        // Segue em linha reta enquanto houver ilha; senão, dobra para um vizinho qualquer da faixa.
        atual = daMaior.get(chave(atual.q + dq, atual.r + dr))
          || faixa.flatMap(f => DIRECOES.map(([aq, ar]) => daMaior.get(chave(f.q + aq, f.r + ar)))).find(Boolean);
      }
      for (const s of faixa) {
        s.tipo = 'vazio';
        tipos.splice(tipos.indexOf('vazio'), 1);
      }
    }
    for (const s of setores.filter(x => !x.ilhota && !x.tipo)) s.tipo = tipos.pop();

    const porCoordenada = new Map(setores.map(s => [chave(s.q, s.r), s]));
    for (const s of setores) {
      for (const [dq, dr] of DIRECOES) {
        const vizinho = porCoordenada.get(chave(s.q + dq, s.r + dr));
        if (vizinho) s.vizinhos.push(vizinho.id);
      }
    }

    // Distribui os números tentando não deixar dois 6/8 lado a lado
    // nem um 6/8 em cima de um setor de ouro (o ouro é coringa, seria forte demais).
    const produtores = setores.filter(s => s.tipo !== 'vazio');
    const base = produtores.map((_, i) => SEQUENCIA_NUMEROS[i % SEQUENCIA_NUMEROS.length]);
    for (let tentativa = 0; tentativa < 400; tentativa++) {
      const numeros = embaralhar([...base], rng);
      produtores.forEach((s, i) => { s.numero = numeros[i]; });
      const conflito = produtores.some(s => numeroForte(s.numero)
        && (s.tipo === 'ouro' || s.vizinhos.some(v => numeroForte(setores[v].numero))));
      if (!conflito) break;
    }

    // Vértices (onde ficam Casas e Cabeçotes) e arestas (onde ficam Rotas e Barcos).
    const vertices = {};
    const arestas = {};
    const registrar = (celula, ehTerra) => {
      celula.vertices = CANTOS.map(([dx, dy]) => {
        const X = 2 * celula.q + celula.r + dx;
        const Y = 3 * celula.r + dy;
        const id = X + '_' + Y;
        if (!vertices[id]) {
          vertices[id] = {
            id,
            x: X * (RAIZ3 / 2) * TAMANHO,
            y: Y * (TAMANHO / 2),
            setores: [],      // setores de ilha que tocam este vértice
            arestas: [],
            vizinhos: [],
            entreposto: null, // recurso trocado a 2:1 aqui, se houver
            dono: null,
            nivel: 0,         // 0 = vazio, 1 = Casa, 2 = Cabeçote
          };
        }
        if (ehTerra) vertices[id].setores.push(celula.id);
        return id;
      });
      for (let i = 0; i < 6; i++) {
        const a = celula.vertices[i];
        const b = celula.vertices[(i + 1) % 6];
        const id = [a, b].sort().join('|');
        if (!arestas[id]) {
          arestas[id] = { id, a, b, dono: null, peca: null, terras: 0, mar: null, terra: false, agua: false };
          vertices[a].arestas.push(id);
          vertices[b].arestas.push(id);
          vertices[a].vizinhos.push(b);
          vertices[b].vizinhos.push(a);
        }
        if (ehTerra) arestas[id].terras++;
        else arestas[id].mar = celula.id;
      }
    };
    setores.forEach(s => registrar(s, true));
    mares.forEach(m => registrar(m, false));

    // Que peça cada aresta aceita (a peça construída fica em "peca": 'rota' ou 'nave'):
    //   terra dos dois lados → só Rota;  mar dos dois lados → só Barco;
    //   costa (terra de um lado só) → Rota ou Barco, nunca as duas.
    // Fora da região do mapa conta como mar.
    for (const a of Object.values(arestas)) {
      a.terra = a.terras >= 1;
      a.agua = a.terras <= 1;
    }

    // Entrepostos: ficam em arestas de costa (terra de um lado, mar do outro), afastados entre si.
    const entrepostos = [];
    const ocupados = new Set();
    const costas = embaralhar(Object.values(arestas).filter(a => a.terras === 1 && a.mar !== null), rng);
    const recursos = embaralhar([...BASICOS], rng);
    for (const a of costas) {
      if (entrepostos.length >= formato.entrepostos) break;
      const perto = [a.a, a.b].some(id => ocupados.has(id) || vertices[id].vizinhos.some(v => ocupados.has(v)));
      if (perto) continue;
      const recurso = recursos[entrepostos.length % recursos.length];
      const mar = mares[a.mar];
      const meioX = (vertices[a.a].x + vertices[a.b].x) / 2;
      const meioY = (vertices[a.a].y + vertices[a.b].y) / 2;
      entrepostos.push({
        id: entrepostos.length,
        recurso,
        vertices: [a.a, a.b],
        x: meioX + (mar.x - meioX) * 0.55,
        y: meioY + (mar.y - meioY) * 0.55,
      });
      for (const id of [a.a, a.b]) {
        ocupados.add(id);
        vertices[id].entreposto = recurso;
      }
    }

    return { formato: nomeFormato, estilo: nomeEstilo, setores, mares, vertices, arestas, entrepostos };
  }

  return { TAMANHO, FORMATOS, ESTILOS, PESOS_TERRENO, criarRng, embaralhar, criarTabuleiro, sortearEstilo };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Tabuleiro;
