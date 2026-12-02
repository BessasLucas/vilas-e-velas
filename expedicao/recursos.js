// One visual key for the names used by the rules, the atlas, the HUD and the map.
(() => {
  "use strict";

  const ink = "#26352D";
  const incision = d => '<path d="'+d+'" fill="none" stroke="'+ink+'" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>';
  const filled = d => '<path d="'+d+'"/>';
  const specs = [
    ["pedra","concreto","Pedra","#B8CAD7",
      // Two hewn, irregular volumes: broad faces survive reduction to map size.
      filled("M-2-8 5-10 10-6 9 1 3 4-3 0Z")+
      incision("M-2-8 3-4 10-6M3-4V4")+
      filled("M-11-1-5-6 2-4 6 1 4 8-5 10-11 5Z")+
      incision("M-11-1-4 2 6 1M-4 2-5 10M-5-6-4-2")],
    ["barro","minerio","Barro","#F28B63",
      // Three clay bricks, with straight courses distinct from the stone facets.
      filled("M-11 1-7-3H11V6L7 9H-11ZM-7-6-3-9H9V-3L5 1H-7Z")+
      incision("M-11 1H7L11-3M7 1V9M-2 1V9M-7-6H5L9-9M5-6V1M-7 1H5")],
    ["feno","cereal","Feno","#ECCD76",
      '<path d="M-5 9 3-7" stroke="currentColor" stroke-width="2.1" fill="none"/>'+
      filled("M3-10Q7-7 3-3Q0-5 3-10ZM0-3Q-5-3-5-8Q0-7 0-3ZM2 0Q3-5 9-5Q8 0 2 0ZM-2 2Q-7 3-8-4Q-3-2-2 2ZM0 5Q2 0 7 1Q5 6 0 5Z")],
    ["madeira","flora","Madeira","#78C698",
      filled("M0-11 6-3H3L8 2H5L10 7H2V10H-2V7H-10L-5 2H-8L-3-3H-6Z")+incision("M-3 2 0 0M-2 6 1 3")],
    ["ovelha","comida","Ovelha","#F6EFE1",
      // Side-on sheep: fleece, a distinct lowered face, ear and sturdy legs.
      '<path d="M-9 3C-12 1-11-3-8-4C-8-7-4-8-2-6C0-8 3-7 4-6C5-8 8-7 9-5L11-5 10-2V2C10 5 6 6 5 3L3 5V10H0V6C-2 6-4 6-5 5V10H-8V5C-9 5-9 4-9 3Z" stroke="'+ink+'" stroke-width=".7" stroke-linejoin="round" paint-order="stroke fill"/>'+
      incision("M5-4 6 2Q7 4 9 2M-7-2Q-7-4-5-4")+
      '<circle cx="7.7" cy="-2.4" r=".85" fill="'+ink+'"/>'],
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
