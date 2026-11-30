(() => {
  'use strict';
  const faixa = document.getElementById('numeros-jogador');
  const titulo = document.getElementById('numeros-titulo');
  const opcoes = document.getElementById('numeros-opcoes');
  let setoresPorNumero = new Map(), escolhido = null, visao = '', assinatura = '';

  function selecionar(numero) {
    escolhido = numero;
    window.MapaVivo.destacarNumero(numero);
    for (const botao of opcoes.children) {
      botao.setAttribute('aria-pressed', String(Number(botao.dataset.numero) === numero));
    }
  }
  opcoes.addEventListener('click', event => {
    const botao = event.target.closest('button[data-numero]');
    if (!botao) return;
    const numero = Number(botao.dataset.numero);
    if (numero === escolhido) { selecionar(null); return; }
    const setores = setoresPorNumero.get(numero);
    if (!setores?.length) return;
    if (setores.length === 1) window.MapaVivo.irPara(setores[0].x, setores[0].y * .72);
    else window.MapaVivo.enquadrar('arquipelago');
    selecionar(numero);
  });

  document.addEventListener('partida:atualizada', ({detail: {jogo, foco, maoVisivel}}) => {
    const jogador = jogo.jogadores[foco];
    const novaVisao = jogo.semente + '/' + foco + '/' + maoVisivel;
    if (visao !== novaVisao) {
      visao = novaVisao;
      if (escolhido !== null) selecionar(null);
      assinatura = '';
    }
    if (!jogador || !maoVisivel) { faixa.hidden = true; return; }
    const grupos = new Map();
    for (const setor of jogo.setores) {
      if (!setor.numero || !setor.vertices.some(id => jogo.vertices[id].dono === foco)) continue;
      if (!grupos.has(setor.numero)) grupos.set(setor.numero, []);
      grupos.get(setor.numero).push(setor);
    }
    setoresPorNumero = grupos;
    faixa.hidden = grupos.size === 0;
    if (escolhido !== null && !grupos.has(escolhido)) selecionar(null);
    const abrigos = Regras.temTecnologia(jogador, 'escudos');
    const numeros = [...grupos.keys()].sort((a,b) => a-b);
    const estado = JSON.stringify([jogo.anomalia, abrigos, numeros.map(n => grupos.get(n).map(s => s.id))]);
    if (assinatura === estado) return;
    assinatura = estado;
    titulo.textContent = jogador.bot ? 'Números de ' + jogador.nome : 'Meus números';
    faixa.style.setProperty('--cor-dono', jogador.cor);
    const focado = opcoes.contains(document.activeElement) ? document.activeElement.dataset.numero : null;
    opcoes.replaceChildren(...numeros.map(numero => {
      const setores = grupos.get(numero);
      const ocupado = setores.find(s => s.id === jogo.anomalia);
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.dataset.numero = numero;
      botao.innerHTML = '<span>'+numero+'</span>'+ProbabilidadeDados.indicador(numero);
      botao.dataset.chances = ProbabilidadeDados.combinacoes(numero);
      const locais = setores.map(s => Regras.NOMES_SETOR[s.tipo] + (s === ocupado ? abrigos ? ' (ocupado, com Abrigos)' : ' (ocupado)' : ''));
      botao.title = 'Localizar ' + numero + ' · ' + ProbabilidadeDados.descricao(numero) + ' · ' + locais.join(', ');
      botao.setAttribute('aria-label', botao.title);
      botao.setAttribute('aria-pressed', String(numero === escolhido));
      if (ocupado && !abrigos) botao.classList.add(setores.length === 1 ? 'sem-safra' : 'safra-parcial');
      return botao;
    }));
    if (focado) opcoes.querySelector('[data-numero="'+focado+'"]')?.focus({preventScroll:true});
  });
})();
