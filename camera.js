(() => {
  "use strict";

  const viewport = document.getElementById("viewport");
  const land = document.getElementById("land");
  const decrease = document.getElementById("zoom-out");
  const increase = document.getElementById("zoom-in");
  const restore = document.getElementById("zoom-reset");
  const maxZoom = 2.5;
  let zoom = 1;
  let ratio = 0;
  let previousView;
  let drag;

  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", "Vista do cenário. Use mais e menos para ampliar e as setas para navegar.");

  function place(worldX, worldY, screenX, screenY) {
    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const worldWidth = Math.max(width, height * ratio) * zoom;
    const worldHeight = worldWidth / ratio;
    land.style.width = worldWidth + "px";
    land.style.height = worldHeight + "px";
    viewport.scrollLeft = worldX * worldWidth - screenX;
    viewport.scrollTop = worldY * worldHeight - screenY;
    viewport.classList.toggle("can-pan", worldWidth > width + 1 || worldHeight > height + 1);
    previousView = {width, height, worldWidth, worldHeight};
    decrease.disabled = zoom <= 1;
    increase.disabled = zoom >= maxZoom;
    restore.textContent = Number(zoom.toFixed(1)).toLocaleString("pt-BR") + "×";
  }

  // Resize preserves the image point at the center of the previous viewport.
  function layout(scene, frame, sceneRatio, reset = false) {
    if (scene !== land || frame !== viewport || !(sceneRatio > 0) || !viewport.clientHeight) return;
    const oldView = previousView;
    ratio = sceneRatio;
    if (reset || !oldView) zoom = 1;
    const keep = !reset && oldView;
    const x = keep ? (viewport.scrollLeft + oldView.width / 2) / oldView.worldWidth : .5;
    const y = keep ? (viewport.scrollTop + oldView.height / 2) / oldView.worldHeight : .5;
    place(x, y, viewport.clientWidth / 2, viewport.clientHeight / 2);
  }

  function setZoom(value, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    if (!previousView) return;
    const next = Math.min(maxZoom, Math.max(1, value));
    if (zoom === next) return;
    const worldX = (viewport.scrollLeft + x) / previousView.worldWidth;
    const worldY = (viewport.scrollTop + y) / previousView.worldHeight;
    zoom = next;
    place(worldX, worldY, x, y);
  }

  increase.onclick = () => setZoom(zoom + .25);
  decrease.onclick = () => setZoom(zoom - .25);
  restore.onclick = () => layout(land, viewport, ratio, true);

  viewport.addEventListener("wheel", event => {
    if (!ratio || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    event.preventDefault();
    const bounds = viewport.getBoundingClientRect();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.clientHeight : 1;
    const step = Math.max(-1, Math.min(1, event.deltaY * unit / 150));
    setZoom(zoom * Math.exp(-step * .24), event.clientX - bounds.left, event.clientY - bounds.top);
  }, {passive: false});

  viewport.addEventListener("keydown", event => {
    if (event.target !== viewport || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "+" || event.key === "=") increase.onclick();
    else if (event.key === "-") decrease.onclick();
    else if (event.key === "0") restore.onclick();
    else return;
    event.preventDefault();
  });

  // Touch keeps native scrolling and momentum. Mouse drag only starts on terrain.
  viewport.addEventListener("pointerdown", event => {
    if (event.pointerType === "touch" || event.button !== 0 || !viewport.classList.contains("can-pan") || event.target.closest("button")) return;
    drag = {id: event.pointerId, x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop};
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add("is-dragging");
  });
  viewport.addEventListener("pointermove", event => {
    if (drag?.id !== event.pointerId) return;
    viewport.scrollLeft = drag.left + drag.x - event.clientX;
    viewport.scrollTop = drag.top + drag.y - event.clientY;
  });
  viewport.addEventListener("lostpointercapture", () => {
    drag = null;
    viewport.classList.remove("is-dragging");
  });

  window.CameraVale = {layout};
})();
