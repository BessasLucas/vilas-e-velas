// Vilas e Velas — jogadores controlados pelo computador.
// O bot usa as mesmas funções de Regras que um humano: ele só decide qual chamar.
// Cada chamada de Bot.jogar faz UMA jogada, para a interface poder animar passo a passo.
const Bot = (() => {
  const R = (typeof module !== 'undefined' && module.exports) ? require('./regras.js') : Regras;
  const Tab = (typeof module !== 'undefined' && module.exports) ? require('./tabuleiro.js') : Tabuleiro;

  const ORDEM_TECNOLOGIAS = ['mercado', 'sondas', 'propulsao', 'escudos'];
  const PECAS = ['rota', 'nave'];
  const ALCANCE = 3;           // quantas arestas à frente o bot olha ao avaliar uma ligação
  const ALCANCE_EXPEDICAO = 6; // até que distância (em arestas) vale navegar para uma ilha nova
  const ALCANCE_COMERCIAL = 3; // até que distância vale puxar uma ligação até um entreposto

  // Quantas combinações de dados (em 36) dão esse número: 6 e 8 valem 5; 2 e 12 valem 1.
  const forca = numero => (numero ? 6 - Math.abs(7 - numero) : 0);

  // Força do bot que está decidindo agora: 'facil', 'normal' ou 'dificil'.
  //   fácil   — erra de propósito: uma em cada três escolhas é feita ao acaso.
  //   difícil — antes de cada jogada, de cada troca e de cada bloqueio, simula as próximas rodadas
  //             para cada opção e fica com a que rende mais (ver "bot difícil", mais abaixo).
  let nivel = 'normal';
  const CHANCE_DE_ERRO = 0.33;

  function melhor(jogo, lista, valor) {
    if (nivel === 'facil' && lista.length > 1 && jogo.rng() < CHANCE_DE_ERRO) {
      return lista[Math.floor(jogo.rng() * lista.length)];
    }
    let escolhido = null;
    let maior = -Infinity;
    for (const item of lista) {
      const v = valor(item) + jogo.rng() * 0.01; // desempate aleatório
      if (v > maior) { maior = v; escolhido = item; }
    }
    return escolhido;
  }

  function producao(jogo, vertice) {
    return vertice.setores.reduce((s, sid) => s + forca(jogo.setores[sid].numero), 0);
  }

  const ilhaDoVertice = (jogo, v) => jogo.setores[v.setores[0]].ilha;
  const naCosta = (jogo, v) => v.arestas.some(id => jogo.arestas[id].agua);
  const tenhoLigacao = (jogo, v, jogador, peca) => v.arestas.some(id =>
    jogo.arestas[id].dono === jogador.id && (!peca || jogo.arestas[id].peca === peca));

  // O que o bot já tem: tipos de recurso a que tem acesso, ilhas onde está
  // e se já possui uma construção na costa (sem ela não dá para lançar Barcos).
  function situacao(jogo, jogador) {
    const tipos = new Set();
    let temCosta = false;
    for (const v of Object.values(jogo.vertices)) {
      if (v.dono !== jogador.id) continue;
      for (const sid of v.setores) tipos.add(jogo.setores[sid].tipo);
      if (naCosta(jogo, v)) temCosta = true;
    }
    const ilhas = new Set([...R.ilhasOcupadas(jogo, jogador.id), ...jogador.ilhasNatais]);
    return { tipos, ilhas, temCosta };
  }

  // Valor de um vértice para construir: quanto produz, mais bônus por recurso novo,
  // por entreposto, por abrir saída para o mar e por ser numa ilha nova (ponto de Pioneiro).
  function valorVertice(jogo, vertice, sit, preparacao) {
    const novos = new Set();
    let valor = 0;
    for (const sid of vertice.setores) {
      const s = jogo.setores[sid];
      if (s.tipo === 'vazio') continue;
      valor += forca(s.numero) * (s.tipo === 'ouro' ? 0.7 : 1); // 2 Ouro valem 1 recurso: rende menos, mas é flexível
      if (!sit.tipos.has(s.tipo)) novos.add(s.tipo);
    }
    valor += novos.size * 1.5;
    if (vertice.entreposto) valor += jogo.contratos ? 2.5 : 1.2; // com Contratos, entreposto vale mais
    if (!sit.temCosta && naCosta(jogo, vertice)) valor += 1.5;    // primeiro porto: abre o mar
    if (!preparacao && !sit.ilhas.has(ilhaDoVertice(jogo, vertice))) valor += 4;
    return valor;
  }

  // Valor de uma ligação: para onde ela leva? Olha algumas arestas à frente,
  // seguindo só arestas que aceitam a mesma peça (Rota não vira Barco no meio do caminho).
  function valorLigacao(jogo, aresta, peca, jogador, sit, preparacao) {
    const jaAlcanco = v => v.dono === jogador.id || tenhoLigacao(jogo, v, jogador);
    let valor = 0;
    for (const ponta of [aresta.a, aresta.b]) {
      const inicio = jogo.vertices[ponta];
      if (inicio.dono !== null) continue;
      if (!preparacao && tenhoLigacao(jogo, inicio, jogador, peca)) continue; // ponta de onde a peça sai
      const vistos = new Set([aresta.a, aresta.b]);
      let fronteira = [inicio];
      for (let passo = 0; passo <= ALCANCE && fronteira.length; passo++) {
        const proxima = [];
        for (const v of fronteira) {
          if (R.verticeLivre(jogo, v) && !jaAlcanco(v)) {
            const aqui = (passo === 0 ? 3 : 0) + valorVertice(jogo, v, sit, preparacao) * Math.pow(0.6, passo);
            valor = Math.max(valor, aqui);
          }
          for (const id of v.arestas) {
            const e = jogo.arestas[id];
            if (e.dono !== null || !R.aceita(e, peca)) continue;
            const outro = jogo.vertices[e.a === v.id ? e.b : e.a];
            if (vistos.has(outro.id) || outro.dono !== null) continue;
            vistos.add(outro.id);
            proxima.push(outro);
          }
        }
        fronteira = proxima;
      }
    }
    return valor;
  }

  // Caminho mais curto até um vértice que satisfaça "ehAlvo", feito de uma só peça:
  // sai de uma construção do bot, ou de uma ligação dele do mesmo tipo.
  // Devolve { aresta, peca, passos } com a primeira aresta a construir, ou null.
  function caminhoAte(jogo, jogador, ehAlvo, alcance) {
    let achado = null;
    for (const peca of PECAS) {
      let fronteira = Object.values(jogo.vertices).filter(v => v.dono === jogador.id
        || (v.dono === null && tenhoLigacao(jogo, v, jogador, peca)));
      const vistos = new Set(fronteira.map(v => v.id));
      const primeira = new Map(); // vértice → primeira aresta do caminho até ele
      const limite = achado ? achado.passos - 1 : alcance;
      busca:
      for (let passos = 1; passos <= limite && fronteira.length; passos++) {
        const proxima = [];
        for (const v of fronteira) {
          for (const id of v.arestas) {
            const a = jogo.arestas[id];
            if (a.dono !== null || !R.aceita(a, peca)) continue;
            const outro = jogo.vertices[a.a === v.id ? a.b : a.a];
            if (vistos.has(outro.id) || outro.dono !== null) continue;
            vistos.add(outro.id);
            const inicio = primeira.get(v.id) || a;
            primeira.set(outro.id, inicio);
            if (ehAlvo(outro)) {
              achado = { aresta: inicio, peca, passos };
              break busca;
            }
            proxima.push(outro);
          }
        }
        fronteira = proxima;
      }
    }
    return achado;
  }

  // Expedição: caminho até um ponto de uma ilha onde o bot ainda não está
  // (lá, uma Casa vale também o ponto de Pioneiro). Na prática é sempre por Barcos,
  // a partir de uma construção na costa.
  function planejarExpedicao(jogo, jogador, sit, locaisPosto) {
    // Já chegou a uma ilha nova: agora é só juntar recursos para a Casa.
    if (locaisPosto.some(v => !sit.ilhas.has(ilhaDoVertice(jogo, v)))) return null;
    if (R.contarPecas(jogo, jogador.id).postos >= R.LIMITES.postos) return null;
    return caminhoAte(jogo, jogador,
      v => R.verticeLivre(jogo, v) && !sit.ilhas.has(ilhaDoVertice(jogo, v)), ALCANCE_EXPEDICAO);
  }

  // Rota comercial (módulo Contratos): caminho curto até um entreposto com contrato aberto
  // que o bot ainda não alcança.
  function planejarRotaComercial(jogo, jogador) {
    if (!jogo.contratos) return null;
    const destinos = new Set();
    for (const c of jogo.contratos.abertos) {
      const entreposto = jogo.entrepostos[c.entreposto];
      if (!R.alcancaEntreposto(jogo, jogador.id, entreposto)) entreposto.vertices.forEach(id => destinos.add(id));
    }
    return destinos.size ? caminhoAte(jogo, jogador, v => destinos.has(v.id), ALCANCE_COMERCIAL) : null;
  }

  // ---------- módulo Bando: defesa ----------

  const anomaliaMeTrava = (jogo, jogador) => {
    const s = jogo.setores[jogo.anomalia];
    return !R.temTecnologia(jogador, 'escudos') && s.tipo !== 'vazio'
      && s.vertices.some(vid => jogo.vertices[vid].dono === jogador.id);
  };

  // Retrato da defesa do bot. "meta" é quanta força ele quer ter em Sentinelas:
  // a sua parte do ataque se tem Cabeçote a perder; 1 se só disputa o ponto de Defensor.
  function defesa(jogo, jogador) {
    const id = jogador.id;
    const forcaAtaque = R.forcaBando(jogo);
    const exposto = Object.values(jogo.vertices).some(v => v.dono === id && v.nivel === 2);
    let meta = 0;
    if (forcaAtaque) meta = exposto ? Math.max(1, Math.ceil(forcaAtaque / jogo.jogadores.length)) : 1;
    if (meta && R.totalRecursos(jogador.recursos) >= 8) meta++; // sobrando recurso: briga pelo Defensor
    const minhas = R.sentinelasDe(jogo, id);
    return {
      meta,
      exposto,
      restam: R.PASSOS_ENXAME - jogo.enxame.passo,
      potencial: minhas.reduce((s, v) => s + v.sentinela.nivel, 0),
      ativa: R.contribuicao(jogo, id),
      paradas: R.sentinelasParaAtivar(jogo, id),
      promoviveis: R.sentinelasParaPromover(jogo, id),
    };
  }

  // Onde pôr uma Sentinela: longe dos bons lugares de Casa (ela ocupa o ponto)
  // e perto dos setores onde o bot produz (de lá ela expulsa a cavalaria real).
  function valorPontoSentinela(jogo, v, jogador, sit) {
    let valor = R.verticeLivre(jogo, v) ? -valorVertice(jogo, v, sit, false) : 0;
    for (const sid of v.setores) {
      const s = jogo.setores[sid];
      if (s.vertices.some(vid => jogo.vertices[vid].dono === jogador.id)) valor += forca(s.numero) * 0.3;
    }
    return valor;
  }

  // Faz UMA jogada de defesa, se houver alguma que valha a pena. Devolve true se jogou.
  function defender(jogo, jogador, sit) {
    const id = jogador.id;
    const d = defesa(jogo, jogador);

    // Uma Sentinela pronta expulsa a cavalaria real que trava um setor do bot,
    // a não ser que o ataque esteja às portas e ela faça falta na defesa.
    const expulsoras = R.sentinelasParaExpulsar(jogo, id);
    if (expulsoras.length && anomaliaMeTrava(jogo, jogador) && !(d.exposto && d.restam <= 2)) {
      return R.expulsarTempestade(jogo, melhor(jogo, expulsoras, v => -v.sentinela.nivel).id);
    }
    if (!d.meta) return false;
    if (d.paradas.length && R.podePagar(jogador, R.custoDeAtivar(jogador))) {
      return R.ativar(jogo, melhor(jogo, d.paradas, v => v.sentinela.nivel).id);
    }
    if (d.potencial >= d.meta) return false;
    if (d.promoviveis.length && R.podePagar(jogador, R.CUSTOS.promover)) {
      return R.promover(jogo, melhor(jogo, d.promoviveis, v => -v.sentinela.nivel).id);
    }
    const locais = R.verticesParaSentinela(jogo, id);
    if (locais.length && R.podePagar(jogador, R.CUSTOS.sentinela)) {
      return R.recrutar(jogo, melhor(jogo, locais, v => valorPontoSentinela(jogo, v, jogador, sit)).id);
    }
    return false;
  }

  // Lista, em ordem de prioridade, do que o bot gostaria de pagar. Serve para decidir trocas.
  function objetivos(jogo, jogador, evoluiveis, locaisPosto, ligacoes, expedicao) {
    const lista = [];
    // Contratos que valem ponto, em entrepostos que o bot já alcança.
    if (jogo.contratos && !jogo.contratos.entregouNoTurno) {
      for (const c of jogo.contratos.abertos) {
        if (c.premio.pontos && R.alcancaEntreposto(jogo, jogador.id, jogo.entrepostos[c.entreposto])) lista.push(c.pedido);
      }
    }
    if (jogo.enxame) {
      const d = defesa(jogo, jogador);
      if (d.paradas.length) lista.push(R.custoDeAtivar(jogador));
      if (d.potencial < d.meta) lista.push(d.promoviveis.length ? R.CUSTOS.promover : R.CUSTOS.sentinela);
    }
    if (R.cidadelasParaFortificar(jogo, jogador.id).length) lista.push(R.CUSTOS.bastiao);
    if (evoluiveis.length) lista.push(R.CUSTOS.cidadela);
    if (locaisPosto.length) lista.push(R.CUSTOS.posto);
    if (expedicao) lista.push(R.custoLigacao(jogo, jogador, expedicao.peca));
    for (const tec of ORDEM_TECNOLOGIAS) {
      if (!R.temTecnologia(jogador, tec)) lista.push(R.TECNOLOGIAS[tec].custo);
    }
    if (jogo.baralho.length) lista.push(R.CUSTOS.carta);
    for (const peca of PECAS) {
      if (ligacoes.some(l => l.peca === peca)) lista.push(R.custoLigacao(jogo, jogador, peca));
    }
    return lista;
  }

  function listaDeObjetivos(jogo, jogador) {
    const id = jogador.id;
    return objetivos(jogo, jogador, R.postosParaEvoluir(jogo, id),
      R.verticesParaPosto(jogo, id), R.ligacoesPossiveis(jogo, id), null);
  }

  // Procura uma troca com o banco que deixe o bot mais perto de pagar algum objetivo.
  // Cada recurso tem a sua taxa (4:1, 3:1 com Mercado, 2:1 com entreposto).
  function planejarTroca(jogo, jogador, listaObjetivos) {
    for (const custo of listaObjetivos) {
      let falta = -R.coringas(jogador); // o ouro já cobre parte do que falta
      let trocasPossiveis = 0;
      let melhorSobra = 0;
      let dar = null;
      let receber = null;
      for (const r of R.RECURSOS) {
        const diferenca = jogador.recursos[r] - (custo[r] || 0);
        if (diferenca < 0) {
          falta -= diferenca;
          if (!receber) receber = r;
          continue;
        }
        const sobra = diferenca / R.taxaBanco(jogo, jogador, r);
        trocasPossiveis += Math.floor(sobra);
        if (sobra >= 1 && sobra > melhorSobra) { melhorSobra = sobra; dar = r; }
      }
      if (falta > 0 && receber && dar && trocasPossiveis >= falta) return { dar, receber };
    }
    return null;
  }

  // Quão perto o bot está dos seus objetivos com uma certa mão. Cada objetivo soma
  // 1 se já dá para pagar, 1/2 se falta um recurso, 1/3 se faltam dois, e assim por diante.
  function proximidade(listaObjetivos, recursos) {
    let total = 0;
    for (const custo of listaObjetivos) {
      const falta = R.RECURSOS.reduce((s, r) => s + Math.max(0, (custo[r] || 0) - recursos[r]), 0);
      total += 1 / (1 + Math.max(0, falta - Math.floor(recursos.ouro / R.TAXA_OURO)));
    }
    return total;
  }

  // O bot aceita a proposta? Só se ela o deixar mais perto dos seus objetivos
  // (ou igual, mas recebendo mais do que entrega), e nunca ajudando quem está quase vencendo.
  function avaliarProposta(jogo, bot, proposta) {
    const autor = jogo.jogadores[proposta.de];
    if (!R.temRecursos(bot, proposta.pedido)) return false;
    if (autor.pontos >= R.PONTOS_VITORIA - 2) return false;
    // O bot difícil não negocia com quem está na frente dele na reta final.
    if (nivel === 'dificil' && autor.pontos > bot.pontos && autor.pontos >= R.PONTOS_VITORIA / 2) return false;
    const depois = Object.assign({}, bot.recursos);
    let recebe = 0;
    let entrega = 0;
    for (const r of R.TODOS) {
      depois[r] += (proposta.oferta[r] || 0) - (proposta.pedido[r] || 0);
      recebe += proposta.oferta[r] || 0;
      entrega += proposta.pedido[r] || 0;
    }
    const lista = listaDeObjetivos(jogo, bot);
    const ganho = proximidade(lista, depois) - proximidade(lista, bot.recursos);
    return ganho > 0.001 || (Math.abs(ganho) <= 0.001 && recebe > entrega);
  }

  // Todos os bots que ainda não responderam à proposta em aberto respondem agora.
  function responderPropostas(jogo) {
    const p = jogo.proposta;
    if (!p) return;
    for (const rival of jogo.jogadores) {
      if (rival.bot && rival.id !== p.de && p.respostas[rival.id] === null) {
        const anterior = nivel;
        nivel = rival.nivel || 'normal';
        const aceita = nivel === 'dificil' && !simulando ? aceitaSimulando(jogo, rival, p) : avaliarProposta(jogo, rival, p);
        R.responderTroca(jogo, rival.id, aceita);
        nivel = anterior;
      }
    }
  }

  // Falta só 1 recurso para algum objetivo e sobra outro? Propõe 1 por 1 a quem tiver.
  function planejarProposta(jogo, jogador, listaObjetivos) {
    for (const custo of listaObjetivos) {
      if (R.faltaPara(jogador, custo) - R.coringas(jogador) !== 1) continue;
      const quero = R.RECURSOS.find(r => jogador.recursos[r] < (custo[r] || 0));
      const dou = melhor(jogo, R.RECURSOS.filter(r => r !== quero && jogador.recursos[r] - (custo[r] || 0) >= 1),
        r => jogador.recursos[r] - (custo[r] || 0));
      const alguemTem = jogo.jogadores.some(p => p.id !== jogador.id && p.recursos[quero] > 0);
      if (quero && dou && alguemTem) return { oferta: { [dou]: 1 }, pedido: { [quero]: 1 } };
    }
    return null;
  }

  // O bot propôs uma troca: espera as respostas e fecha com quem aceitou (o rival mais fraco).
  function conduzirTroca(jogo) {
    const p = jogo.proposta;
    responderPropostas(jogo);
    const pendente = p.respostas.some((resposta, id) => resposta === null && id !== p.de);
    if (pendente) return 'aguardando'; // falta um humano responder
    const aceitaram = jogo.jogadores.filter(j => p.respostas[j.id] === true);
    if (!aceitaram.length) return R.cancelarTroca(jogo);
    return R.fecharTroca(jogo, melhor(jogo, aceitaram, j => -j.pontos).id);
  }

  function recursoMaisUtil(jogo, jogador) {
    let menorFalta = Infinity;
    let escolhido = null;
    for (const custo of listaDeObjetivos(jogo, jogador)) {
      const faltando = R.RECURSOS.filter(r => jogador.recursos[r] < (custo[r] || 0));
      const falta = R.faltaPara(jogador, custo);
      if (falta > 0 && falta < menorFalta) { menorFalta = falta; escolhido = faltando[0]; }
    }
    return escolhido || melhor(jogo, R.RECURSOS, r => -jogador.recursos[r]);
  }

  // Quanto vale travar um setor com a cavalaria real (positivo = atrapalha os rivais).
  function valorBloqueio(jogo, setor, jogador) {
    if (setor.id === jogo.anomalia || setor.tipo === 'vazio') return -1;
    let valor = 0;
    for (const vid of setor.vertices) {
      const v = jogo.vertices[vid];
      if (v.dono === null) continue;
      const dono = jogo.jogadores[v.dono];
      if (R.temTecnologia(dono, 'escudos')) continue;
      const peso = Math.min(v.nivel, 2) * forca(setor.numero);
      const lider = nivel === 'dificil' ? Math.pow(dono.pontos / 4, 2) : dono.pontos / 5; // quem está na frente apanha mais
      valor += dono.id === jogador.id ? -3 * peso : peso * (1 + lider);
    }
    return valor;
  }

  // Quanto vale ativar um setor com o Pulso de Sonda (o que eu ganho menos o que dou aos rivais).
  function valorPulso(jogo, setor, jogador) {
    if (setor.tipo === 'vazio') return -99;
    let valor = 0;
    for (const vid of setor.vertices) {
      const v = jogo.vertices[vid];
      if (v.dono === null) continue;
      const dono = jogo.jogadores[v.dono];
      if (setor.id === jogo.anomalia && !R.temTecnologia(dono, 'escudos')) continue;
      const rende = Math.min(v.nivel, 2);
      valor += dono.id === jogador.id ? rende : -0.6 * rende;
    }
    return valor;
  }

  // Saiu 7 e o bot tem recursos demais: abre mão do que mais tem, e do Ouro só por último.
  function escolherDescarte(jogo, jogador, quantos) {
    const resto = Object.assign({}, jogador.recursos);
    const fora = {};
    // O bot difícil guarda o que falta para a compra mais próxima e solta o que sobra dela.
    let alvo = {};
    if (nivel === 'dificil') {
      let menor = Infinity;
      for (const custo of listaDeObjetivos(jogo, jogador)) {
        const falta = R.faltaPara(jogador, custo);
        if (falta > 0 && falta < menor) { menor = falta; alvo = custo; }
      }
    }
    for (let i = 0; i < quantos; i++) {
      const r = melhor(jogo, R.TODOS.filter(x => resto[x] > 0), x => (x === 'ouro' ? -1 : resto[x] - 2 * Math.min(resto[x], alvo[x] || 0)));
      resto[r]--;
      fora[r] = (fora[r] || 0) + 1;
    }
    return fora;
  }

  // Todos os bots que devem descartar descartam agora (vale fora da vez deles).
  function descartar(jogo) {
    for (const j of jogo.jogadores) {
      if (j.bot && jogo.descartes[j.id]) {
        const anterior = nivel;
        nivel = j.nivel || 'normal';
        R.descartar(jogo, j.id, escolherDescarte(jogo, j, jogo.descartes[j.id]));
        nivel = anterior;
      }
    }
  }

  // Devolve a posição de uma carta que vale a pena jogar agora, ou -1.
  function escolherCarta(jogo, jogador) {
    for (let i = 0; i < jogador.cartas.length; i++) {
      if (!R.cartaJogavel(jogo, i)) continue;
      switch (jogador.cartas[i].tipo) {
        case 'veio':
        case 'contrabando':
        case 'fantasma':
          return i;
        case 'pulso':
          if (jogo.setores.some(s => valorPulso(jogo, s, jogador) > 0)) return i;
          break;
        case 'desvio': {
          const anomalia = jogo.setores[jogo.anomalia];
          const meTrava = !R.temTecnologia(jogador, 'escudos') && anomalia.tipo !== 'vazio'
            && anomalia.vertices.some(vid => jogo.vertices[vid].dono === jogador.id);
          const melhorAlvo = Math.max(...jogo.setores.map(s => valorBloqueio(jogo, s, jogador)));
          if (meTrava || melhorAlvo >= 8) return i;
          break;
        }
      }
    }
    return -1;
  }

  function agir(jogo, jogador) {
    const id = jogador.id;
    const sit = situacao(jogo, jogador);
    const ligacoes = R.ligacoesPossiveis(jogo, id); // pares { aresta, peca }
    const valorDe = l => valorLigacao(jogo, l.aresta, l.peca, jogador, sit, false);
    const possivel = plano => plano && ligacoes.some(l => l.aresta === plano.aresta && l.peca === plano.peca);
    const pagavel = peca => R.podePagar(jogador, R.custoLigacao(jogo, jogador, peca));
    const construir = l => R.construirLigacao(jogo, l.aresta.id, l.peca);

    const evoluiveis = R.postosParaEvoluir(jogo, id);
    const locaisPosto = R.verticesParaPosto(jogo, id);

    // Expedição a uma ilha nova: só conta se a primeira aresta do caminho puder ser construída agora.
    let expedicao = planejarExpedicao(jogo, jogador, sit, locaisPosto);
    if (!possivel(expedicao)) expedicao = null;

    // Ligação grátis da carta Rota Fantasma: usa antes que o turno acabe.
    if (jogo.rotasGratis > 0 && ligacoes.length) return construir(expedicao || melhor(jogo, ligacoes, valorDe));

    const carta = escolherCarta(jogo, jogador);
    if (carta >= 0) return R.jogarCarta(jogo, carta);

    // Módulo Contratos: entrega o que puder, preferindo o contrato que vale ponto.
    const entregaveis = R.contratosEntregaveis(jogo, id);
    if (entregaveis.length) {
      return R.entregarContrato(jogo, melhor(jogo, entregaveis, c => c.premio.pontos * 10 + c.premio.ouro).id);
    }

    // Módulo Bando: com o ataque perto e um Cabeçote em risco, a defesa vem antes de tudo.
    // Bastião tira o Cabeçote do alcance do Bando.
    if (jogo.enxame) {
      const d = defesa(jogo, jogador);
      if (d.exposto && d.restam <= 2 && d.ativa < d.meta && defender(jogo, jogador, sit)) return true;
    }
    const fortificaveis = R.cidadelasParaFortificar(jogo, id);
    if (fortificaveis.length && R.podePagar(jogador, R.CUSTOS.bastiao)) {
      return R.fortificar(jogo, melhor(jogo, fortificaveis, v => producao(jogo, v)).id);
    }

    if (evoluiveis.length && R.podePagar(jogador, R.CUSTOS.cidadela)) {
      return R.evoluir(jogo, melhor(jogo, evoluiveis, v => producao(jogo, v)).id);
    }
    if (locaisPosto.length && R.podePagar(jogador, R.CUSTOS.posto)) {
      return R.construirPosto(jogo, melhor(jogo, locaisPosto, v => valorVertice(jogo, v, sit, false)).id);
    }

    // Avança a expedição: uma Casa numa ilha nova vale 2 pontos (a Casa e o de Pioneiro).
    if (expedicao && pagavel(expedicao.peca)) return construir(expedicao);

    // Sem urgência, a defesa entra depois das construções que valem ponto.
    if (jogo.enxame && defender(jogo, jogador, sit)) return true;

    const tec = ORDEM_TECNOLOGIAS.find(t =>
      !R.temTecnologia(jogador, t) && R.podePagar(jogador, R.TECNOLOGIAS[t].custo));
    if (tec) return R.pesquisar(jogo, tec);

    // Puxa uma ligação até um entreposto com contrato aberto, se estiver perto.
    const comercial = planejarRotaComercial(jogo, jogador);
    if (possivel(comercial) && pagavel(comercial.peca)) return construir(comercial);

    // Outras ligações: quando precisa de espaço para uma nova Casa, ou quando está sobrando recurso.
    const precisaExpandir = locaisPosto.length === 0
      && R.contarPecas(jogo, id).postos < R.LIMITES.postos;
    const sobrando = R.totalRecursos(jogador.recursos) >= 7;
    if (precisaExpandir || sobrando) {
      const escolhida = melhor(jogo, ligacoes.filter(l => pagavel(l.peca)), valorDe);
      if (escolhida && (sobrando || valorDe(escolhida) > 0)) return construir(escolhida);
    }

    if (jogo.baralho.length && R.podePagar(jogador, R.CUSTOS.carta)) return R.comprarCarta(jogo);

    const metas = objetivos(jogo, jogador, evoluiveis, locaisPosto, ligacoes, expedicao);

    // Antes de pagar caro ao banco, tenta uma troca 1 por 1 com os rivais (uma tentativa por turno).
    if (jogo.propostasNoTurno < 1) {
      const proposta = planejarProposta(jogo, jogador, metas);
      if (proposta) return R.proporTroca(jogo, proposta.oferta, proposta.pedido);
    }

    const troca = planejarTroca(jogo, jogador, metas);
    if (troca) return R.trocarBanco(jogo, troca.dar, troca.receber);

    return R.encerrarTurno(jogo);
  }

  // Na preparação: Rota ou Barco saindo da Casa recém-fundada. Em caso de empate, prefere a Rota.
  function ligacaoInicial(jogo, jogador, sit) {
    const opcoes = PECAS.flatMap(peca => R.arestasIniciais(jogo, peca).map(aresta => ({ aresta, peca })));
    return melhor(jogo, opcoes, l => valorLigacao(jogo, l.aresta, l.peca, jogador, sit, true) + (l.peca === 'rota' ? 0.5 : 0));
  }

  // ---------- bot difícil: simula jogadas à frente ----------
  // Para cada opção, copia a partida, faz a jogada na cópia e deixa todos jogarem como bots normais
  // por algumas rodadas, várias vezes, com dados sorteados de novo. Fica com a opção de melhor média.
  // A cópia não revela o futuro: os dados e a ordem do baralho são sorteados outra vez em cada simulação.
  let simulando = false;
  // margem: quanto uma alternativa precisa render a mais que a jogada do bot normal para ser escolhida.
  // Sem ela, com poucas amostras, o acaso faz o bot trocar jogadas boas por piores.
  const SIM = { amostras: 6, rodadas: 2, amostrasInicio: 6, rodadasInicio: 3, opcoes: 10, margem: 0.25 };

  function copiar(jogo, semente) {
    const { rng, diario, registro, historicoPontos, ...estado } = jogo;
    const c = structuredClone(estado);
    c.diario = [];
    c.registro = [];
    c.rng = Tab.criarRng(semente);
    for (const p of c.jogadores) { p.bot = true; p.nivel = 'normal'; }
    if (Array.isArray(c.baralho)) Tab.embaralhar(c.baralho, c.rng);
    return c;
  }

  // Quanto a posição vale para o jogador: pontos dele contra os do melhor rival, mais o que promete render.
  function avaliar(c, id) {
    if (c.vencedor === id) return 100;
    if (c.vencedor != null) return -100;
    const eu = c.jogadores[id];
    let rival = 0;
    for (const p of c.jogadores) if (p.id !== id) rival = Math.max(rival, p.pontosTotais);
    let rende = 0;
    for (const v of Object.values(c.vertices)) if (v.dono === id) rende += producao(c, v) * Math.min(v.nivel, 2);
    return eu.pontosTotais - 0.5 * rival + 0.06 * rende + 0.03 * Math.min(R.LIMITE_MAO, R.totalRecursos(eu.recursos));
  }

  function desenrolar(c, id, rodadas) {
    const limite = c.turno + rodadas * c.jogadores.length;
    let parado = 0;
    for (let passos = 0; passos < 600 && c.fase !== 'fim' && c.turno < limite; passos++) {
      const r = jogar(c);
      if (r === false || r === 'aguardando') { if (++parado > 4) break; } else parado = 0;
    }
    return avaliar(c, id);
  }

  // opcoes: [{ acao: g => fez? }]. Devolve a de melhor média, ou null se nenhuma for válida.
  function escolherSimulando(jogo, id, opcoes, rodadas, amostras) {
    if (opcoes.length <= 1) return opcoes[0] || null;
    const sementes = Array.from({ length: amostras }, () => Math.floor(jogo.rng() * 0x100000000));
    const nivelDeAntes = nivel;
    let escolhida = null;
    let maior = -Infinity;
    simulando = true;
    try {
      for (const opcao of opcoes) {
        let soma = 0;
        let validas = 0;
        for (const semente of sementes) {
          const c = copiar(jogo, semente);
          if (!opcao.acao(c)) continue;
          soma += desenrolar(c, id, rodadas);
          validas++;
        }
        opcao.valor = validas ? soma / validas : -Infinity;
        // A primeira opção é a de referência (o que o bot normal faria): as outras precisam superá-la com folga.
        const nota = opcao.valor - (opcao === opcoes[0] ? 0 : SIM.margem);
        if (nota > maior) { maior = nota; escolhida = opcao; }
      }
    } finally {
      simulando = false;
      nivel = nivelDeAntes;
    }
    return escolhida;
  }

  const osMelhores = (lista, valor, quantos) => lista.map(item => ({ item, v: valor(item) }))
    .sort((a, b) => b.v - a.v).slice(0, quantos).map(x => x.item);

  // Aceitar ou recusar uma proposta: simula os dois caminhos.
  function aceitaSimulando(jogo, bot, proposta) {
    if (!R.temRecursos(bot, proposta.pedido)) return false;
    if (jogo.jogadores[proposta.de].pontos >= R.PONTOS_VITORIA - 2) return false;
    const opcoes = [true, false].map(sim => ({ sim, acao: g => R.responderTroca(g, bot.id, sim) }));
    const escolhida = escolherSimulando(jogo, bot.id, opcoes, SIM.rodadas, SIM.amostras + 1);
    return !!escolhida && escolhida.sim && opcoes[0].valor > opcoes[1].valor + 0.05;
  }

  // Todas as jogadas que valem a pena comparar na fase de ações. A primeira é "o que o bot normal faria".
  function opcoesDeAcao(jogo, jogador) {
    const id = jogador.id;
    const sit = situacao(jogo, jogador);
    const pode = custo => R.podePagar(jogador, custo);
    const opcoes = [{ nome: 'normal', acao: g => agir(g, g.jogadores[id]) }];
    const por = (nome, acao) => opcoes.push({ nome, acao });

    if (pode(R.CUSTOS.cidadela)) {
      for (const v of osMelhores(R.postosParaEvoluir(jogo, id), v => producao(jogo, v), 2)) por('cabecote', g => R.evoluir(g, v.id));
    }
    if (pode(R.CUSTOS.posto)) {
      for (const v of osMelhores(R.verticesParaPosto(jogo, id), v => valorVertice(jogo, v, sit, false), 2)) por('casa', g => R.construirPosto(g, v.id));
    }
    if (pode(R.CUSTOS.bastiao)) {
      for (const v of osMelhores(R.cidadelasParaFortificar(jogo, id), v => producao(jogo, v), 1)) por('bastiao', g => R.fortificar(g, v.id));
    }
    for (const tec of ORDEM_TECNOLOGIAS) {
      if (!R.temTecnologia(jogador, tec) && pode(R.TECNOLOGIAS[tec].custo)) por('pesquisa', g => R.pesquisar(g, tec));
    }
    if (jogo.baralho.length && pode(R.CUSTOS.carta)) por('carta', g => R.comprarCarta(g));
    const ligacoes = R.ligacoesPossiveis(jogo, id).filter(l => pode(R.custoLigacao(jogo, jogador, l.peca)));
    for (const l of osMelhores(ligacoes, l => valorLigacao(jogo, l.aresta, l.peca, jogador, sit, false), 2)) {
      por('ligacao', g => R.construirLigacao(g, l.aresta.id, l.peca));
    }
    for (let i = 0; i < jogador.cartas.length; i++) {
      if (R.cartaJogavel(jogo, i)) por('jogar-carta', g => R.jogarCarta(g, i));
    }
    // Trocas com o banco: entrega o que sobra, recebe o que quase não tem.
    for (const dar of R.RECURSOS) {
      if (jogador.recursos[dar] < R.taxaBanco(jogo, jogador, dar)) continue;
      for (const receber of R.RECURSOS) {
        if (receber !== dar && jogador.recursos[receber] <= 1) por('banco', g => R.trocarBanco(g, dar, receber));
      }
    }
    // Uma proposta 1 por 1 aos rivais por turno: o que sobra pelo que falta.
    if (jogo.propostasNoTurno < 1) {
      const sobras = R.RECURSOS.filter(r => jogador.recursos[r] >= 2).sort((a, b) => jogador.recursos[b] - jogador.recursos[a]).slice(0, 2);
      const faltas = R.RECURSOS.filter(r => jogador.recursos[r] === 0 && jogo.jogadores.some(p => p.id !== id && p.recursos[r] > 0)).slice(0, 2);
      for (const dou of sobras) for (const quero of faltas) por('proposta', g => R.proporTroca(g, { [dou]: 1 }, { [quero]: 1 }));
    }
    return opcoes.slice(0, 1 + SIM.opcoes);
  }

  // Devolve o resultado da jogada, ou undefined para deixar a decisão com o bot normal.
  function jogarDificil(jogo, jogador) {
    const id = jogador.id;
    switch (jogo.fase) {
      case 'preparacao': {
        const sit = situacao(jogo, jogador);
        let opcoes;
        if (jogo.etapa === 'posto') {
          opcoes = osMelhores(R.verticesIniciais(jogo), v => valorVertice(jogo, v, sit, true), 5)
            .map(v => ({ acao: g => R.colocarPostoInicial(g, v.id) }));
        } else {
          const ligacoes = PECAS.flatMap(peca => R.arestasIniciais(jogo, peca).map(aresta => ({ aresta, peca })));
          opcoes = osMelhores(ligacoes, l => valorLigacao(jogo, l.aresta, l.peca, jogador, sit, true) + (l.peca === 'rota' ? 0.5 : 0), 4)
            .map(l => ({ acao: g => R.colocarRotaInicial(g, l.aresta.id, l.peca) }));
        }
        const escolhida = escolherSimulando(jogo, id, opcoes, SIM.rodadasInicio, SIM.amostrasInicio);
        return escolhida ? escolhida.acao(jogo) : undefined;
      }
      case 'anomalia': {
        const opcoes = osMelhores(jogo.setores.filter(s => s.id !== jogo.anomalia), s => valorBloqueio(jogo, s, jogador), 4)
          .map(s => ({ acao: g => R.moverTempestade(g, s.id) }));
        const escolhida = escolherSimulando(jogo, id, opcoes, SIM.rodadas, SIM.amostras);
        return escolhida ? escolhida.acao(jogo) : undefined;
      }
      case 'acoes': {
        const opcoes = opcoesDeAcao(jogo, jogador);
        if (opcoes.length <= 1) return undefined; // só "o que o bot normal faria": nada a comparar
        const escolhida = escolherSimulando(jogo, id, opcoes, SIM.rodadas, SIM.amostras);
        return escolhida ? escolhida.acao(jogo) : undefined;
      }
      default:
        return undefined;
    }
  }

  function jogar(jogo) {
    const jogador = R.jogadorAtual(jogo);
    nivel = jogador.nivel || 'normal';
    if (nivel === 'dificil' && !simulando && jogador.bot) {
      const feito = jogarDificil(jogo, jogador);
      nivel = 'dificil';
      if (feito !== undefined && feito !== false) return feito;
    }
    switch (jogo.fase) {
      case 'preparacao': {
        const sit = situacao(jogo, jogador);
        if (jogo.etapa === 'posto') {
          const v = melhor(jogo, R.verticesIniciais(jogo), x => valorVertice(jogo, x, sit, true));
          return R.colocarPostoInicial(jogo, v.id);
        }
        const l = ligacaoInicial(jogo, jogador, sit);
        return R.colocarRotaInicial(jogo, l.aresta.id, l.peca);
      }
      case 'rolar':
        return R.rolar(jogo);
      case 'descartar':
        descartar(jogo);
        return jogo.fase === 'descartar' ? 'aguardando' : true; // falta um humano descartar
      case 'anomalia':
        return R.moverTempestade(jogo, melhor(jogo, jogo.setores.filter(s => s.id !== jogo.anomalia),
          s => valorBloqueio(jogo, s, jogador)).id);
      case 'roubar': {
        const vitima = melhor(jogo, jogo.alvosRoubo, vid => jogo.jogadores[vid].pontos * 10
          + R.totalRecursos(jogo.jogadores[vid].recursos));
        return R.roubar(jogo, vitima);
      }
      case 'escolher':
        return R.escolherRecurso(jogo, recursoMaisUtil(jogo, jogador));
      case 'pulso':
        return R.ativarSetor(jogo, melhor(jogo, jogo.setores, s => valorPulso(jogo, s, jogador)).id);
      case 'troca':
        return conduzirTroca(jogo);
      case 'acoes':
        return agir(jogo, jogador);
      default:
        return false;
    }
  }

  return { jogar, responderPropostas, descartar, SIM };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Bot;
