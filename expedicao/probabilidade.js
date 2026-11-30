(() => {
  'use strict';
  // Ordered outcomes of two fair six-sided dice. Seven has six outcomes
  // and calls the cavalry; it is never assigned to a producing terrain.
  function combinacoes(soma) {
    return Number.isInteger(soma) && soma >= 2 && soma <= 12 ? 6 - Math.abs(7 - soma) : 0;
  }
  function descricao(soma) {
    const n = combinacoes(soma);
    const percentual = (100 * n / 36).toLocaleString('pt-BR', {maximumFractionDigits: 1});
    return n + (n === 1 ? ' chance em 36' : ' chances em 36') + ' (' + percentual + '%)';
  }
  function pontos(soma) {
    const total = combinacoes(soma);
    return Array.from({length:total}, (_,i) =>
      '<circle cx="'+((i-(total-1)/2)*4.1).toFixed(1)+'" cy="0" r="1.45"/>').join('');
  }
  function indicador(soma) {
    return '<svg class="pontos-probabilidade" viewBox="-11 -2 22 4" aria-hidden="true">'+pontos(soma)+'</svg>';
  }
  window.ProbabilidadeDados = {combinacoes, descricao, pontos, indicador};
})();
