(() => {
  "use strict";
  const source = new URL("../assets/marcos/", document.currentScript.src);
  const cache = new WeakMap();
  const material = {
    cereal:   { art: "feno",     w: 35, h: 26, secondary: .54 },
    comida:   { art: "ovelhas",  w: 38, h: 27, secondary: .52 },
    flora:    { art: "arvores",  w: 43, h: 38, secondary: .81 },
    concreto: { art: "pedreira", w: 41, h: 30, secondary: .18 },
    minerio:  { art: "olaria",   w: 39, h: 32, secondary: .12 },
    ouro:     { art: "ouro",     w: 37, h: 27, secondary: .34 },
    vazio:    { art: "deserto",  w: 37, h: 30, secondary: .46 },
  };

  // Site-local samples do not consume the match RNG or change with the turn.
  function sample(seed, id, channel) {
    let n = seed ^ Math.imul(id + 149, 0x9e3779b9) ^ Math.imul(channel + 731, 0x85ebca6b);
    n = Math.imul(n ^ (n >>> 16), 0x21f0aaad);
    n = Math.imul(n ^ (n >>> 15), 0x735a2d97);
    return ((n ^ (n >>> 15)) >>> 0) / 4294967296;
  }

  function draw(jogo, point) {
    if (cache.has(jogo)) return cache.get(jogo);
    const marks = [];
    const seed = jogo.semente >>> 0;
    function place(tile, art, variant, x, groundY, w, h) {
      // Fit the entire projected photograph, including canopy and roof, inside
      // the real six edges. Move its center only as much as the limiting side
      // requires, preserving scale and a clear strip for roads and buildings.
      const center=point(tile), corners=tile.vertices.map(id=>point(jogo.vertices[id]));
      const dx=x-center.x, dy=groundY-h/2-center.y;
      let reach=1;
      for(let i=0;i<corners.length;i++) {
        const a=corners[i], b=corners[(i+1)%corners.length];
        let nx=b.y-a.y, ny=a.x-b.x;
        const length=Math.hypot(nx,ny);
        nx/=length;ny/=length;
        let limit=(a.x-center.x)*nx+(a.y-center.y)*ny;
        if(limit<0) {limit=-limit;nx=-nx;ny=-ny;}
        const travel=dx*nx+dy*ny;
        if(travel<=0) continue;
        const extent=Math.abs(nx)*w/2+Math.abs(ny)*h/2;
        reach=Math.min(reach,(limit-3-extent)/travel);
      }
      x=center.x+dx*Math.max(0,reach);
      groundY=center.y+dy*Math.max(0,reach)+h/2;
      const name = art + "-" + variant;
      const src = new URL(name + ".webp", source).href;
      marks.push({ y: groundY, html:
        '<image data-marco="' + name + '" data-' + (tile.tipo?"setor":"mar") + '="' + tile.id + '" href="' + src + '" x="' + (x - w / 2).toFixed(1) +
        '" y="' + (groundY - h).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) +
        '" preserveAspectRatio="xMidYMax meet"/>' });
    }
    for (const tile of jogo.setores) {
      const m = material[tile.tipo];
      if (!m) continue;
      const center = point(tile);
      const rand = channel => sample(seed, tile.id, channel);
      const variant = rand(1) < .5 ? "a" : "b";
      const side = rand(2) < .5 ? -1 : 1;
      const scale = .87 + rand(3) * .25;
      // Leave the shared road/house sites free at the outer corners of each territory.
      const x = center.x + side * (17 + 7 * rand(4));
      const y = center.y + (rand(5) < .48 ? -3 : 19) + rand(6) * 5;
      place(tile, m.art, variant, x, y, m.w * scale, m.h * scale);
      if (rand(7) < m.secondary) {
        const small = .50 + rand(8) * .17;
        const sideX = center.x - side * (16 + 7 * rand(9));
        const sideY = center.y + (y > center.y ? -3 : 19) + rand(10) * 4;
        place(tile, m.art, variant === "a" ? "b" : "a", sideX, sideY, m.w * small, m.h * small);
      }
    }

    // Offshore reefs keep clear of the lanes around trading ports. Mooring gear sits
    // only near land, where a continental shelf is visible under the water.
    const ports = new Set(jogo.entrepostos.map(port =>
      jogo.arestas[[...port.vertices].sort().join("|")]?.mar));
    for (const sea of jogo.mares) {
      if (ports.has(sea.id)) continue;
      const adjacent = sea.vertices.map(id => jogo.vertices[id]).filter(v => v.setores.length);
      if (!adjacent.length || sample(seed, sea.id, 22) > .33) continue;
      const center = point(sea);
      const shore = point(adjacent[Math.floor(sample(seed, sea.id, 23) * adjacent.length)]);
      const mooring = sample(seed, sea.id, 24) < .26;
      const reach = mooring ? .71 : .38;
      const size = mooring ? 17 : 23;
      place(sea, mooring ? "ancoradouro" : "recife", sample(seed, sea.id, 25) < .5 ? "a" : "b",
        center.x + (shore.x - center.x) * reach, center.y + (shore.y - center.y) * reach,
        size, size * .66);
    }
    marks.sort((a, b) => a.y - b.y);
    const svg = '<g class="mv-marcos" aria-hidden="true" pointer-events="none">' +
      marks.map(mark => mark.html).join("") + "</g>";
    cache.set(jogo, svg);
    return svg;
  }
  window.MarcosVivos = {draw};
})();
