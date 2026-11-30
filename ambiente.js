(() => {
  "use strict";

  // Wind and rustle share the same recording perspective throughout the island.
  const climates = {
    mapa:    { wind: 490, air: 1200, swell: 0.09, rustle: 0.075 },
    feno:    { wind: 620, air: 2500, swell: 0.13, rustle: 0.11 },
    ovelha:  { wind: 540, air: 1800, swell: 0.10, rustle: 0.075 },
    madeira: { wind: 420, air: 3000, swell: 0.17, rustle: 0.15 },
    pedra:   { wind: 360, air: 1250, swell: 0.08, rustle: 0.045 },
    barro:   { wind: 740, air: 1850, swell: 0.32, rustle: 0.13 },
    deserto: { wind: 580, air: 1000, swell: 0.11, rustle: 0.09 },
    mar:     { wind: 980, air: 2100, swell: 0.115, rustle: 0.24 },
  };
  let context, master, wind, rustle, rustleLevel, swell, noise;
  let scene = "mapa", occupied = false, enabled = false;
  let pauseTimer, eventTimer, nextCall = 0, nextHoof = 0;
  const between = (low, high) => low + Math.random() * (high - low);

  function initialize() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return false;
    context = new Audio();
    master = context.createGain();
    master.gain.value = 0;
    master.connect(context.destination);
    // Crossfades hide the tiny seam at the boundary of these independent loops.
    noise = context.createBuffer(2, Math.round(context.sampleRate * 4), context.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const samples = noise.getChannelData(channel);
      let previous = 0;
      for (let i = 0; i < samples.length; i++) {
        previous = 0.22 * previous + 0.78 * between(-1, 1);
        samples[i] = previous;
      }
      const seam = 128;
      for (let i = 0; i < seam; i++) {
        const mix = i / seam;
        samples[i] = samples[samples.length - seam + i] * (1 - mix) + samples[i] * mix;
      }
    }
    function layer(type, volume, offset) {
      const source = context.createBufferSource();
      source.buffer = noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.Q.value = 0.55;
      const gain = context.createGain();
      gain.gain.value = volume;
      source.connect(filter).connect(gain).connect(master);
      source.start(0, offset);
      return { filter, gain };
    }
    wind = layer("lowpass", 0.75, 0).filter;
    const leaves = layer("bandpass", 0.13, 1.73);
    rustle = leaves.filter;
    rustleLevel = leaves.gain;
    swell = context.createOscillator();
    const depth = context.createGain();
    depth.gain.value = 220;
    swell.connect(depth).connect(wind.frequency);
    swell.start();
    tune();
    return true;
  }

  function tune() {
    if (!context) return;
    const now = context.currentTime;
    const climate = climates[scene];
    for (const [param, target] of [[wind.frequency, climate.wind], [rustle.frequency, climate.air],
      [rustleLevel.gain, climate.rustle], [swell.frequency, climate.swell]]) {
      param.setTargetAtTime(target, now, 0.45);
    }
  }

  function note(at, duration, startHz, endHz, volume, type = "sine") {
    const voice = context.createOscillator();
    voice.type = type;
    voice.frequency.setValueAtTime(startHz, at);
    voice.frequency.exponentialRampToValueAtTime(endHz, at + duration);
    const envelope = context.createGain();
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.014, duration / 3));
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    voice.connect(envelope).connect(master);
    voice.onended = () => { voice.disconnect(); envelope.disconnect(); };
    voice.start(at);
    voice.stop(at + duration + 0.01);
  }

  function tick() {
    if (!enabled || document.hidden || context.state !== "running") return;
    const now = context.currentTime;
    if (occupied && now >= nextHoof) {
      note(now, 0.11, 158, 54, 0.12, "triangle");
      note(now + 0.17, 0.09, 188, 73, 0.088, "triangle");
      nextHoof = now + between(0.62, 0.94);
    }
    if (now < nextCall) return;
    nextCall = now + between(3, 8);
    if (["madeira", "feno", "ovelha"].includes(scene)) {
      const pitch = between(1600, 2500);
      note(now, 0.15, pitch * 0.8, pitch, 0.032);
      note(now + 0.19, 0.21, pitch * 1.14, pitch * 0.87, 0.026);
    } else if (scene === "pedra" && !occupied) {
      const ring = between(640, 890);
      note(now, 0.22, ring, ring * 0.92, 0.05, "triangle");
      note(now, 0.12, ring * 2.67, ring * 2.6, 0.023);
    } else if (scene === "barro") {
      note(now, 0.09, 625, 320, 0.04);
    }
  }

  function sync() {
    clearTimeout(pauseTimer);
    clearInterval(eventTimer);
    if (!context) return;
    if (!enabled || document.hidden) {
      master.gain.setTargetAtTime(0, context.currentTime, 0.04);
      const suspend = () => {
        if ((!enabled || document.hidden) && context.state === "running") context.suspend().catch(() => {});
      };
      if (document.hidden) suspend();
      else pauseTimer = setTimeout(suspend, 260);
      return;
    }
    context.resume().then(() => {
      if (!enabled || document.hidden) { sync(); return; }
      master.gain.setTargetAtTime(0.24, context.currentTime, 0.15);
      clearInterval(eventTimer);
      eventTimer = setInterval(tick, 120);
    }).catch(() => {});
  }

  window.Ambiente = {
    setEnabled(value) {
      enabled = Boolean(value);
      if (enabled && !context && !initialize()) { enabled = false; return false; }
      sync();
      return enabled;
    },
    setScene(resource, isOccupied = false) {
      const nextScene = Object.hasOwn(climates, resource) ? resource : "mapa";
      if (scene !== nextScene) {
        scene = nextScene;
        if (context) nextCall = context.currentTime + between(0.4, 1.7);
        tune();
      }
      occupied = Boolean(isOccupied);
    },
  };
  document.addEventListener("visibilitychange", sync);
})();
