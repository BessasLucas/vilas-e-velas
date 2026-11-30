(() => {
  'use strict';
  const get = id => document.getElementById(id);
  const palco = get('palco');
  const mini = get('miniatura');
  const visor = get('mini-visor');
  const carta = get('carta-nav');
  const alternar = get('alternar-carta');
  const expandir = get('map-expandir');
  const territorio = get('map-territorio');
  const geral = get('map-geral');
  let camera = null;
  let pointer = null;

  function mostrarCarta(aberta) {
    carta.hidden = !aberta;
    alternar.setAttribute('aria-expanded', String(aberta));
  }
  const telaPequena = matchMedia('(max-width: 740px)');
  mostrarCarta(!telaPequena.matches);
  telaPequena.addEventListener('change', event => mostrarCarta(!event.matches));
  alternar.addEventListener('click', () => mostrarCarta(carta.hidden));

  function atualizarCamera(estado) {
    if (!estado) return;
    camera = estado;
    const {full, view} = estado;
    mini.setAttribute('viewBox', [full.x, full.y, full.width, full.height].join(' '));
    for (const key of ['x', 'y', 'width', 'height']) visor.setAttribute(key, view[key]);
    const ampla = estado.nivel === 'arquipelago';
    geral.setAttribute('aria-pressed', String(ampla));
    territorio.setAttribute('aria-pressed', String(!ampla));
  }
  document.addEventListener('vivelas:camera', event => atualizarCamera(event.detail));
  territorio.addEventListener('click', () => window.MapaVivo?.enquadrar('territorio'));
  geral.addEventListener('click', () => window.MapaVivo?.enquadrar('arquipelago'));
  get('localizar-rei').addEventListener('click', () => {
    const jogo = window.VilasEVelas?.jogo;
    const setor = jogo?.setores[jogo.anomalia];
    if (setor) window.MapaVivo.irPara(setor.x, setor.y * .72);
  });

  function localizar(event) {
    const matrix = mini.getScreenCTM();
    if (!matrix || !camera) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    window.MapaVivo?.irPara(point.x, point.y);
  }
  mini.addEventListener('pointerdown', event => {
    if (pointer !== null || event.button !== 0) return;
    pointer = event.pointerId;
    mini.setPointerCapture(pointer);
    localizar(event);
  });
  mini.addEventListener('pointermove', event => {
    if (event.pointerId === pointer) localizar(event);
  });
  mini.addEventListener('lostpointercapture', () => { pointer = null; });
  mini.addEventListener('keydown', event => {
    if (!camera) return;
    const direcoes = {ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1]};
    const direcao = direcoes[event.key];
    if (!direcao) return;
    event.preventDefault();
    const v = camera.view;
    window.MapaVivo?.irPara(v.x + v.width * (.5 + direcao[0] * .32), v.y + v.height * (.5 + direcao[1] * .32));
  });

  function ampliar(ativo) {
    palco.classList.toggle('mapa-ampliado', ativo);
    expandir.setAttribute('aria-pressed', String(ativo));
    const label = ativo ? 'Restaurar área do mapa' : 'Expandir área do mapa';
    expandir.setAttribute('aria-label', label);
    expandir.title = label;
  }
  expandir.addEventListener('click', () => ampliar(!palco.classList.contains('mapa-ampliado')));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !document.querySelector('dialog[open]') && palco.classList.contains('mapa-ampliado')) {
      ampliar(false);
      expandir.focus();
    }
  });

  let ultimaMarca = '', ultimoRei = '';
  document.addEventListener('partida:atualizada', event => {
    const jogo = event.detail.jogo;
    const ocupado = jogo.setores[jogo.anomalia];
    const posicaoRei = jogo.semente + '/' + jogo.anomalia;
    if (ocupado && ultimoRei !== posicaoRei) {
      ultimoRei = posicaoRei;
      const pontos = ocupado.vertices.map(id => {
        const v = jogo.vertices[id];
        return v.x + ',' + (v.y * .72);
      });
      get('mini-terra-ocupada').setAttribute('points', pontos.join(' '));
      get('mini-rei').setAttribute('transform', 'translate('+ocupado.x+' '+(ocupado.y*.72)+')');
      get('localizar-rei').title = 'Localizar o rei em ' + Regras.NOMES_SETOR[ocupado.tipo] + (ocupado.numero ? ' · '+ocupado.numero : '');
    }
    const casas = Object.values(jogo.vertices).filter(v => v.dono != null);
    const rotas = Object.values(jogo.arestas).filter(a => a.dono != null);
    const versao = [jogo.semente, ...casas.map(v => [v.id,v.dono,v.nivel]), ...rotas.map(a => [a.id,a.dono,a.peca])].join('|');
    if (ultimaMarca === versao) return;
    ultimaMarca = versao;
    get('mini-rotas').replaceChildren(...rotas.map(rota => {
      const a = jogo.vertices[rota.a], b = jogo.vertices[rota.b];
      const linha = document.createElementNS(mini.namespaceURI, 'path');
      linha.setAttribute('d', 'M'+a.x+' '+(a.y*.72)+'L'+b.x+' '+(b.y*.72));
      linha.setAttribute('stroke', jogo.jogadores[rota.dono].cor);
      if (rota.peca === 'nave') linha.setAttribute('class','mini-mar');
      return linha;
    }));
    const grupo = get('mini-casas');
    grupo.replaceChildren(...casas.map(v => {
      const sede = v.nivel > 1;
      const ponto = document.createElementNS(mini.namespaceURI, sede ? 'rect' : 'circle');
      if (sede) {
        ponto.setAttribute('x', v.x - 13);
        ponto.setAttribute('y', v.y * .72 - 13);
        ponto.setAttribute('width', '26');
        ponto.setAttribute('height', '26');
      } else {
        ponto.setAttribute('cx', v.x);
        ponto.setAttribute('cy', v.y * .72);
        ponto.setAttribute('r', '10');
      }
      ponto.setAttribute('fill', jogo.jogadores[v.dono].cor);
      return ponto;
    }));
  });
  atualizarCamera(window.MapaVivo?.getCamera?.());
})();
