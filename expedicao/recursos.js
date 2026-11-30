// One visual key for the names used by the rules, the atlas, the HUD and the map.
(() => {
  "use strict";

  const ink = "#26352D";
  const incision = d => '<path d="'+d+'" fill="none" stroke="'+ink+'" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>';
  const filled = d => '<path d="'+d+'"/>';
  const specs = [
    ["pedra","concreto","Pedra","#B8CAD7",
      filled("M-10 3 -7-5 0-8 8-4 10 3 6 7-5 8Z")+incision("M-7-5 -2-1 4-2 8-4M-2-1 -4 5M4-2 7 4")],
    ["barro","minerio","Barro","#F28B63",
      filled("M-4-10H4V-8L3-7V-5C6-4 8-1 7 3S3 7 3 8H-3C-3 7-7 6-7 2S-6-4-3-5V-7L-4-8Z")+
      '<path d="M5-4C12-6 11 1 7 2M-5-4C-12-6-11 1-7 2" fill="none" stroke="currentColor" stroke-width="2.1"/>'+incision("M-3-7H3M-5-1Q0 2 5-1")],
    ["feno","cereal","Feno","#ECCD76",
      '<path d="M-5 9 3-7" stroke="currentColor" stroke-width="2.1" fill="none"/>'+
      filled("M3-10Q7-7 3-3Q0-5 3-10ZM0-3Q-5-3-5-8Q0-7 0-3ZM2 0Q3-5 9-5Q8 0 2 0ZM-2 2Q-7 3-8-4Q-3-2-2 2ZM0 5Q2 0 7 1Q5 6 0 5Z")],
    ["madeira","flora","Madeira","#78C698",
      filled("M0-11 6-3H3L8 2H5L10 7H2V10H-2V7H-10L-5 2H-8L-3-3H-6Z")+incision("M-3 2 0 0M-2 6 1 3")],
    ["ovelha","comida","Ovelha","#F6EFE1",
      filled("M-8 3C-11 3-11-1-9-2C-10-6-6-7-4-6C-3-9 1-9 3-6C5-7 7-5 7-3L10-2L10 1L8 3L5 2C4 5 1 6-3 5C-5 6-7 5-8 3Z")+
      '<path d="M-6 3V8M2 4 3 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'+incision("M5-3 6 0M-7-1Q-7-3-5-3")],
    ["ouro","ouro","Ouro","#FFAD24",
      filled("M-10-3-5-8H5L10-3 0 9Z")+incision("M-10-3H10M-5-8-4-3 0 9 4-3 5-8M-4-3 0-8 4-3")],
    ["deserto","vazio","Deserto","#BDAB8D",
      '<circle cx="5.6" cy="-5.9" r="2"/>'+filled("M-11 7Q-7 6-2-4Q1 0 5 2Q2 2 0 1Q3 5 11 7Z")],
    ["mar","mar","Mar","#72B5C3",
      '<path d="M-10-4Q-7-1-4-4Q-1-6 2-4Q5-1 9-4M-10 1Q-7 4-4 1Q-1-1 2 1Q5 4 9 1M-10 6Q-7 9-4 6Q-1 4 2 6Q5 9 9 6" fill="none" stroke="currentColor" stroke-width="2.05" stroke-linecap="round"/>'],
  ];

  const itens = Object.freeze(specs.map(([id,motor,nome,cor,glifo]) =>
    Object.freeze({id,motor,nome,cor,glifo,produz:id!=="mar"&&id!=="deserto"})));
  const keys = new Map(itens.flatMap(item => [[item.id,item],[item.motor,item]]));
  const obter = key => keys.get(String(key).toLowerCase()) || null;
  function forma(key) {
    const r = obter(key);
    return r ? '<g class="rv-forma rv-'+r.id+'" color="'+r.cor+'" fill="currentColor" stroke="none">'+r.glifo+'</g>' : "";
  }
  function icone(key) {
    const r = obter(key);
    return r ? '<svg class="ico rv-icone rv-'+r.id+'" data-recurso="'+r.id+'" viewBox="-12 -12 24 24" aria-hidden="true" focusable="false">'+forma(r.id)+'</svg>' : "";
  }
  window.RecursosVisuais = Object.freeze({itens,obter,forma,icone});

  // Legacy controls use --r and --concreto etc.; resolve those tokens from the same catalog.
  const style=document.createElement("style");
  style.textContent=":root{"+itens.map(r=>"--rv-"+r.id+":"+r.cor+";--"+r.motor+":var(--rv-"+r.id+")").join(";")+"}"+
    itens.map(r=>".rv-"+r.id+",.r-"+r.motor+"{--rv-cor:var(--rv-"+r.id+");--r:var(--rv-cor)}").join("");
  document.head.append(style);
})();
