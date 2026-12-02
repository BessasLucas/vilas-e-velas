// A repeatable, playable review table. Never runs in a normal game or an online room.
// interface.js suppresses local-save and menu writes while this query flag is active.
(() => {
  'use strict';
  const parametros = new URLSearchParams(location.search);
  if (parametros.get('previa') !== 'baralho' || parametros.has('sala') || parametros.has('online')) return;

  const SEMENTE = 120128;
  const recursos = {cereal: 8, concreto: 5, comida: 3, flora: 6, minerio: 2, ouro: 4};
  const tipos = ['pulso', 'desvio', 'contrabando', 'veio', 'fantasma', 'reliquia', 'veio'];
  const $ = seletor => document.querySelector(seletor);
  let reiniciando = false;

  function criarMesa() {
    const jogo = Regras.novoJogo({
      jogadores: [{nome: 'Você', bot: false}, {nome: 'Bento', bot: true}, {nome: 'Clara', bot: true}],
      semente: SEMENTE, mapa: 'medio', enxame: false, contratos: false,
    });
    // Complete a legal foundation with the existing bot. This seed gives the
    // reviewer legal land AND sea placements when trying Mutirão.
    for (let n = 0; jogo.fase === 'preparacao' && n < 24; n++) Bot.jogar(jogo);
    Regras.rolar(jogo); // This fixed seed rolls 4 + 2 and reaches the action phase.
    if (jogo.fase !== 'acoes') throw new Error('A mesa de prévia não pôde ser preparada.');

    const dono = jogo.jogadores[0];
    Object.assign(dono.recursos, {cereal: 20, concreto: 20, comida: 20, flora: 0, minerio: 0, ouro: 0});
    for (const tipo of tipos) {
      // Draw a real copy from the deck; comprarCarta also recalculates the
      // private Relíquia point, so the normal score/hand renderers remain in use.
      const indice = jogo.baralho.indexOf(tipo);
      if (indice < 0) throw new Error('Carta ausente no baralho de prévia.');
      jogo.baralho.splice(indice, 1);
      jogo.baralho.push(tipo);
      if (!Regras.comprarCarta(jogo)) throw new Error('Não foi possível preparar a mão de prévia.');
      dono.cartas.at(-1).turno = 0;
    }
    dono.cartas.at(-1).turno = jogo.turno; // An inspectable, newly purchased Pepita.
    Object.assign(dono.recursos, recursos);
    return jogo;
  }

  function reiniciar() {
    if (reiniciando) return;
    reiniciando = true;
    try {
      const mesa = criarMesa();
      window.VilasEVelas.voltarAoInicio();
      const linhas = [...document.querySelectorAll('.linha-config:not(.linha-mapa)')];
      linhas.forEach((linha, indice) => {
        linha.querySelector('select').value = indice === 0 ? 'humano' : indice < 3 ? 'bot' : 'fora';
        linha.querySelector('input').value = ['Você', 'Bento', 'Clara', 'Davi'][indice];
      });
      $('#config-mapa').value = 'medio';
      $('#config-enxame').checked = false;
      $('#config-contratos').checked = false;
      $('#comecar').click();
      Object.assign(window.VilasEVelas.jogo, mesa);
      window.VilasEVelas.atualizar();
      // Keep the real bot controls, but require an explicit click for every
      // rival move. Reviewing a card cannot make the fixture advance by itself.
      for (let n = 0; n < 4; n++) {
        const ritmo = $('#status [data-acao="velocidade"]');
        if (!ritmo || ritmo.textContent.includes('Passo a passo')) break;
        ritmo.click();
      }
      window.MapaVivo?.enquadrar('arquipelago');
      controles.open = false;
      document.dispatchEvent(new CustomEvent('baralho:previa-pronta', {detail: {semente: SEMENTE}}));
    } finally {
      reiniciando = false;
    }
  }

  const controles = document.createElement('details');
  controles.className = 'previa-baralho';
  controles.innerHTML = `<summary>Prévia do baralho</summary>
    <div class="previa-baralho-painel">
      <p>Uma partida para experimentar as cartas. Os rivais só agem quando você avança uma jogada.</p>
      <p>Sua partida local permanece guardada.</p>
      <button type="button" data-previa="reiniciar">Reiniciar prévia</button>
      <button type="button" data-previa="sair">Sair da prévia</button>
    </div>`;
  controles.querySelector('[data-previa="reiniciar"]').addEventListener('click', reiniciar);
  controles.querySelector('[data-previa="sair"]').addEventListener('click', () => {
    const url = new URL(location.href);
    url.searchParams.delete('previa');
    location.assign(url.href);
  });
  controles.addEventListener('keydown', evento => {
    if (evento.key !== 'Escape') return;
    evento.stopPropagation();
    controles.open = false;
    controles.querySelector('summary').focus();
  });
  document.addEventListener('pointerdown', evento => {
    if (!controles.contains(evento.target)) controles.open = false;
  });
  document.documentElement.dataset.previaBaralho = 'ativa';
  const estilo = document.createElement('style');
  estilo.textContent = `
    [data-previa-baralho] #status [data-acao="velocidade"] {display:none}
    .previa-baralho {position:relative;display:inline-block;color:#f1dfb6;text-align:left;font:600 11px/1.4 var(--corpo,serif);vertical-align:middle;z-index:15}
    .previa-baralho summary {min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;padding:5px 9px;cursor:pointer;list-style:none;border:1px solid #bca16c70;border-radius:4px;background:#26392f}
    .previa-baralho summary::-webkit-details-marker {display:none}
    .previa-baralho summary:focus-visible {outline:2px solid #f7d483;outline-offset:2px}
    .previa-baralho-painel {position:absolute;right:0;top:calc(100% + 7px);width:min(280px,calc(100vw - 24px));padding:14px;border:1px solid #bca16c70;border-radius:6px;background:#17291f;color:#f4eddb;box-shadow:0 12px 30px #0005;font-size:13px;font-weight:400}
    .previa-baralho-painel p {margin:0 0 12px}
    #status .previa-baralho-painel button {display:block;width:100%;min-height:44px;margin-top:8px;padding:8px;font-size:13px;color:#f4eddb}
  `;
  document.head.append(estilo);
  document.addEventListener('partida:atualizada', () => {
    const ritmo = $('#status .ritmo');
    if (ritmo) ritmo.append(controles);
  });
  reiniciar();
})();
