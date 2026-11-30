(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const V = window.Vilas;
  const ids = Object.keys(V.regions);
  const names = {feno:"Campina Dourada",pedra:"Pedreira Alta",ovelha:"Prado das Ovelhas",madeira:"Mata dos Carvalhos",barro:"Margem Vermelha",deserto:"Dunas do Poente",mar:"Enseada de São Telmo"};
  const coords = {feno:[22,46],pedra:[16,25],ovelha:[76,35],madeira:[47,21],barro:[53,74],deserto:[85,13.5],mar:[86,64]};
  // Localização de cada passagem na vista panorâmica, na escala do vale.
  const passages = {
    "feno-pedra":[26,34], "feno-ovelha":[40,42], "feno-madeira":[34,36],
    "barro-feno":[30,63], "deserto-feno":[66,24], "feno-mar":[81,54],
    "ovelha-pedra":[38,34], "madeira-pedra":[31,29], "barro-pedra":[27,65],
    "deserto-pedra":[81,16], "mar-pedra":[90,44], "madeira-ovelha":[69,32],
    "barro-ovelha":[64,55], "deserto-ovelha":[82,22], "mar-ovelha":[87,42],
    "barro-madeira":[55,58], "deserto-madeira":[75,16], "madeira-mar":[76,50],
    "barro-deserto":[67,71], "barro-mar":[70,68], "deserto-mar":[92,17]
  };
  const occupations = {feno:"A guarda do rei tomou os caminhos da colheita. Os carros de feno aguardam a retirada dos cavaleiros.",pedra:"Sob o estandarte real, a patrulha vigia o acesso à pedreira. As carroças de pedra estão paradas.",ovelha:"Os cavaleiros cercam a pastagem. Os pastores mantêm o rebanho longe da passagem ocupada.",madeira:"A guarda controla a trilha dos lenhadores. As toras se acumulam na clareira.",barro:"A tropa fecha a passagem do barreiro. Os oleiros aguardam a liberação da margem.",deserto:"O rei ocupa a rota das dunas. A escolta vigia a passagem das caravanas.",mar:"A cavalaria tomou o cais. O estandarte do rei marca a ocupação da enseada."};
  const pieceNames = {casa:"Casa",cabecote:"Cabeçote",estrada:"Estrada",barco:"Barco"};
  const drawings = {
    selo:'<path d="M12 1.5 21 5v9c0 4-4 7.1-9 9-5-1.9-9-5-9-9V5z"/><path d="M12 5v11m-1-10L6.5 13H11zm2 1 4 6h-4M6.5 15h11l-2.5 3H9z"/>',
    feno:'<path d="M5 21 18 5M10 15c-4 0-5-3-5-6 4 .6 6 2.6 5 6Zm3-4c-3-.7-4-3.6-3.6-7 3.5 1.2 4.6 4 3.6 7Zm3-4c-.3-2.6 1.6-4.4 4-5 .4 2.5-1 4.7-4 5Zm-7 9c2.8 1 6 .1 8-3-3.1-1.1-5.5-.3-8 3Zm4-5c3 1 5.6.2 7.5-3-3.2-.7-5.5.2-7.5 3Z"/>',
    pedra:'<path d="m2 18 4-8 7-4 6 4 3 8-8 2zM6 10l7 4 6-4m-6 4 1 6m-1-6V6"/>',
    ovelha:'<path d="M4 14c-3-3-.7-7 2-7 .5-3 5-4 7-1 3-1 5 1 5 3l3 .5-1 4-3 .5c-1 3-10 4-13 0Zm2 1v4m8-4v4m3-10-1.5 2"/>',
    madeira:'<path d="m9 19 9-10c2.6-3 1-6.5-2-7L5 12m2.5 8 9-2 5-6M5 12c-4-.2-4.6 8 .3 8 5 .2 5.6-8 .1-8Z"/><ellipse cx="5.4" cy="16" rx="1.4" ry="2"/>',
    barro:'<path d="m3 12 8-4 10 4-8 5zM3 12v5l10 4 8-4v-5m-8 5v4M6 9V6l7-3 7 3v5M6 6l7 3 7-3"/>',
    deserto:'<path d="M2 18c4-1 8-11 13-12 0 5 4 10 7 12M6 18c5-2 7-7 9-12m-9 9-2-2-3 3"/>',
    mar:'<path d="M2 8q2.5 3 5 0t5 0 5 0 5 0M2 13q2.5 3 5 0t5 0 5 0 5 0M2 18q2.5 3 5 0t5 0 5 0 5 0"/>',
    next:'<path d="m9 5 7 7-7 7"/>',arrow:'<path d="M3 12h17m-6-6 6 6-6 6"/>',back:'<path d="M20 12H4m6-6-6 6 6 6"/>',close:'<path d="m5 5 14 14M19 5 5 19"/>',
    expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    on:'<path d="M3 9h4l5-5v16l-5-5H3zM16 8c2 2 2 6 0 8m3-11c4 4 4 10 0 14"/>',
    off:'<path d="M3 9h4l5-5v16l-5-5H3zm13 1 5 5m0-5-5 5"/>',
    compass:'<circle cx="12" cy="12" r="9"/><path d="m16.5 6.5-2.7 7.3-6.3 3.7 2.7-7.3zM10.2 10.2l3.6 3.6"/>',
    eye:'<path d="M1.5 12s4-6.5 10.5-6.5S22.5 12 22.5 12s-4 6.5-10.5 6.5S1.5 12 1.5 12Z"/><circle cx="12" cy="12" r="2.6"/>',
    crown:'<path d="m2 7 5 4 5-7 5 7 5-4-3 11H5zM6 21h12"/>',
    hammer:'<path d="m5 21 8-10m0 0 3 2 4-5-4-2-3-3-7 4 4 1z"/>',
  };
  const icon = type => '<svg viewBox="0 0 24 24" aria-hidden="true">'+ (drawings[type]||"") +'</svg>';
  document.querySelectorAll("[data-icon]").forEach(el => el.innerHTML=icon(el.dataset.icon));
  const textNode = (tag, text, cls) => Object.assign(document.createElement(tag), {textContent:text,className:cls||""});
  let state = V.create();
  const saveKey = "vivelas.sao-telmo.v1";
  try {
    const saved = JSON.parse(localStorage.getItem(saveKey));
    if(saved && Number.isInteger(saved.turn) && saved.turn>0 && Object.keys(state.stock).every(k=>Number.isInteger(saved.stock?.[k])&&saved.stock[k]>=0) && Object.keys(state.sites).every(k=>saved.sites?.[k] && [null,"casa","cabecote"].includes(saved.sites[k].building) && [null,"estrada","barco"].includes(saved.sites[k].route)) && (saved.occupied===null||ids.includes(saved.occupied))) state=saved;
  } catch {}
  const save = () => {try {localStorage.setItem(saveKey,JSON.stringify(state));} catch {}};
  let view={kind:"map"}, sound=false, timer, photoToken=0, currentSrc="", sceneRatio=1672/941;
  const panel=$("panel"), viewport=$("viewport"), land=$("land");
  const notify = message => {clearTimeout(timer);$("notice").textContent=message;$("notice").classList.add("visible");timer=setTimeout(()=>$("notice").classList.remove("visible"),4300);};
  const imgPath = id => "assets/"+id+".webp";
  const occupied = id => state.occupied===id;
  const regionImage = id => imgPath(id+(occupied(id)?"-ocupado":""));
  const frontierImage = f => "assets/fronteiras/"+f.id+".webp";
  function builtLandscape(f,site){
    if(!site.building)return null;
    if(f.id==="feno-pedra")return "assets/obras/"+f.id+"-"+site.building+(site.route==="estrada"?"-estrada":"")+".webp";
    if(f.id==="feno-mar"&&site.route==="barco")return "assets/obras/"+f.id+"-"+site.building+"-barco.webp";
    return null;
  }
  const labelRegion = id => V.regions[id].name;
  function makeButton(cls,label,glyph,callback) {
    const b=textNode("button","",cls); if(glyph)b.innerHTML=icon(glyph);b.append(textNode("span",label));b.addEventListener("click",callback);return b;
  }
  function changeView(next){
    if(panel.open) panel.close();
    view=next;
    render();
  }
  const map=()=>changeView({kind:"map"});
  const region=id=>changeView({kind:"region",id});
  const border=(id,other)=>changeView({kind:"border",id,other});
  const currentBorder=()=>V.frontier(view.id,view.other);
  const buttons=$("regions");
  ids.forEach(id=>buttons.append(makeButton("region",labelRegion(id),id,()=>region(id))));
  $("chart").onclick=map;
  $("back").onclick=()=>view.kind==="border"?region(view.id):map();
  $("close").onclick=()=>panel.close();
  panel.addEventListener("click",e=>{if(e.target===panel){const r=panel.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)panel.close();}});
  function dialog(kicker,title,sub){
    $("panel-kicker").textContent=kicker;$("panel-title").textContent=title;$("panel-sub").textContent=sub;$("options").replaceChildren();
    if(!panel.open) panel.showModal();
    panel.scrollTop=0;
  }
  function option(title,sub,source,fn,object,disabled=false){
    const b=makeButton("option","","",fn);b.replaceChildren();const img=document.createElement("img");img.alt="";img.src=source;if(object)img.className="object";
    const info=textNode("span","","text");info.append(textNode("strong",title),textNode("small",sub));
    const arrow=textNode("span","");arrow.innerHTML=icon("next");b.append(img,info,arrow);b.disabled=disabled;$("options").append(b);
  }
  function showMapList(){
    dialog("Vale de São Telmo","Explorar o vale","Escolha o destino da viagem.");
    ids.forEach(id=>option(names[id],labelRegion(id)+(occupied(id)?" · Ocupação real":""),regionImage(id),()=>region(id)));
    if(state.turn>1||state.occupied||Object.values(state.sites).some(site=>site.route||site.building)){
      const reset=makeButton("footaction","Recomeçar a prévia","",()=>{
        dialog("Vale de São Telmo","Recomeçar a prévia?","As construções e o estoque desta prévia serão substituídos por um novo turno inicial.");
        $("options").append(makeButton("action","Recomeçar do turno 1","",()=>{state=V.create();save();map();notify("Uma nova partida começou.");}));
        $("options").append(makeButton("footaction","Manter a partida","",showMapList));
      });
      $("options").append(reset);
    }
  }
  function showFrontiers(){
    const id=view.id;
    dialog(names[id],"Travessias", "Escolha a fronteira onde deseja construir.");
    ids.filter(other=>other!==id).forEach(other=>{
      const f=V.frontier(id,other),site=state.sites[f.id],works=[site.route,site.building].filter(Boolean).map(k=>pieceNames[k]);
      option(f.name,labelRegion(id)+" × "+labelRegion(other)+(works.length?" · "+works.join(" e "):""),frontierImage(f),()=>border(id,other));
    });
  }
  function showBuild(){
    const f=currentBorder();
    dialog(f.name,"Construir na fronteira","A Casa recolhe um recurso de cada terreno produtivo por turno. O Cabeçote recolhe dois.");
    for(const type of ["casa","cabecote","estrada",...(f.coast?["barco"]:[])]){
      const valid=V.canBuild(state,f.a,f.b,type);
      const cost=Object.entries(V.costs[type]).map(([id,n])=>n+" "+labelRegion(id).toLowerCase()).join(" · ");
      option(pieceNames[type],valid.ok?cost:valid.message,imgPath(type),()=>{
        const outcome=V.build(state,f.a,f.b,type);if(outcome.ok){save();panel.close();render();}notify(outcome.message);
      },true,!valid.ok);
    }
  }
  function showWorks(){
    const f=currentBorder(),site=state.sites[f.id];
    dialog(f.name,"Obras da fronteira",f.description);
    const uses={cabecote:"Recolhe até dois recursos de cada terreno produtivo por turno.",estrada:"Leva uma carga local ao estoque por turno.",barco:"Troca mercadorias desta costa por uma carga importada."};
    for(const type of [site.building,site.route].filter(Boolean)){
      const figure=document.createElement("figure");figure.className="inspection";
      const img=document.createElement("img");img.src=imgPath(type);img.alt=pieceNames[type];
      const info=document.createElement("figcaption");info.append(textNode("strong",pieceNames[type]),textNode("small",uses[type]));
      figure.append(img,info);$("options").append(figure);
    }
  }
  function showShipment(){
    const f=currentBorder(),site=state.sites[f.id],sea=site.route==="barco";
    const local=[f.a,f.b].filter(k=>V.regions[k].production);
    const trade=sea&&local.length?"Entregue 2 de "+labelRegion(local[0]).toLowerCase()+" em troca de 1 unidade da carga escolhida.":"Escolha um recurso local para levar da construção ao estoque.";
    dialog(f.name,sea?"Negociar no cais":"Transportar carga",trade+" Cada rota faz uma remessa por turno.");
    const choices=sea?Object.keys(state.stock).filter(k=>k!==local[0]):local;
    if(!local.length){$("panel-sub").textContent="Esta fronteira não produz mercadorias para embarque.";return;}
    choices.forEach(k=>{
      const check=V.canShip(state,f.a,f.b,k);
      option(labelRegion(k),check.ok?"+1 no estoque":check.message,imgPath(k),()=>{
        const outcome=V.ship(state,f.a,f.b,k);if(outcome.ok){save();panel.close();render();}notify(outcome.message);
      },false,!check.ok);
    });
  }
  function action(title,glyph,fn,secondary=false,disabled=false){
    const b=makeButton("action"+(secondary?" secondary":""),title,glyph,fn);b.disabled=disabled;$("actions").append(b);
  }
  function alignCamera(reset=false){
    window.CameraVale.layout(land,viewport,sceneRatio,reset);
  }
  window.addEventListener("resize",()=>alignCamera(false));
  function showPhoto(src,alt){
    $("plate").alt=alt;
    if(src===currentSrc)return;
    currentSrc=src;const token=++photoToken;const img=new Image();
    img.onload=()=>{
      if(token!==photoToken)return;
      const plate=$("plate");
      const animate=()=>{if(token===photoToken)window.Paisagem?.update(plate,view.kind==="map"?"mapa":view.kind==="border"?"fronteira":view.id,occupied(view.id));};
      plate.onload=animate;plate.src=src;
      if(!matchMedia("(prefers-reduced-motion: reduce)").matches)land.animate([{opacity:.76},{opacity:1}],{duration:350,easing:"ease-out"});
      sceneRatio=img.naturalWidth/img.naturalHeight;alignCamera(true);
    };
    img.onerror=()=>{if(token===photoToken)notify("A imagem deste local não pôde ser carregada.");};
    img.src=src;
  }
  function sprite(type,point,width,angle=0){
    const img=document.createElement("img");img.src=imgPath(type);img.alt=pieceNames[type]||"Cavalaria do rei";img.className="piece piece-"+type;
    if(angle)img.style.transform="translate(-50%,-92%) rotate("+angle+"deg)";
    img.style.left=point[0]+"%";img.style.top=point[1]+"%";img.style.width=width+"%";$("pieces").append(img);
  }
  function render(){
    const isMap=view.kind==="map",isRegion=view.kind==="region",id=view.id;
    $("turn").textContent=String(state.turn).padStart(2,"0");
    $("supplies").replaceChildren(...Object.entries(state.stock).map(([k,n])=>{
      const el=textNode("span","","supply");el.title=labelRegion(k)+" em estoque";el.setAttribute("aria-label",n+" de "+labelRegion(k));el.innerHTML=icon(k);el.append(textNode("span",String(n)));return el;
    }));
    $("chart").classList.toggle("active",isMap);
    [...buttons.children].forEach((b,i)=>{b.classList.toggle("active",ids[i]===id);b.setAttribute("aria-pressed",String(ids[i]===id));});
    $("markers").replaceChildren();$("pieces").replaceChildren();$("actions").replaceChildren();$("back").hidden=isMap;
    let audioId=id,underSiege=occupied(id);
    let title,kicker,description;
    if(isMap){
      title="Vale de São Telmo";kicker="Costa ocidental";description="Da pedreira ao cais, escolha um território para explorar.";
      showPhoto("assets/vale.jpg","O vale inteiro visto do alto, com pedreira, lavouras, floresta e mar.");
      ids.forEach(k=>{
        const pin=makeButton("pin"+(occupied(k)?" taken":""),labelRegion(k),occupied(k)?"crown":k,()=>region(k));
        pin.setAttribute("aria-label","Explorar "+names[k]);pin.style.left=coords[k][0]+"%";pin.style.top=coords[k][1]+"%";$("markers").append(pin);
      });
      for(const [key,site] of Object.entries(state.sites)){
        const at=passages[key];if(!at)continue;
        if(site.building)sprite(site.building,at,site.building==="casa"?2.4:3.5);
        if(site.route==="estrada")sprite("estrada",[at[0]+1.3,at[1]+.4],2.6,-9);
        if(site.route==="barco"){
          const seaBerths={"feno-mar":[86,56],"mar-pedra":[97,50],"mar-ovelha":[95,54],"madeira-mar":[90,58],"barro-mar":[85,72],"deserto-mar":[97,15]};
          sprite("barco",seaBerths[key],2.5);
        }
      }
      if(state.occupied){const [x,y]=coords[state.occupied];const at=state.occupied==="mar"?[79.2,56]:[x-1.2,y+5];sprite("exercito",at,3.1);}
      action("Explorar o vale","compass",showMapList);audioId="mapa";underSiege=false;
    }else if(isRegion){
      title=names[id];kicker=(underSiege?"Ocupação real":"Território")+"  /  "+labelRegion(id);
      description=underSiege?occupations[id]:V.regions[id].description;
      showPhoto(regionImage(id),title+(underSiege?" sob ocupação da cavalaria real":""));
      $("back").lastElementChild.textContent="Voltar ao vale";
      action("Explorar fronteiras","compass",showFrontiers);
      action(underSiege?"Retirar a cavalaria":"Mover a cavalaria","crown",()=>{
        if(occupied(id)){
          state.occupied=null;save();render();notify("A cavalaria deixou a região.");return;
        }
        const outcome=V.occupy(state,id);if(outcome.ok){save();render();}notify(outcome.message);
      },true);
    }else{
      const f=currentBorder(),site=state.sites[f.id],p=window.PontosFronteira?.[f.id]||{building:[55,67],route:[67,70]};
      title=f.name;kicker="Fronteira  /  "+labelRegion(f.a)+" × "+labelRegion(f.b);description=f.description;
      $("back").lastElementChild.textContent=names[id];
      const built=builtLandscape(f,site);
      showPhoto(built||frontierImage(f),f.name+", encontro de "+labelRegion(f.a)+" e "+labelRegion(f.b)+(site.building?" com "+pieceNames[site.building]:""));
      if(site.route==="estrada"&&!built)sprite("estrada",p.route,20,p.angle||0);
      if(site.route==="barco"&&!built)sprite("barco",p.boat,p.boat[1]<51?9:13.5);
      if(site.building&&!built)sprite(site.building,p.building,site.building==="cabecote"?17:12);
      underSiege=occupied(f.a)||occupied(f.b);
      if(underSiege){sprite("exercito",p.army||[42,74],14);description+=" A guarda ocupa "+labelRegion(state.occupied).toLowerCase()+".";}
      if(!site.building){
        const pin=makeButton("pin worksite","Fundar casa","hammer",showBuild);
        pin.style.left=p.building[0]+"%";pin.style.top=p.building[1]+"%";
        $("markers").append(pin);
      }
      const complete=site.route&&site.building==="cabecote";
      action(complete?"Ver construções":"Construir","hammer",complete?showWorks:showBuild);
      if(site.route)action(site.route==="barco"?"Negociar no cais":"Transportar carga",site.route==="barco"?"mar":"arrow",showShipment,true);
      else action("Outras travessias","compass",showFrontiers,true);
    }
    $("title").textContent=title;$("kicker").textContent=kicker;$("description").textContent=description;
    window.Ambiente?.setScene(audioId,underSiege);
  }
  $("end").onclick=()=>{const outcome=V.nextTurn(state);save();render();notify("Turno "+state.turn+" · "+outcome.message);};
  function soundButton(){const b=$("sound");b.innerHTML=icon(sound?"on":"off");b.title=b.ariaLabel=sound?"Desligar som ambiente":"Ligar som ambiente";b.setAttribute("aria-pressed",String(sound));}
  $("sound").onclick=()=>{sound=!sound;window.Ambiente?.setEnabled(sound);soundButton();};
  $("full").onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await $("game").requestFullscreen();}catch{notify("Tela cheia indisponível neste navegador.");}};
  function toggleHUD(){const now=$("game").classList.toggle("quiet");$(now?"restore":"hide").focus();}
  $("restore").onclick=$("hide").onclick=toggleHUD;
  document.addEventListener("keydown",e=>{
    if(panel.open||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key.toLowerCase()==="h") toggleHUD();
    if(e.key==="Escape"){if($("game").classList.contains("quiet"))toggleHUD();else if(view.kind==="region")map();else if(view.kind==="border")region(view.id);}
  });
  soundButton();render();
})();
