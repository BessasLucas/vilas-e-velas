(() => {
  "use strict";
  const NS = "http://www.w3.org/2000/svg";
  const asset = new URL("../assets/", document.currentScript.src);
  const names = { concreto: "Pedra", minerio: "Barro", cereal: "Feno", flora: "Madeira", comida: "Ovelha", ouro: "Ouro", vazio: "Deserto" };
  const planNames = { rota: "Rota", nave: "Barco", posto: "Casa", cidadela: "Cabeçote", bastiao: "Bastião", sentinela: "Sentinela" };
  const anchorGlyph = "M0 -5V5M-5 1Q-4 5 0 6Q4 5 6 1M-3 -2H3M-1 -6a1 1 0 1 0 2 0a1 1 0 1 0 -2 0";
  const cast = n => Number(n.toFixed(2));
  const esc = value => String(value).replace(/[&"<>'\u0000-\u001f]/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch] || ""));
  const color = value => /^#[a-f0-9]{3,8}$/i.test(value || "") ? value : "#e0cd97";
  const element = tag => document.createElementNS(NS, tag);
  const pos = (x,y) => 'transform="translate('+cast(x)+' '+cast(y)+')"';
  function icon(key,x,y,size=1) {
    const transform='transform="translate('+x+' '+y+') scale('+size+')"';
    if(key==="porto") return '<path class="mv-icon" '+transform+' d="'+anchorGlyph+'"/>';
    const resource=RecursosVisuais.obter(key);
    return '<g class="mv-resource-symbol" '+transform+' color="'+resource.cor+'">'+RecursosVisuais.forma(key)+'</g>';
  }
  const sprite = (key,x,y,w,h,cor) => '<image class="mv-sprite" data-peca="'+key+'" href="'+esc((cor && window.Heraldica?.peca(key,cor)) || new URL(key+'.webp',asset).href)+'" x="'+cast(x)+'" y="'+cast(y)+'" width="'+cast(w)+'" height="'+cast(h)+'"/>';
  const states = new WeakMap();
  const squash = .72;
  const point = p => ({ x:p.x, y:p.y*squash });
  const middle = (a,b) => ({x:(a.x+b.x)/2,y:(a.y+b.y)/2});

  function bounds(vertices, pad) {
    const points = vertices.map(point);
    const left = Math.min(...points.map(p=>p.x)) - pad, right = Math.max(...points.map(p=>p.x)) + pad;
    const top = Math.min(...points.map(p=>p.y)) - pad, bottom = Math.max(...points.map(p=>p.y)) + pad;
    return {x:left,y:top,width:right-left,height:bottom-top};
  }

  const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
  function dimensions(state) {
    return {w:state.svg.clientWidth || innerWidth, h:state.svg.clientHeight || Math.max(360,innerHeight*.7)};
  }
  function fitScale(state) {
    const {w,h}=dimensions(state);
    return Math.min(w/state.full.width,h/state.full.height);
  }
  function camera(state) {
    return state?.frame ? {view:{...state.frame},full:{...state.full},nivel:state.zoom<1.2?"arquipelago":"territorio"} : null;
  }
  function forgetDetail(state) {
    if (state.detailHref?.startsWith("blob:")) URL.revokeObjectURL(state.detailHref);
    state.detailHref=null;
    state.highres.removeAttribute("href");
  }
  function requestDetails(state) {
    clearTimeout(state.detailTimer);
    state.detailRequest?.abort();
    if (!window.Terreno?.detalhar || !state.terrain.hasAttribute("href") || state.zoom<1.65) {
      forgetDetail(state); return;
    }
    state.detailTimer=setTimeout(async ()=>{
      const request=new AbortController();
      state.detailRequest=request;
      let nextUrl;
      try {
        const result=await window.Terreno.detalhar(state.jogo,{...state.frame},Math.ceil(dimensions(state).w*(window.devicePixelRatio||1)),request.signal);
        nextUrl=result?.href;
        if (!nextUrl||request.signal.aborted) return;
        const decoded=new Image();
        decoded.src=nextUrl;
        await decoded.decode();
        if (request.signal.aborted) return;
        const previous=state.detailHref;
        for (const attr of ["x","y","width","height","href"]) state.highres.setAttribute(attr,result[attr]);
        state.detailHref=nextUrl;
        if(previous!==nextUrl&&previous?.startsWith("blob:")) URL.revokeObjectURL(previous);
      } catch(error) {
        if(!request.signal.aborted&&!state.warnedDetail) {state.warnedDetail=true; console.warn("Detalhe do terreno indisponível",error);}
      } finally {
        if(nextUrl?.startsWith("blob:") && nextUrl!==state.detailHref) URL.revokeObjectURL(nextUrl);
      }
    },145);
  }

  function view(state,x,y,zoom,preset="livre") {
    if(!state.full) return;
    const {w,h}=dimensions(state), fit=fitScale(state), box=state.full;
    state.zoom=clamp(zoom,1,Math.max(1,6/fit));
    const scale=fit*state.zoom, width=w/scale, height=h/scale;
    function center(target,start,length,visible) {
      return visible>=length ? start+length/2 : clamp(target,start+visible/2,start+length-visible/2);
    }
    state.cx=center(x,box.x,box.width,width);
    state.cy=center(y,box.y,box.height,height);
    const frame={x:state.cx-width/2,y:state.cy-height/2,width,height};
    state.preset=preset;
    const boxString=[frame.x,frame.y,width,height].map(cast).join(" ");
    if (state.boxString===boxString && state.frame) return;
    state.boxString=boxString;
    state.frame=frame;
    state.svg.setAttribute("viewBox",boxString);
    state.svg.style.setProperty("--mv-caption",clamp(1.18/scale,.39,1.4).toFixed(3));
    state.svg.style.setProperty("--mv-point",clamp(1.05/scale,.16,1.55).toFixed(3));
    state.svg.style.setProperty("--mv-flag",clamp(1.05/scale,.17,.92).toFixed(3));
    // Near the ground buildings keep their world dimensions. At map scale,
    // preserve enough screen pixels for roofs, battlements and sails to read.
    state.svg.style.setProperty("--mv-estate-scale",Math.max(1,(w<550?.65:.79)/scale).toFixed(3));
    state.svg.classList.toggle("mv-wide",state.zoom<1.35 || scale<1.05);
    if(state.numberScale!==scale || state.numberCompact!==state.svg.classList.contains("mv-wide")) {
      state.numberScale=scale;
      state.numberCompact=state.svg.classList.contains("mv-wide");
      state.svg.style.setProperty("--mv-medal-scale",(1/scale).toFixed(5));
      layoutNumbers(state);
    }
    document.dispatchEvent(new CustomEvent("vivelas:camera",{detail:camera(state)}));
    requestDetails(state);
  }

  function fit(state) {
    if(state.full) view(state,state.full.x+state.full.width/2,state.full.y+state.full.height/2,1,"arquipelago");
  }

  function territoryZoom(state) {
    const {w}=dimensions(state);
    const span=clamp(w*.34,220,402);
    return (w/span)/fitScale(state);
  }
  function territoryAnchor(state) {
    const owned=Object.values(state.jogo.vertices).filter(v=>v.dono===(state.ctx.foco??state.jogo.atual));
    if(owned.length) return point(owned[0]);
    const islands=new Map();
    for(const tile of state.jogo.setores) {
      if(tile.ilhota) continue;
      if(!islands.has(tile.ilha)) islands.set(tile.ilha,[]);
      islands.get(tile.ilha).push(tile);
    }
    const main=[...islands.values()].sort((a,b)=>b.length-a.length)[0]||state.jogo.setores;
    const cx=main.reduce((sum,t)=>sum+t.x,0)/main.length;
    const cy=main.reduce((sum,t)=>sum+t.y,0)/main.length;
    const candidates=Object.values(state.jogo.vertices).filter(v=>v.setores.length>=2&&state.ctx.alvos.vertices.has(v.id)&&v.setores.some(id=>state.jogo.setores[id].ilha===main[0].ilha));
    const distance=p=>(p.x-cx)**2+((p.y-cy)*squash)**2;
    return point((candidates.length?candidates:main).reduce((a,b)=>distance(a)<=distance(b)?a:b));
  }
  function initialView(state) {
    const p=territoryAnchor(state);
    view(state,p.x,p.y,territoryZoom(state),"territorio");
  }

  function local(svg,x,y) {
    const matrix = svg.getScreenCTM();
    return matrix ? new DOMPoint(x,y).matrixTransform(matrix.inverse()) : new DOMPoint(0,0);
  }

  function zoomAround(state,factor,x,y) {
    const before=local(state.svg,x,y);
    view(state,state.cx,state.cy,state.zoom*factor);
    const after=local(state.svg,x,y);
    view(state,state.cx+before.x-after.x,state.cy+before.y-after.y,state.zoom);
  }

  function setup(svg) {
    const state={svg,points:new Map(),zoom:1,dragged:false};
    states.set(svg,state);
    svg.setAttribute("role","group");
    svg.setAttribute("tabindex","0");
    const terrain=element("image"), highres=element("image"), landmarks=element("g"), marks=element("g");
    terrain.id="vivelas-superficie";
    highres.setAttribute("class","mv-terrain-detail");highres.setAttribute("preserveAspectRatio","none");highres.style.pointerEvents="none";
    landmarks.setAttribute("class","mv-landmarks");landmarks.style.pointerEvents="none";
    terrain.setAttribute("class","mv-terrain");
    terrain.setAttribute("preserveAspectRatio","none"); terrain.style.pointerEvents="none";
    marks.setAttribute("class","mv-world");
    const defs=element("defs");
    const pattern=element("pattern");
    pattern.id="mv-road-gravel";
    pattern.setAttribute("patternUnits","userSpaceOnUse");
    pattern.setAttribute("width","27");pattern.setAttribute("height","7.2");
    pattern.setAttribute("viewBox","65 46 360 63");pattern.setAttribute("preserveAspectRatio","none");
    const gravel=element("image");gravel.setAttribute("width","500");gravel.setAttribute("height","159");
    gravel.setAttribute("href",new URL("estrada.webp",asset).href);
    pattern.append(gravel);defs.append(pattern);
    const hatch=element("pattern");
    hatch.id="mv-royal-weave";hatch.setAttribute("patternUnits","userSpaceOnUse");
    hatch.setAttribute("width","9");hatch.setAttribute("height","9");
    hatch.innerHTML='<path d="M-1 8L8 -1M1 10L10 1" fill="none" stroke="#f1ddbe" stroke-width=".83"/>';
    defs.append(hatch);
    const grid=element("g");
    grid.id="vivelas-malha";grid.setAttribute("aria-hidden","true");
    grid.setAttribute("pointer-events","none");
    svg.replaceChildren(defs,terrain,highres,grid,landmarks,marks);
    Object.assign(state,{terrain,highres,grid,landmarks,marks});
    if(window.ResizeObserver) {
      const observer=new ResizeObserver(()=>{
        if(!state.frame||!svg.clientWidth||!svg.clientHeight)return;
        if(state.preset==="territorio") view(state,state.cx,state.cy,territoryZoom(state),"territorio");
        else if(state.preset==="arquipelago") fit(state);
        else view(state,state.cx,state.cy,state.zoom);
      });
      observer.observe(svg);
    }
    function gesture() {
      const p=[...state.points.values()];
      if (!p.length) return null;
      if (p.length===1) return {x:p[0].x,y:p[0].y,d:0};
      return {x:(p[0].x+p[1].x)/2,y:(p[0].y+p[1].y)/2,d:Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)};
    }
    svg.addEventListener("pointerdown",e=>{
      if (e.button!==0 || !state.home) return;
      if (!state.points.size) state.dragged=false;
      state.points.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY});
      if (state.points.size>1) state.dragged=true;
    });
    svg.addEventListener("pointermove",e=>{
      const p=state.points.get(e.pointerId);
      if (!p) return;
      const old=gesture();
      p.x=e.clientX; p.y=e.clientY;
      if (!state.dragged && Math.hypot(p.x-p.startX,p.y-p.startY)<5) return;
      state.dragged=true;svg.classList.add("mv-drag");
      try { svg.setPointerCapture(e.pointerId); } catch {}
      const now=gesture(), a=local(svg,old.x,old.y), b=local(svg,now.x,now.y);
      view(state,state.cx+a.x-b.x,state.cy+a.y-b.y,state.zoom);
      if (old.d>0 && now.d>0) zoomAround(state,now.d/old.d,now.x,now.y);
    });
    function release(e) { state.points.delete(e.pointerId);if(!state.points.size)svg.classList.remove("mv-drag"); }
    window.addEventListener("pointerup",release);
    window.addEventListener("pointercancel",release);
    svg.addEventListener("wheel",e=>{
      if (!state.home) return;
      e.preventDefault(); const delta=e.deltaY*(e.deltaMode===1?16:1);
      zoomAround(state,Math.exp(-Math.max(-250,Math.min(250,delta))*.0018),e.clientX,e.clientY);
    },{passive:false});
    document.getElementById("map-fit")?.addEventListener("click",()=>fit(state));
    for (const [id,factor] of [["map-zoom-in",1.32],["map-zoom-out",1/1.32]]) {
      document.getElementById(id)?.addEventListener("click",()=>{if(state.home)view(state,state.cx,state.cy,state.zoom*factor);});
    }
    svg.addEventListener("click",e=>{
      if (state.dragged && e.detail) { e.stopImmediatePropagation();state.dragged=false;return; }
      const medal=e.target.closest(".mv-label.mv-operable");
      if(medal){
        const sector=state.marks.querySelector('.mv-sector-target[data-setor="'+medal.dataset.setor+'"]');
        if(sector){ e.stopImmediatePropagation();sector.dispatchEvent(new MouseEvent("click",{bubbles:true})); }
        return;
      }
      const item=e.target.closest("[data-inspecao]");
      if (!item || e.target.closest("[data-tipo]") || state.hasTargets) return;
      e.stopImmediatePropagation();
      const tipo=item.dataset.inspecao;
      document.dispatchEvent(new CustomEvent("paisagem:inspecionar",{detail:{jogo:state.jogo,tipo,
        id:tipo==="setor" || tipo==="mar" ? Number(item.dataset.id) : item.dataset.id}}));
    },true);
    svg.addEventListener("keydown",e=>{
      if(state.frame && e.target===svg) {
        const deltas={ArrowLeft:[-.18,0],ArrowRight:[.18,0],ArrowUp:[0,-.18],ArrowDown:[0,.18]};
        if(deltas[e.key]) {
          const [dx,dy]=deltas[e.key];e.preventDefault();
          view(state,state.cx+dx*state.frame.width,state.cy+dy*state.frame.height,state.zoom);return;
        }
        if(["+","=","-","0"].includes(e.key)) {
          e.preventDefault();if(e.key==="0") fit(state);
          else view(state,state.cx,state.cy,state.zoom*(e.key==="-"?1/1.32:1.32));
          return;
        }
      }
      if (!["Enter"," "].includes(e.key) || !e.target.closest("[data-id]")) return;
      e.preventDefault();e.target.dispatchEvent(new MouseEvent("click",{bubbles:true}));
    });
    return state;
  }

  function target(tipo,id,legal,neutral,dica,label,owned=false) {
    const attr=legal ? 'data-tipo="'+tipo+'"' : neutral ? 'data-inspecao="'+tipo+'"' : "";
    const interactive=legal || (neutral && (tipo==="setor"||owned));
    return attr+' data-id="'+esc(id)+'"'+(dica?' data-dica="'+esc(dica)+'"':"")+
      (interactive?' tabindex="0" role="button"':owned?' role="img"':"")+
      (interactive||owned?' aria-label="'+esc(label)+'"':"");
  }

  function ownedPiece(key,cor,x,y,width,height) {
    const widthHalf=width*.46;
    // Boats have a keel, whereas buildings sit on a wide stone footing. Both
    // accept the owner's livery without changing the anchor on the map.
    const footing=key==="barco"
      ? 'M-'+widthHalf+' -2Q-'+widthHalf*.50+' 5 0 5Q'+widthHalf*.65+' 5 '+widthHalf+' -2Q0 2 -'+widthHalf+' -2Z'
      : 'M-'+widthHalf+' -2L-'+widthHalf*.78+' 2.5L0 5L'+widthHalf*.90+' 1.8L'+widthHalf+' -2L0 .6Z';
    return '<g class="mv-estate" data-unidade="'+key+'" style="--mv-house-color:'+color(cor)+'">'+
      '<path class="mv-footing" d="'+footing+'"/>'+
      sprite(key,x,y,width,height,cor)+'</g>';
  }

  function flag(x,y,cor) {
    return '<g '+pos(x,y)+'><g class="mv-owner"><path d="M0 2V-9"/><path fill="'+color(cor)+'" d="M0 -9L9 -8L7 -5L9 -3H0Z"/></g></g>';
  }
  // A shared strip of the road photograph supplies the gravel. Each pair of
  // endpoints gets its own worn banks and wheel ruts following the same bend.
  function cartTrack(edge, length, cor) {
    let hash=0;
    for(const char of edge.id) hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
    const bend=(hash%2?-1:1)*(3.3+(hash%17)*.12);
    const phase=(hash%73)*.21;
    const path=[],left=[],right=[],rutLeft=[],rutRight=[],ownership=[],curbInner=[],joints=[];
    const n=18;
    for(let i=0;i<=n;i++) {
      const t=i/n, x=(t-.5)*length;
      const envelope=Math.sin(Math.PI*t);
      const y=bend*envelope*envelope + 1.05*Math.sin(2*Math.PI*t)*envelope;
      const width=(2.7+.36*Math.sin(phase+9*t)+.22*Math.sin(17*t))*(.87+.13*envelope);
      const pair=(offset)=>cast(x)+" "+cast(y+offset);
      path.push(pair(0));
      left.push(pair(-width-.3*Math.sin(i*3+phase)));
      right.push(pair(width+.35*Math.cos(i*2+phase)));
      rutLeft.push(pair(-width*.51)); rutRight.push(pair(width*.47));
      // The colored verge meets neighboring roads at the actual shared vertex.
      ownership.push(pair(-width*.78*Math.min(1,t*8,(1-t)*8)));
      const innerWidth=-width*(.24+.09*Math.sin(i*1.73+phase));
      curbInner.push(pair(innerWidth));
      if(i>0&&i<n) joints.push("M"+cast(x-.15)+" "+cast(y-width)+"L"+cast(x+.19)+" "+cast(y+innerWidth));

    }
    const line=points=>"M"+points.join("L");
    const verge=line(ownership), surface=line(left)+"L"+right.reverse().join("L")+"Z";
    const curb=line(left)+"L"+curbInner.reverse().join("L")+"Z";
    return '<g class="mv-cart-track" style="--mv-road-color:'+color(cor)+'"><path d="'+line(path)+'" fill="none" stroke="#807153" stroke-opacity=".37" stroke-linecap="round" stroke-width="7.1"/>'+
      '<path d="'+surface+'" fill="url(#mv-road-gravel)" opacity=".96"/>'+
      '<path class="mv-earth-pigment" d="'+surface+'"/>'+
      '<g class="mv-curbstones"><path class="mv-curb-face" d="'+curb+'"/><path class="mv-curb-grain" fill="url(#mv-road-gravel)" d="'+curb+'"/>'+
      '<path class="mv-curb-joints" d="'+joints.join(" ")+'"/></g>'+
      '<path d="'+line(rutLeft)+' '+line(rutRight)+'" fill="none" stroke="#71593b" stroke-opacity=".57" stroke-width=".49" stroke-linecap="round"/>'+
      '<path class="mv-verge-outline" d="'+verge+'"/><path class="mv-verge" d="'+verge+'"/></g>';
  }

  function drawGrid(state) {
    const {vertices,arestas}=state.jogo;
    const groups=[[],[],[]];
    const coords=v=>cast(v.x)+","+cast(v.y*squash);
    for(const edge of Object.values(arestas)) {
      groups[edge.terras].push("M"+coords(vertices[edge.a])+"L"+coords(vertices[edge.b]));
    }
    // In the unprojected axial board the six sides have normals separated by 60°.
    // Take the support of all actual corners so even the outermost sea routes fit.
    const cos30=Math.sqrt(3)/2;
    let apothem=0;
    for(const {x,y} of Object.values(vertices)){
      apothem=Math.max(apothem,Math.abs(y),Math.abs(cos30*x+y/2),Math.abs(cos30*x-y/2));
    }
    apothem+=6;
    const r=apothem/cos30, h=apothem*squash;
    const frame="M"+[[-r,0],[-r/2,-h],[r/2,-h],[r,0],[r/2,h],[-r/2,h]]
      .map(([x,y])=>cast(x)+","+cast(y)).join("L")+"Z";
    const lines=["sea","coast","land"].map((type,i)=>{
      const d=groups[i].join("");
      return '<g class="mv-grid-'+type+'"><path class="mv-grid-bed" d="'+d+'"/>'+
        '<path id="mv-grid-'+type+'" class="mv-grid-line" d="'+d+'"/></g>';
    }).join("");
    state.grid.innerHTML='<path class="mv-offboard" fill-rule="evenodd" d="M-20000 -20000h40000v40000h-40000z'+frame+'"/>'+
      lines+'<path class="mv-frame-shadow" d="'+frame+'"/><path class="mv-frame-gilt" id="mv-board-frame" d="'+frame+'"/>';
  }

  const crownPath="M-7 -3L-3 0L0 -5L3 0L7 -3L5 4H-5ZM-5 6H5";
  function occupiedSector(s,points) {
    // The royal boundary sits above the shared terrain seams.
    const p=point(s), localPoints=s.vertices.map(id=>{
      const v=points[id];return cast(v.x-p.x)+","+cast(v.y-p.y);
    }).join(" ");
    const camp=window.OcupacaoReal?.desenhar(s) || sprite("exercito",-21,-26,46,46);
    return '<g class="mv-occupation" data-setor="'+s.id+'" '+pos(p.x,p.y)+' aria-hidden="true" pointer-events="none">'+
      '<polygon class="mv-royal-ground" points="'+localPoints+'"/>'+
      '<polygon class="mv-royal-weave" points="'+localPoints+'"/>'+
      '<polygon class="mv-royal-edge" points="'+localPoints+'"/><polygon class="mv-royal-stitch" points="'+localPoints+'"/>'+
      '<g class="mv-camp-art">'+camp+'</g></g>';
  }

  function sectorLabel(s,ctx,blocked,own,protectedHere,protectedFocus,legal,title) {
    const n=s.numero, strong=n===6||n===8, yielded=Boolean(n&&ctx.soma===n&&(!blocked||protectedHere));
    const classes=["mv-label",n?"mv-producing":"mv-barren"];
    if(strong) classes.push("mv-frequent");
    if(own) classes.push("mv-numero-proprio");
    if(blocked) classes.push("mv-blocked");
    if(protectedHere) classes.push("mv-protected");
    if(yielded) classes.push("mv-yield");
    if(legal) classes.push("mv-ready");
    const chances=ProbabilidadeDados.combinacoes(n);
    const glyph=n||!blocked?icon(s.tipo,0,0,.83):"";
    return '<g class="'+classes.join(" ")+'" data-setor="'+s.id+'" data-setor-numero="'+s.id+'"'+
      (n?' data-cifra="'+n+'" data-chances="'+chances+'"':"")+(protectedFocus?' data-protegido-foco="true"':"")+
      ' data-dica="setor:'+s.id+'" aria-hidden="true"><title>'+esc(title)+'</title>'+
      '<g class="mv-medal"><rect class="mv-choice" rx="6"/><rect class="mv-number-plate" rx="4"/>'+
      (n?'<text class="mv-value" dominant-baseline="central" text-anchor="middle">'+n+'</text>':"")+
      (glyph?'<g class="mv-number-icon"><circle class="mv-symbol-well" r="9.5"/>'+glyph+'</g>':"")+
      (blocked?'<path class="mv-number-crown" d="'+crownPath+'"/>':"")+
      (n?'<g class="mv-probability">'+ProbabilidadeDados.pontos(n)+'</g>':"")+
      (own?'<path class="mv-own-number" stroke="'+color(ctx.jogo.jogadores[ctx.foco]?.cor)+'" d="M0 -3.2V3.2"/>':"")+
      '</g></g>';
  }

  function overlap(a,b,pad) {
    return Math.max(0,Math.min(a.x+a.hw,b.x+b.hw)+pad-Math.max(a.x-a.hw,b.x-b.hw))*
      Math.max(0,Math.min(a.y+a.hh,b.y+b.hh)+pad-Math.max(a.y-a.hh,b.y-b.hh));
  }
  function highlightNumbers(state) {
    for(const b of state.badges || []) b.node.classList.toggle("mv-cifra-escolhida",b.own&&b.s.numero!=null&&b.s.numero===state.chosenNumber);
  }
  function layoutNumbers(state) {
    if(!state.badges?.length) return;
    const scale=state.numberScale||1;
    const compact=scale<.92, micro=scale<.32;
    state.svg.classList.toggle("mv-compact-numbers",compact);
    state.svg.classList.toggle("mv-micro-numbers",micro);
    const estateScale=Math.max(1,(dimensions(state).w<550?.65:.79)/scale);
    const blocks=state.numberObstacles.map(o=>{
      const k=scale*(o.estate?estateScale:1);
      return {x:o.x*scale,y:o.y*scale-o.h*k*.44,hw:o.w*k*.42,hh:o.h*k*.41};
    });
    const occupants=[];
    // Reserve every cell's default number position before displacing a label.
    // This keeps the nearest neighbor legible even if it is processed later.
    for(const b of state.badges) {
      const digits=String(b.s.numero||"").length, wide=digits>1;
      b.w=compact?(digits?(wide?31:26)-(micro?6:0):17):(digits?(wide?60:52):26);
      b.h=compact?(micro?17:21):(digits?33:23);
      if(b.blocked) {
        if(compact&&digits)b.h+=9;
        if(!compact&&digits)b.w+=15;
      }
      b.base=b.blocked?[-12,17]:[0,0];
      const r={x:b.s.x*scale+b.base[0]*scale,y:b.s.y*squash*scale+b.base[1]*scale,hw:b.w/2,hh:b.h/2};
      b.reserved=r;occupants.push(r);
    }
    for(const b of state.badges) {
      const {s,node,w,h,reserved,base}=b;
      const naturalX=s.x*scale,naturalY=s.y*squash*scale;
      const offsets=b.blocked?[base,[-19,15],[-9,22],[-21,9],[5,19],[11,20],[-16,6]] :
        [base,[0,9],[-10,5],[10,5],[0,-10],[-17,8],[17,8],[-12,-9],[12,-9],[0,17],[-24,0],[24,0],[0,-17]];
      let cost=Infinity, chosen=base;
      for(const [dx,dy] of offsets){
        const r={x:naturalX+dx*scale,y:naturalY+dy*scale,hw:w/2,hh:h/2};
        let score=Math.hypot(dx-base[0],dy-base[1])*.12;
        for(const other of occupants) if(other!==reserved) score+=overlap(r,other,1)*120;
        for(const block of blocks) score+=overlap(r,block,1)*1.6;
        if(score<cost){cost=score;chosen=[dx,dy];if(score===0)break;}
      }
      reserved.x=naturalX+chosen[0]*scale;reserved.y=naturalY+chosen[1]*scale;
      node.setAttribute("transform","translate("+cast(s.x+chosen[0])+" "+cast(s.y*squash+chosen[1])+")");
      for(const rect of node.querySelectorAll("rect")) {
        const extra=rect.classList.contains("mv-choice")?2.6:0;
        rect.setAttribute("x",-w/2-extra);rect.setAttribute("y",-h/2-extra);
        rect.setAttribute("width",w+2*extra);rect.setAttribute("height",h+2*extra);
      }
      const stackedCrown=compact&&b.blocked&&s.numero;
      const numberX=compact?(micro?-4:-5):(b.blocked?-1:-8);
      const numberY=stackedCrown?2.7:-2;
      const n=node.querySelector(".mv-value");if(n){n.setAttribute("x",numberX);n.setAttribute("y",numberY);}
      const iconX=s.numero?w/2-(compact?(micro?5:6):10.7):0;
      const iconScale=compact?(micro?.53:.65):1;
      node.querySelector(".mv-number-icon")?.setAttribute("transform","translate("+iconX+" "+(stackedCrown?3:0)+") scale("+iconScale+")");
      const crownX=compact||!s.numero?0:-w/2+9;
      node.querySelector(".mv-number-crown")?.setAttribute("transform","translate("+crownX+" "+(stackedCrown?-h/2+5:0)+") scale("+((compact&&s.numero)?.8:1)+")");
      node.querySelector(".mv-probability")?.setAttribute("transform","translate("+(compact?0:numberX)+" "+(h/2-3)+")");
      node.querySelector(".mv-own-number")?.setAttribute("transform","translate("+(-w/2+1.4)+" "+(stackedCrown?2:0)+")");
    }
    highlightNumbers(state);
  }

  function paint(ctx,state) {
    const { jogo, alvos, soma }=ctx, neutral=!state.hasTargets, sectors=[],ports=[],roads=[],settlements=[],hit=[],labels=[],plans=[];
    const vertices=jogo.vertices;
    const numberMarkup=[], badgeData=[], obstacles=[], occupancy=[];
    const translated=Object.fromEntries(Object.values(vertices).map(v=>[v.id,point(v)]));
    function shape(cell) { return cell.vertices.map(id=>cast(translated[id].x)+","+cast(translated[id].y)).join(" "); }
    for (const tile of jogo.mares) {
      if (neutral) sectors.push('<polygon class="mv-area" '+target("mar",tile.id,false,true,null,"Mar")+' points="'+shape(tile)+'"/>');
    }
    for (const s of jogo.setores) {
      const p=point(s), legal=alvos.setores.has(s.id), blocked=s.id===jogo.anomalia;
      const buildings=s.vertices.map(id=>vertices[id]).filter(v=>v.dono!=null);
      const own=buildings.some(v=>v.dono===ctx.foco);
      const shielded=blocked && s.numero && typeof Regras!=="undefined"
        ? buildings.filter(v=>Regras.temTecnologia(jogo.jogadores[v.dono],"escudos")) : [];
      const protectedFocus=shielded.some(v=>v.dono===ctx.foco);
      const title=names[s.tipo]+(s.numero?" · Produção no "+s.numero+" · "+ProbabilidadeDados.descricao(s.numero):". Sem produção")+
        (blocked?" · Setor ocupado pelo exército real."+(s.numero?shielded.length?" Apenas construções com Abrigos produzem.":" Produção bloqueada.":""):"")+
        (own?" · Você tem uma construção neste setor.":"");
      sectors.push('<g class="mv-sector-target" data-setor="'+s.id+'" '+target("setor",s.id,legal,neutral,"setor:"+s.id,title,true)+
        '><title>'+esc(title)+'</title><polygon class="mv-area" points="'+shape(s)+'"/></g>');
      if(blocked) occupancy.push(occupiedSector(s,translated));
      numberMarkup.push(sectorLabel(s,ctx,blocked,own,shielded.length>0,protectedFocus,legal,title));
      badgeData.push({s,blocked,own,operable:legal||neutral});
    }
    for (const e of jogo.entrepostos) {
      const p=point(e),[a,b]=e.vertices.map(id=>translated[id]);
      const encomendas=jogo.contratos?.abertos?.filter(c=>c.entreposto===e.id).length || 0;
      const mar=jogo.arestas[[...e.vertices].sort().join("|")]?.mar;
      ports.push('<g class="mv-harbor" data-dica="entreposto:'+e.id+'" '+(neutral&&mar!=null?'data-inspecao="mar" data-id="'+mar+'"':"")+'><title>Entreposto '+String.fromCharCode(65+e.id)+' · '+names[e.recurso]+' 2:1</title>'+
        '<path class="mv-mooring" d="M'+p.x+' '+p.y+'L'+a.x+' '+a.y+'M'+p.x+' '+p.y+'L'+b.x+' '+b.y+'"/>'+
        '<g '+pos(p.x,p.y)+'><g class="mv-tag"><rect class="mv-port-label" x="-24" y="-7" width="48" height="14" rx="3"/>'+icon("porto",-18,0,.56)+
        '<text x="-11" y="3.1">'+String.fromCharCode(65+e.id)+' · 2:1</text>'+icon(e.recurso,15,0,.58)+
        (encomendas?'<circle cx="23" cy="-7" r="3" fill="#ffcf77"/>':"")+'</g></g></g>');
    }
    for (const e of Object.values(jogo.arestas)) {
      const a=translated[e.a],b=translated[e.b], m=middle(a,b), len=Math.hypot(b.x-a.x,b.y-a.y),angle=Math.atan2(b.y-a.y,b.x-a.x)*180/Math.PI;
      const legal=alvos.arestas.has(e.id), own=e.dono!=null;
      const owner=own?jogo.jogadores[e.dono]:null;
      const label=own?(e.peca==="nave"?"Barco":"Estrada")+" de "+owner.nome:"Fronteira";
      const attrs=target("aresta",e.id,legal,neutral,"aresta:"+e.id,label,own);
      const axis='transform="translate('+cast(m.x)+' '+cast(m.y)+') rotate('+cast(angle)+')"';
      if (own) {
        if(e.peca==="nave")obstacles.push({x:m.x,y:m.y,w:39,h:41,estate:true});
        const cor=jogo.jogadores[e.dono].cor;
        if(e.peca==="nave") settlements.push({y:m.y,svg:'<g '+attrs+' '+pos(m.x,m.y)+'><title>'+esc(label)+'</title>'+(ctx.naveEscolhida===e.id?'<ellipse class="mv-selected" rx="15" ry="5"/>':'')+ownedPiece("barco",cor,-19,-38,39,41)+flag(12,-9,cor)+'</g>'});
        else roads.push('<g '+attrs+'><title>'+esc(label)+'</title><g '+axis+'>'+cartTrack(e,len,cor)+'</g></g>');
      }
      if (legal || neutral) {
        if (!own || legal) hit.push('<g class="mv-edge'+(legal?' mv-legal':'')+'" '+attrs+' '+axis+'>'+
          '<rect class="mv-hit" x="'+(-len*.35)+'" y="'+(legal?-9:-4)+'" width="'+(len*.70)+'" height="'+(legal?18:8)+'"/>'+
          (legal?'<path class="mv-edge-line" d="M'+(-len*.31)+' 0H'+len*.31+'"/>':'')+'</g>');
      }
    }
    for (const v of Object.values(vertices)) {
      const p=translated[v.id], own=v.dono!=null, sent=v.sentinela, legal=alvos.vertices.has(v.id);
      const owner=own?jogo.jogadores[v.dono]:sent?jogo.jogadores[sent.dono]:null;
      const kind=sent?"Sentinela":own?["","Casa","Cabeçote","Bastião"][v.nivel]:"";
      const label=owner?kind+" de "+owner.nome:"Local de construção";
      const attrs=target("vertice",v.id,legal,neutral,"vertice:"+v.id,label,Boolean(owner));
      if (own || sent) {
        const cor=jogo.jogadores[own?v.dono:sent.dono].cor;
        const big=own&&v.nivel>=2, width=sent?25:big?(v.nivel===3?53:44):35, height=sent?26:big?width*.92:27;
        obstacles.push({x:p.x,y:p.y,w:width,h:height,estate:!sent});
        const tag=sent?'<text class="mv-rank" x="10" y="-7">'+sent.nivel+(sent.ativa?'●':'○')+'</text>':v.nivel===3?'<text class="mv-rank" x="12" y="-27">III</text>':"";
        settlements.push({y:p.y,svg:'<g '+attrs+' '+pos(p.x,p.y)+'><title>'+esc(label)+'</title>'+(ctx.sentinelaEscolhida===v.id?'<ellipse class="mv-selected" rx="12" ry="5"/>':'')+(sent?sprite("exercito",-width/2,-height+2,width,height):ownedPiece(big?"cabecote":"casa",cor,-width/2,-height+2,width,height))+flag(width*.30,-height*.37,cor)+tag+'</g>'});
        if (own && soma && soma!==7 && jogo.ultimaProducao?.turno===jogo.turno) {
          const n=v.setores.filter(id=>{const s=jogo.setores[id];return s.numero===soma&&(s.id!==jogo.anomalia || (typeof Regras!=="undefined" && Regras.temTecnologia(jogo.jogadores[v.dono],"escudos")));}).length*Math.min(v.nivel,2);
          if(n) labels.push('<text class="mv-gain" x="'+p.x+'" y="'+(p.y-height-3)+'">+'+n+'</text>');
        }
      }
      if(legal || (neutral && !own&&!sent && v.setores.length)) {
        hit.push('<g class="mv-vertex'+(legal?' mv-legal':'')+'" '+attrs+' '+pos(p.x,p.y)+'><circle class="mv-hit" r="'+(legal?11:5)+'"/>'+
          (legal?'<g class="mv-pin"><circle class="mv-pin-rim" r="5.7"/><circle class="mv-pin-light" r="4.65"/><path class="mv-dot" d="M0 -2.9L2.9 0L0 2.9L-2.9 0Z"/></g>':'')+'</g>');
      }
    }
    for(const pl of ctx.planos || []) {
      const id=pl.id, ed=jogo.arestas[id];
      const p=pl.tipo==="vertice"?translated[id]:ed&&middle(translated[ed.a],translated[ed.b]);
      if (!p) continue;
      plans.push('<g class="mv-plan" '+pos(p.x,p.y)+' data-tipo="plano" data-id="'+esc(pl.modo+":"+id)+'" role="button" tabindex="0"><path d="M0 0V-12"/><rect x="-19" y="-26" width="38" height="14" rx="3"/><text y="-16">'+esc(planNames[pl.modo]||pl.modo)+'</text></g>');
    }
    if(window.MarcosVivos?.draw) {
      const decorations=window.MarcosVivos.draw(jogo,point);
      if(decorations!==state.decorations){state.landmarks.innerHTML=decorations;state.decorations=decorations;}
    }
    // During inspection, a visible building owns the click on its roof. During
    // placement, the legal targets must remain reachable above every piece.
    const targets=hit.join("");
    state.marks.innerHTML=sectors.join("")+occupancy.join("")+(neutral?targets:"")+ports.join("")+roads.join("")+
      settlements.sort((a,b)=>a.y-b.y).map(s=>s.svg).join("")+labels.join("")+
      '<g class="mv-numbers">'+numberMarkup.join("")+'</g>'+(neutral?"":targets)+plans.join("");
    state.badges=badgeData;state.numberObstacles=obstacles;
    const nodes=state.marks.querySelectorAll(".mv-numbers > .mv-label");
    badgeData.forEach((b,i)=>{b.node=nodes[i];b.node.classList.toggle("mv-operable",b.operable);});
    layoutNumbers(state);
  }
  let current, inspecting=false;
  const empty=()=>({vertices:new Set(),arestas:new Set(),setores:new Set(),plano:false});
  function refresh(state) {
    const ctx=state.ctx;
    const overlay=inspecting ? {...ctx, alvos:empty(),planos:[]} : ctx;
    state.hasTargets=Boolean(overlay.alvos.vertices.size||overlay.alvos.arestas.size||overlay.alvos.setores.size);
    state.svg.classList.toggle("mv-inspect",inspecting);
    state.svg.classList.toggle("mv-planning",Boolean(overlay.alvos.plano));
    paint(overlay,state);
  }
  async function loadLandscape(state) {
    const ticket=Symbol("terrain");
    state.request=ticket;
    const stage=state.svg.closest("#palco") || state.svg.parentElement;
    if (!state.loading) {
      const panel=document.createElement("div");
      panel.className="mv-loading";
      const message=document.createElement("p");
      message.setAttribute("role","status");
      message.setAttribute("aria-live","polite");
      const button=document.createElement("button");
      button.type="button";
      button.textContent="Tentar novamente";
      button.addEventListener("click",()=>loadLandscape(state));
      panel.append(message, button);
      stage.append(panel);
      state.loading={panel,message,button};
    }
    const {panel,message,button}=state.loading;
    panel.hidden=false;
    panel.classList.remove("mv-error");
    message.textContent="Traçando o arquipélago…";
    button.hidden=true;
    stage.classList.add("mv-loading-terrain");
    state.svg.setAttribute("aria-busy","true");
    try {
      const bg=await window.Terreno.gerar(state.jogo);
      if (state.request!==ticket) return;
      const image=new Image();
      image.src=bg.href;
      await image.decode();
      if (state.request!==ticket) return;
      for (const attr of ["x","y","width","height","href"]) state.terrain.setAttribute(attr,bg[attr]);
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      if (state.request!==ticket) return;
      panel.hidden=true;
      requestDetails(state);
      stage.classList.remove("mv-loading-terrain");
      state.svg.setAttribute("aria-busy","false");
    } catch (error) {
      if (state.request!==ticket) return;
      panel.classList.add("mv-error");
      message.textContent=location.protocol==="file:"
        ? "Abra o endereço local da partida para carregar a paisagem."
        : "Não foi possível carregar a paisagem.";
      button.hidden=false;
      state.svg.setAttribute("aria-busy","false");
      console.error("Falha ao compor a paisagem do arquipélago",error);
    }
  }

  function draw(ctx) {
    const svg=ctx.svg, jogo=ctx.jogo;
    if (!svg || !jogo) return;
    const state=states.get(svg)||setup(svg);
    current=state;
    if(state.ctx && (state.ctx.foco!==ctx.foco||state.setores!==jogo.setores)) state.chosenNumber=null;
    state.ctx=ctx; state.jogo=jogo;
    if (state.setores!==jogo.setores) {
      state.setores=jogo.setores;
      const all=Object.values(jogo.vertices);
      state.frame=null;state.boxString="";
      clearTimeout(state.detailTimer);state.detailRequest?.abort();forgetDetail(state);
      state.terrain.removeAttribute("href");
      state.full=bounds(all,40);
      state.home=bounds(all.filter(v=>v.setores.length),55);
      drawGrid(state);
      initialView(state);
      state.terrain.removeAttribute("href");
      loadLandscape(state);
    }
    refresh(state);
  }
  window.MapaVivo={
    draw,
    getCamera() { return camera(current); },
    destacarNumero(n) {
      if(!current) return;
      current.chosenNumber=Number.isInteger(n)&&n>=2&&n<=12?n:null;
      highlightNumbers(current);
    },
    enquadrar(preset) {
      if(!current?.full) return;
      if(preset==="arquipelago") fit(current);
      else if(preset==="territorio") initialView(current);
    },
    irPara(x,y) {
      if(!current?.frame||!Number.isFinite(x)||!Number.isFinite(y)) return;
      view(current,x,y,current.zoom<1.2?territoryZoom(current):current.zoom);
    },
    setInspect(value) {
      inspecting=Boolean(value);
      if(current) refresh(current);
      return inspecting;
    },
  };
})();
