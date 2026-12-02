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
      window.MapaVivo?.enquadrar('arquipelago');
      document.dispatchEvent(new CustomEvent('baralho:previa-pronta', {detail: {semente: SEMENTE}}));
    } finally {
      reiniciando = false;
    }
  }

  // The preview uses the same uncluttered game interface as a regular match.
  // Step-by-step bot pacing is selected by interface.js for this query flag.
  document.documentElement.dataset.previaBaralho = 'ativa';
  reiniciar();
})();
