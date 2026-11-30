(() => {
  "use strict";

  // Rectangles use original image coordinates so their contents stay registered when the map pans.
  // Each has a feathered elliptical boundary. They only cover water, leaves, or the heads of wheat.
  const areas = {
    mapa: [
      { x: .855, y: .646, w: .14, h: .145, kind: "water" },
      { x: .931, y: .556, w: .064, h: .103, kind: "water" },
      { x: .377, y: .117, w: .141, h: .117, kind: "leaves" },
    ],
    mar: [{ x: .785, y: .765, w: .178, h: .107, kind: "water" }],
    madeira: [
      { x: .639, y: .018, w: .157, h: .116, kind: "leaves" },
      { x: .005, y: .876, w: .119, h: .112, kind: "leaves" },
    ],
    feno: [{ x: .018, y: .814, w: .292, h: .177, kind: "wheat" }],
  };
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let plate, name, occupied, currentUrl, layer, timer, resize, patches = [];
  let pendingLoad;

  function clear() {
    clearTimeout(timer);
    patches = [];
    if (layer) layer.remove();
    layer = null;
    if (resize) resize.disconnect();
    resize = null;
  }

  function layout() {
    if (!plate || !layer) return;
    const width = plate.clientWidth;
    const height = plate.clientHeight;
    const ratio = Math.max(width / plate.naturalWidth, height / plate.naturalHeight);
    const fullWidth = plate.naturalWidth * ratio, fullHeight = plate.naturalHeight * ratio;
    for (const { area, canvas } of patches) {
      Object.assign(canvas.style, {
        left: ((width - fullWidth) / 2 + area.x * fullWidth) + "px",
        top: ((height - fullHeight) / 2 + area.y * fullHeight) + "px",
        width: area.w * fullWidth + "px", height: area.h * fullHeight + "px",
      });
    }
  }

  function animate() {
    if (!layer || document.hidden || motion.matches || plate.src !== currentUrl) { clear(); return; }
    const t = performance.now() * .001;
    for (const { area, canvas, source, draw } of patches) {
      const water = area.kind === "water";
      const height = canvas.height, width = canvas.width;
      // Shift short horizontal bands of the actual photograph. A standing wave adds depth to the swell.
      for (let row = 0; row < height; row += 3) {
        const v = row / height;
        const dy = water ? 1.8 * Math.sin(v * 10.5 + t * 1.4) + .55 * Math.sin(v * 20 - t * .9) : 0;
        const dx = water ? .95 * Math.sin(v * 8 + t) :
          (area.kind === "wheat" ? 1.45 : .7) * Math.sin(v * 3.4 + t * 1.5) * (.82 - .4 * v);
        const rows = Math.min(3, height - row);
        draw.drawImage(source, 4 + dx, 4 + row + dy, width, rows, 0, row, width, rows);
      }
    }
    timer = setTimeout(animate, 72);
  }

  function start() {
    clear();
    if (!plate || !plate.complete || !plate.naturalWidth || motion.matches || document.hidden) return;
    const regions = areas[occupied ? name + "-ocupado" : name] || areas[name];
    if (!regions) return;
    const land = plate.parentElement;
    if (!land) return;
    currentUrl = plate.src;
    layer = document.createElement("div");
    layer.setAttribute("aria-hidden", "true");
    layer.style.cssText = "position:absolute;inset:0;overflow:hidden;pointer-events:none";
    plate.after(layer);
    for (const area of regions) {
      const sw = area.w * plate.naturalWidth, sh = area.h * plate.naturalHeight;
      const scale = Math.min(1, 550 / sw, 320 / sh);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(8, Math.round(sw * scale));
      canvas.height = Math.max(8, Math.round(sh * scale));
      const source = document.createElement("canvas");
      source.width = canvas.width + 8;
      source.height = canvas.height + 8;
      const cache = source.getContext("2d"), draw = canvas.getContext("2d");
      if (!cache || !draw) { clear(); return; }
      const mx = 4 * sw / canvas.width, my = 4 * sh / canvas.height;
      cache.drawImage(plate, area.x * plate.naturalWidth - mx, area.y * plate.naturalHeight - my,
        sw + 2 * mx, sh + 2 * my, 0, 0, source.width, source.height);
      canvas.style.cssText = "position:absolute;mask-image:radial-gradient(ellipse at center,#000 26%,transparent 71%);-webkit-mask-image:radial-gradient(ellipse at center,#000 26%,transparent 71%)";
      layer.append(canvas);
      patches.push({ area, canvas, source, draw });
    }
    layout();
    if (window.ResizeObserver) { resize = new ResizeObserver(layout); resize.observe(plate); }
    animate();
  }

  window.Paisagem = {
    update(image, region, isOccupied = false) {
      if (pendingLoad && plate) plate.removeEventListener("load", pendingLoad);
      plate = image;
      name = region;
      occupied = Boolean(isOccupied);
      if (plate && !plate.complete) {
        clear();
        pendingLoad = start;
        plate.addEventListener("load", pendingLoad, { once: true });
      } else start();
    },
  };
  document.addEventListener("visibilitychange", start);
  motion.addEventListener("change", start);
})();
