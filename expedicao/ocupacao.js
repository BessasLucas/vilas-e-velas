// The occupied sector is translated by the map. Keep the lower edge clear
// for its production number and the blockade badge at all camera scales.
(() => {
  "use strict";
  const directory = new URL("../assets/ocupacao/", document.currentScript.src);
  const formations = {
    cereal:   { x: -37, w: 75, base: 10, name: "Colheita requisitada" },
    concreto: { x: -38, w: 77, base: 11, name: "Pedreira sob guarda" },
    comida:   { x: -36, w: 74, base: 11, name: "Aprisco cercado" },
    flora:    { x: -37, w: 75, base: 10, name: "Comboio de madeira detido" },
    minerio:  { x: -37, w: 76, base: 11, name: "Olaria requisitada" },
    ouro:     { x: -36, w: 75, base: 11, name: "Escolta do tesouro" },
    vazio:    { x: -38, w: 77, base: 11, name: "Acampamento da Coroa" }
  };

  // Each formation is a separate photographed cutout. The king, riders and
  // captured goods have their own silhouettes and ground contact shadows.
  const rendered = new Map();
  function desenhar(setor) {
    const kind = setor?.tipo;
    if (!Object.hasOwn(formations, kind)) return "";
    if (rendered.has(kind)) return rendered.get(kind);
    const { x, w, base, name } = formations[kind];
    const h = w * 2 / 3, y = base - h;
    const href = new URL(kind + ".webp", directory).href;
    const svg = '<g class="mv-ocupantes" data-formacao="' + kind + '" aria-hidden="true" pointer-events="none">' +
      '<title>' + name + '</title><image href="' + href + '" x="' + x + '" y="' + y.toFixed(2) +
      '" width="' + w + '" height="' + h.toFixed(2) + '" preserveAspectRatio="xMidYMax meet"/></g>';
    rendered.set(kind, svg);
    return svg;
  }
  window.OcupacaoReal = { desenhar };
})();
