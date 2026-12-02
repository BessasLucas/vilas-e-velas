/* Um lugar visitado sempre aponta para o setor, a passagem ou a povoação da partida em curso. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const data = {
    cereal: ['feno','Feno','Campina'], concreto: ['pedra','Pedra','Pedreira'], comida: ['ovelha','Ovelha','Pastagem'],
    flora: ['madeira','Madeira','Mata'], minerio: ['barro','Barro','Olaria'], vazio: ['deserto','Deserto','Dunas'],
    ouro: ['ouro','Ouro','Lavras'], mar: ['mar','Mar','Enseada']
  };
  const names = ['do Farol','dos Corvos','de São Telmo','das Brumas','da Vigia','do Salgueiro','do Poente','das Garças','da Coroa','das Marés','do Vento','da Atalaia','do Estreito'];
  const islands = ['Vigia','Santa Clara','Farol','Corvo','Penedo','Andorinha','São Telmo','Boa Esperança','Candeia','Alvorada','Ponta Alta'];
  const frontierNames = {'barro-deserto':'Planície das gretas','barro-feno':'Vala do moinho','barro-madeira':'Ponte dos carvoeiros','barro-mar':'Foz da argila','barro-ovelha':'Vau do rebanho','barro-pedra':'Ravina da olaria','deserto-feno':'Último rego','deserto-madeira':'Leito dos tamarindos','deserto-mar':'Porto das dunas','deserto-ovelha':'Vereda do poço','deserto-pedra':'Garganta de pedra','feno-madeira':'Orla dos ceifeiros','feno-mar':'Cais dos celeiros','feno-ovelha':'Porteira da campina','feno-pedra':'Escada dos canteiros','madeira-mar':'Estaleiro da enseada','madeira-ovelha':'Clareira do aprisco','madeira-pedra':'Passagem das escoras','mar-ovelha':'Prado das marés','mar-pedra':'Ancoradouro da falésia','ovelha-pedra':'Passo dos pastores'};
  const directions = ['Leste','Sudeste','Sudoeste','Oeste','Noroeste','Nordeste'];
  const button = (name,handler,cls='') => {
    const b=document.createElement('button');b.type='button';b.textContent=name;b.className=cls;b.addEventListener('click',handler);return b;
  };
  const el = (tag,text) => Object.assign(document.createElement(tag),{textContent:text});
  const api=()=>window.VilasEVelas;
  const world=()=>api()?.jogo;
  const info=t=>data[t]||data.mar;
  const pic=t=>'assets/'+info(t)[0]+'.webp';
  const district=(g,s)=>info(s.tipo)[2]+' '+names[(g.semente%names.length+s.id)%names.length];
  const isle=(g,s)=>(s.ilhota?'Ilhota':'Ilha')+' '+islands[(g.semente%islands.length+s.ilha)%islands.length];
  const seaName=(g,m)=>'Canal '+names[(g.semente%names.length+(m?.id||0))%names.length];
  const key=(a,b)=>[a,b].sort().join('|');
  const both=(g,a)=>g.vertices[a.a].setores.filter(id=>g.vertices[a.b].setores.includes(id)).map(id=>g.setores[id]);
  const side=(g,a)=>{const sides=both(g,a);return [sides[0]?.tipo||'mar',sides[1]?.tipo||'mar'];};
  const pair=(g,a)=>side(g,a).map(t=>info(t)[0]).sort().join('-');
  const place=(g,a)=>frontierNames[pair(g,a)] || (side(g,a).includes('ouro')?'Passagem dos garimpeiros':side(g,a)[0]==='mar'?'Rota de cabotagem':'Caminho '+names[(g.semente%names.length+Math.abs(g.vertices[a.a].x|0))%names.length]);
  const frontierPhoto=(g,a)=>frontierNames[pair(g,a)]?'assets/fronteiras/'+pair(g,a)+'.webp':pic(side(g,a).includes('ouro')?'ouro':side(g,a)[0]);
  const manual=[
    ['Funde a primeira vila','Escolha um ponto de terra e ligue a Casa a uma estrada ou a um barco na costa. Cada jogador funda duas Casas. Na segunda volta, a ordem se inverte.'],
    ['Leia o terreno','Cada hexágono de terra tem um recurso ou deserto. Você constrói casas nos vértices e liga seus lados com estradas ou barcos. Uma Casa recebe 1 recurso e um Cabeçote recebe 2 quando a soma do terreno sai nos dados.'],
    ['Chances nos dados','Cada ponto embaixo do número vale uma das 36 combinações dos dois dados. O 2 e o 12 têm um ponto cada. O 6 e o 8 têm cinco e são as somas de produção mais prováveis. O 7 tem seis combinações e move o ladrão. Em Meus números, toque numa soma para localizar seus terrenos.'],
    ['Jogue sua rodada','Role os dados, faça suas construções e trocas e encerre o turno. Os recursos produzidos vão para todos os donos de construções vizinhas ao terreno sorteado.'],
    ['Controle as passagens','Estradas precisam de terra e barcos precisam de água. Na costa, escolha uma das duas ligações. Para passar de uma rota terrestre para uma marítima, construa uma Casa na junção.'],
    ['O ladrão','Quando os dados somam 7, quem tem mais de sete recursos descarta metade. Quem rolou escolhe outro terreno para o ladrão e pode roubar um recurso de um rival presente. O peão marca o terreno bloqueado até o ladrão mudar de lugar. Só quem tem Abrigos recebe produção desse terreno.'],
    ['Vença a disputa','O primeiro a chegar a 12 pontos na sua vez vence. Casas, Cabeçotes, novas ilhas, a maior rede e cartas de Relíquia contribuem para a vitória. Os módulos Bando e Contratos adicionam outras disputas.']
  ];
  for(const [title,body] of manual)$('regras-texto').append(el('h3',title),el('p',body));
  const visita=$('visita');
  const quadro=visita.querySelector('.quadro');
  function framePhoto(){
    const img=$('vista-foto'),plane=$('vista-plano');
    if(!img.naturalWidth||!quadro.clientWidth)return;
    const scale=Math.max(quadro.clientWidth/img.naturalWidth,quadro.clientHeight/img.naturalHeight);
    plane.style.width=img.naturalWidth*scale+'px';plane.style.height=img.naturalHeight*scale+'px';
  }
  $('vista-foto').addEventListener('load',framePhoto);
  new ResizeObserver(framePhoto).observe(quadro);
  let selection=null, focusPlace=null, previousGame=null, visiting=false, sound=false;
  function visitMode(value){
    visiting=value;window.MapaVivo?.setInspect(value);
  }
  $('ajustes').onclick=()=>$('preparar').showModal();
  $('pronto-config').onclick=()=>$('preparar').close();
  $('guia').onclick=()=>$('manual').showModal();
  // Number shortcuts now live in the guide. Let numeros.js select the terrain
  // first, then return to the map without changing its camera or page scroll.
  document.addEventListener('click',e=>{
    const numero=e.target.closest('#numeros-opcoes button');
    if(!numero||numero.disabled||!$('manual').open)return;
    $('manual').close();$('tabuleiro').focus({preventScroll:true});
  });
  document.querySelectorAll('[data-fechar]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
  for(const sheet of [$('preparar'),$('manual'),visita])sheet.addEventListener('click',e=>{
    if(e.target!==sheet)return;
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)sheet.close();
  });
  function confSummary(){
    const controls=[...document.querySelectorAll('.linha-config:not(.linha-mapa) select')];
    if(!controls.length)return;
    const humans=controls.filter(c=>c.value==='humano').length,bots=controls.filter(c=>c.value==='bot').length;
    const size={pequeno:'pequeno',medio:'médio',grande:'grande'}[$('config-mapa')?.value]||'médio';
    $('resumo-config').textContent=[humans+' '+(humans===1?'jogador':'jogadores'),bots+' '+(bots===1?'rival automático':'rivais automáticos'),'Mapa '+size].join('   ·   ');
  }
  document.addEventListener('DOMContentLoaded',confSummary);
  $('config-jogadores').addEventListener('change',confSummary);
  function scoreboard(open){$('placar').hidden=!open;$('ver-placar').setAttribute('aria-expanded',String(open));}
  $('ver-placar').onclick=()=>scoreboard($('placar').hidden);
  document.addEventListener('click',e=>{if(!e.target.closest('#placar,#ver-placar'))scoreboard(false);});
  // Local settings and online departure are separate choices. Keep both dialogs
  // outside the game render tree so polling never replaces a focused control.
  const configuracoes=document.createElement('dialog');
  configuracoes.id='mesa-configuracoes';configuracoes.className='mesa-configuracoes';
  configuracoes.setAttribute('aria-labelledby','mesa-configuracoes-titulo');
  configuracoes.innerHTML='<h2 id="mesa-configuracoes-titulo">Configurações</h2><p>Gerencie a partida neste aparelho.</p><div id="mesa-ritmo"></div><div class="mesa-opcoes"><button type="button" id="mesa-sair">Sair</button><button type="button" id="mesa-reiniciar" class="mesa-perigo">Reiniciar partida</button></div><div class="mesa-dialogo-acoes"><button type="button" id="mesa-configuracoes-voltar">Voltar ao jogo</button></div>';
  const confirmacao=document.createElement('dialog');
  confirmacao.id='mesa-confirmacao';confirmacao.className='mesa-confirmacao';
  confirmacao.setAttribute('aria-labelledby','mesa-confirmacao-titulo');
  confirmacao.setAttribute('aria-describedby','mesa-confirmacao-texto');
  confirmacao.innerHTML='<h2 id="mesa-confirmacao-titulo"></h2><p id="mesa-confirmacao-texto"></p><div class="mesa-dialogo-acoes"><button type="button" id="mesa-confirmacao-cancelar">Cancelar</button><button type="button" id="mesa-confirmacao-confirmar" class="primario"></button></div>';
  document.body.append(configuracoes,confirmacao);
  let menuSessao=null,confirmacaoPendente=null,origemConfirmacao=null;
  const sessaoDoMenuValida=()=>menuSessao&&world()===menuSessao.jogo&&!!api()?.online===menuSessao.online;
  function atualizarMenu(){
    const online=!!api()?.online,menu=$('mesa-menu');
    const nome=online?'Sair':'Configurações';
    let texto=menu.querySelector('.mesa-menu-text');
    if(!texto){texto=el('span','');texto.className='mesa-menu-text';menu.replaceChildren(texto);}
    texto.textContent=nome;menu.setAttribute('aria-label',nome);menu.title=nome;
    menu.dataset.online=String(online);menu.setAttribute('aria-haspopup','dialog');
    menu.setAttribute('aria-controls',online?'mesa-confirmacao':'mesa-configuracoes');
    menu.setAttribute('aria-expanded',String(online?confirmacao.open:configuracoes.open));
    if(menuSessao&&!sessaoDoMenuValida())fecharMenu(false);
  }
  function fecharMenu(devolverFoco=true){
    confirmacaoPendente=null;origemConfirmacao=null;menuSessao=null;
    if(confirmacao.open)confirmacao.close();
    if(configuracoes.open)configuracoes.close();
    $('mesa-menu').setAttribute('aria-expanded','false');
    if(devolverFoco&&world())$('mesa-menu').focus({preventScroll:true});
  }
  function cancelarConfirmacao(){
    const origem=origemConfirmacao;
    confirmacaoPendente=null;origemConfirmacao=null;
    if(confirmacao.open)confirmacao.close();
    if(!sessaoDoMenuValida())return fecharMenu(false);
    if(!configuracoes.open)menuSessao=null;
    $('mesa-menu').setAttribute('aria-expanded',String(configuracoes.open));
    (origem?.isConnected&&!origem.disabled?origem:$('mesa-menu')).focus({preventScroll:true});
  }
  function pedirConfirmacao(acao){
    if(!sessaoDoMenuValida())return fecharMenu(false);
    confirmacaoPendente=acao;origemConfirmacao=document.activeElement;
    const sair=acao==='sair';
    $('mesa-confirmacao-titulo').textContent=sair?'Sair da partida?':'Reiniciar partida?';
    $('mesa-confirmacao-texto').textContent=sair
      ?'Você voltará ao menu. A sala continuará em andamento.'
      :'A partida atual será substituída por uma nova com os mesmos jogadores e configurações. Este progresso será perdido.';
    $('mesa-confirmacao-confirmar').textContent=sair?'Sair':'Reiniciar';
    confirmacao.showModal();
    $('mesa-menu').setAttribute('aria-expanded','true');
    $('mesa-confirmacao-cancelar').focus({preventScroll:true});
  }
  function sairDaPartida(){
    if(!sessaoDoMenuValida())return fecharMenu(false);
    fecharMenu(false);api().voltarAoInicio();
  }
  $('mesa-menu').onclick=()=>{
    if(!world())return;
    menuSessao={jogo:world(),online:!!api()?.online};
    if(menuSessao.online)return pedirConfirmacao('sair');
    configuracoes.showModal();$('mesa-menu').setAttribute('aria-expanded','true');
    $('mesa-configuracoes-voltar').focus({preventScroll:true});
  };
  $('mesa-sair').onclick=sairDaPartida;
  $('mesa-reiniciar').onclick=()=>pedirConfirmacao('reiniciar');
  $('mesa-configuracoes-voltar').onclick=()=>fecharMenu();
  $('mesa-confirmacao-cancelar').onclick=cancelarConfirmacao;
  $('mesa-confirmacao-confirmar').onclick=()=>{
    if(!sessaoDoMenuValida())return fecharMenu(false);
    if(confirmacaoPendente==='sair')return sairDaPartida();
    if(confirmacaoPendente==='reiniciar'&&!menuSessao.online&&typeof api().reiniciarPartida==='function'){
      fecharMenu(false);api().reiniciarPartida();
    }
  };
  configuracoes.addEventListener('cancel',e=>{e.preventDefault();fecharMenu();});
  confirmacao.addEventListener('cancel',e=>{e.preventDefault();cancelarConfirmacao();});
  document.addEventListener('partida:atualizada',atualizarMenu);
  document.addEventListener('partida:inicio',()=>{fecharMenu(false);atualizarMenu();});
  atualizarMenu();
  $('audio').onclick=()=>{sound=window.Ambiente?.setEnabled(!sound)||false;$('audio').setAttribute('aria-pressed',String(sound));$('audio').title=sound?'Desligar som ambiente':'Ligar som ambiente';};
  document.addEventListener('partida:inicio',()=>{if(visita.open)visita.close();scoreboard(false);visitMode(false);previousGame=null;window.Ambiente?.setEnabled(false);$('audio').setAttribute('aria-pressed','false');sound=false;});
  function postcard(g,s,tipo='setor'){
    if(!s)return;
    const mar=tipo==='mar';
    focusPlace={tipo,id:s.id};
    $('postal-nome').textContent=mar?seaName(g,s):district(g,s);
    $('postal-ilha').textContent=mar?'Mar aberto':isle(g,s)+' · '+info(s.tipo)[1]+(s.numero?' '+s.numero:'')+(g.anomalia===s.id?' · Ocupado':'');
    const src=pic(mar?'mar':s.tipo,!mar&&g.anomalia===s.id);
    if($('postal-foto').getAttribute('src')!==src)$('postal-foto').src=src;
  }
  $('postal').onclick=()=>{if(world()&&focusPlace)show(focusPlace);};
  function acompanharTerritorio(g,camera){
    if(!g||!camera?.view||visita.open)return;
    if(camera.nivel==='arquipelago'&&focusPlace)return;
    const v=camera.view, centerX=v.x+v.width/2,centerY=(v.y+v.height/2)/.72;
    let distance=Infinity,nearest,tipo;
    for(const [kind,cells] of [['setor',g.setores],['mar',g.mares]]){
      for(const cell of cells){
        const d=(cell.x-centerX)**2+(cell.y-centerY)**2;
        if(d<distance){distance=d;nearest=cell;tipo=kind;}
      }
    }
    postcard(g,nearest,tipo);
  }
  let cameraTimer;
  document.addEventListener('vivelas:camera',event=>{
    clearTimeout(cameraTimer);
    const camera=event.detail;
    cameraTimer=setTimeout(()=>acompanharTerritorio(world(),camera),140);
  });
  function makeDest(title,detail,photo,fn){
    const b=button('',fn,'destino'),img=new Image();img.src=photo;img.alt='';
    const label=el('span','');label.append(el('b',title),el('small',detail));b.append(img,label);$('travessia-opcoes').append(b);
  }
  function makeAction(label,fn){$('vista-botoes').append(button(label,fn,'principal'));}
  function perform(tipo,id){
    if(!world())return;
    const ok=api().executarAlvo(tipo,id);
    if(ok!==false){visita.close();visitMode(false);}else renderVisit();
  }
  const art=(type,owner)=>owner?window.Heraldica.peca(type,owner.cor):'assets/'+type+'.webp';
  function sprite(type,point,width,owner=null,angle=0){
    const img=new Image();img.src=art(type,owner);img.alt='';img.className='vista-obj';
    img.style.left=point[0]+'%';img.style.top=point[1]+'%';img.style.width=width+'%';
    if(angle)img.style.transform='translate(-50%,-92%) rotate('+angle+'deg)';
    $('vista-pecas').append(img);
  }

  // The six precomposed scenes share roof and sail positions in pairs.
  // Coordinates follow the original photo, including when the view crops its edges.
  const photoMaterials={
    'feno-pedra':{
      brasoes:{casa:[[134,86],[326,106],[385,136],[178,123]],cabecote:[[296,91],[318,84],[321,102],[263,111]]},
      casa:'M84 132 L128 83 330 105 391 138 380 141 172 124 132 92Z',
      cabecote:'M220 114 L316 83 322 98 434 118 431 121 324 105 222 119Z M325 84 L429 109 435 117 325 99Z M174 13 Q197 24 213 20 L203 29 213 35 175 33Z',
      ruaCasa:'M552 375 C486 350 384 330 300 308 S284 279 394 267 C483 257 550 241 548 218 Q545 200 518 185 Q554 200 553 218 C557 248 480 262 397 274 S260 291 307 302 C397 325 505 343 573 375Z',
      ruaCabecote:'M408 375 Q367 342 265 305 C195 284 187 271 238 262 L267 256 C204 274 215 283 271 298 Q383 335 430 375Z M513 375 Q486 350 448 319 C417 292 453 280 509 258 S574 218 522 189 C582 218 565 245 514 265 S433 293 458 315 Q508 351 533 375Z'
    },
    'feno-mar':{
      brasoes:{casa:[[180,103],[306,115],[365,145],[190,138]],cabecote:[[266,102],[303,91],[309,109],[228,123]],nave:[[562,80],[612,72],[597,98],[562,102]]},
      casa:'M115 153 L149 111 151 116 120 154Z M162 112 L166 99 177 102 177 110 182 103 306 113 373 145 367 152 186 138Z',
      cabecote:'M186 129 L303 89 313 109 397 122 395 128 313 116 188 134Z M319 92 L397 119 395 123 315 108Z M106 65 L146 49 166 61 162 65 145 56Z M172 38 Q186 40 205 47 L194 50 203 56 172 51Z',
      nave:'M558 78 Q586 77 618 69 Q609 86 601 100 Q594 111 584 99 Q576 94 571 97 Q563 111 558 102 Q556 94 558 78Z M559 141 Q596 143 624 123 L621 132 Q591 148 559 146Z'
    }
  };
  function paintPhoto(pkey,house,owner,route,routeOwner){
    const material=photoMaterials[pkey];
    const ns='http://www.w3.org/2000/svg';
    function layer(){
      const svg=document.createElementNS(ns,'svg');
      svg.setAttribute('class','vista-tinta');
      svg.setAttribute('viewBox','0 0 640 375');
      svg.setAttribute('preserveAspectRatio','none');
      svg.setAttribute('aria-hidden','true');
      $('vista-plano').insertBefore(svg,$('vista-pecas'));
      return svg;
    }
    const paths=[[material[house],owner.cor]];
    if(route&&routeOwner){
      const path=route==='nave'?material.nave:material[house==='casa'?'ruaCasa':'ruaCabecote'];
      if(path)paths.push([path,routeOwner.cor]);
    }
    for(const blend of ['color','hard-light']){
      const overlay=layer();
      overlay.style.mixBlendMode=blend;
      overlay.style.opacity=blend==='color'?'.76':'.40';
      for(const [d,cor] of paths){
        const part=document.createElementNS(ns,'path');
        part.setAttribute('d',d);part.setAttribute('fill',cor);overlay.append(part);
      }
    }
    const ink=layer();
    ink.style.opacity='.69';
    const owners=[[owner,material.brasoes[house]]];
    if(route==='nave'&&routeOwner)owners.push([routeOwner,material.brasoes.nave]);
    for(const [player,surface] of owners){
      const mark=window.Heraldica.marca(player.cor,surface);
      if(!mark)continue;
      const path=document.createElementNS(ns,'path');
      path.setAttribute('d',mark);
      path.setAttribute('fill',window.Heraldica.tintaMarca(player.cor));
      ink.append(path);
    }
  }
  function nearbyEdges(g,c){
    return c.vertices.map((v,i)=>g.arestas[key(v,c.vertices[(i+1)%6])]);
  }
  function openSector(s){show({tipo:'setor',id:s.id});}
  function openEdge(a){show({tipo:'aresta',id:a.id});}
  function openVertex(v){show({tipo:'vertice',id:v.id});}
  function closeScene(){if(visita.open)visita.close();}
  $('fechar-vista').onclick=closeScene;
  visita.addEventListener('close',()=>{selection=null;window.Ambiente?.setScene('mapa',false);});
  function show(next){
    if(!world()||!$('passar').classList.contains('oculto')||!$('fim').classList.contains('oculto'))return;
    selection=next;renderVisit();if(!visita.open)visita.showModal();
  }
  function renderVisit(){
    const g=world();if(!g||!selection)return;
    const alvos=api().alvos();const {tipo,id}=selection;
    let title='',over='',caption='',photo='',terrain='mar',occupation=false;
    $('vista-botoes').replaceChildren();$('travessia-opcoes').replaceChildren();$('vista-pecas').replaceChildren();
    $('vista-plano').querySelectorAll('.vista-tinta').forEach(layer=>layer.remove());
    if(tipo==='setor'||tipo==='mar'){
      const s=(tipo==='setor'?g.setores:g.mares)[id];if(!s){closeScene();return;}
      const land=tipo==='setor';terrain=land?s.tipo:'mar';occupation=land&&g.anomalia===s.id;
      title=land?district(g,s):seaName(g,s);over=land?isle(g,s)+' · '+info(terrain)[1]+(s.numero?' · Dado '+s.numero:''):'Mar aberto';photo=pic(terrain,occupation);
      postcard(g,s,tipo);
      const buildings=s.vertices.map(v=>g.vertices[v]).filter(v=>v.dono!=null);
      caption=!land?'As ligações marítimas passam entre os ancoradouros deste trecho da costa.':occupation?(s.numero?'O ladrão ocupa este terreno. Quando sai '+s.numero+', só as construções com Abrigos recebem a produção.':'O ladrão está nas dunas. O deserto não produz recursos.') : s.numero?'Produz '+info(terrain)[1].toLowerCase()+' quando os dados somam '+s.numero+'.':'As dunas não produzem recursos.';
      if(land&&s.numero)caption+=' O '+s.numero+' tem '+ProbabilidadeDados.descricao(s.numero)+'.';
      if(buildings.length){const owners=[...new Set(buildings.map(v=>g.jogadores[v.dono].nome))];caption+=' Construções de '+owners.join(' e ')+'.';}
      $('travessia-titulo').textContent='Passagens ao redor';
      nearbyEdges(g,s).forEach((a,i)=>{
        const other=both(g,a).find(o=>!land||o.id!==s.id);
        const next=other?.tipo||'mar';
        makeDest(info(next)[1],directions[i],frontierPhoto(g,a),()=>openEdge(a));
      });
      if(land&&alvos.setores.has(s.id))makeAction(g.fase==='anomalia'?'Ocupar este terreno':'Ativar esta safra',()=>perform('setor',s.id));
    }else if(tipo==='aresta'){
      const a=g.arestas[id];if(!a){closeScene();return;}
      const sides=both(g,a),[left,right]=side(g,a),pkey=pair(g,a);
      title=place(g,a);over=info(left)[1]+' × '+info(right)[1];terrain=left;
      photo=frontierPhoto(g,a);occupation=sides.some(s=>s.id===g.anomalia);
      const points=[g.vertices[a.a],g.vertices[a.b]],works=points.filter(v=>v.dono!=null);
      const main=works[0],house=main&&(main.nivel>1?'cabecote':'casa');
      const pos=window.PontosFronteira?.[pkey]||{building:[48,68],route:[74,77],boat:[70,58],army:[32,72]};
      const integrated=house&&(pkey==='feno-pedra'||(pkey==='feno-mar'&&a.peca==='nave'));
      if(integrated){
        photo='assets/obras/'+pkey+'-'+house+(a.peca==='nave'?'-barco':a.peca==='rota'?'-estrada':'')+'.webp';
        paintPhoto(pkey,house,g.jogadores[main.dono],a.peca,g.jogadores[a.dono]);
      }else if(main)sprite(house,pos.building,house==='casa'?14:19,g.jogadores[main.dono]);
      if(works[1])sprite(works[1].nivel>1?'cabecote':'casa',[pos.building[0]+20,pos.building[1]-9],11,g.jogadores[works[1].dono]);
      if(!integrated&&a.peca==='rota')sprite('estrada',pos.route,22,g.jogadores[a.dono],pos.angle||0);
      if(!integrated&&a.peca==='nave')sprite('barco',pos.boat||[64,64],14,g.jogadores[a.dono]);
      caption=a.dono==null?(a.terra&&a.agua?'Na costa cabe uma estrada ou um barco.':a.terra?'Esta passagem terrestre pode receber uma estrada.':'Esta passagem marítima pode receber um barco.'):(a.peca==='nave'?'Barco':'Estrada')+' de '+g.jogadores[a.dono].nome+'.';
      if(main)caption+=' '+(main.nivel>1?'Cabeçote':'Casa')+' de '+g.jogadores[main.dono].nome+' junto à passagem.';
      $('travessia-titulo').textContent='Terrenos e locais de fundação';
      if(occupation)caption+=' O ladrão ocupa '+district(g,g.setores[g.anomalia])+'.';
      for(const s of sides)makeDest(district(g,s),info(s.tipo)[1],pic(s.tipo,s.id===g.anomalia),()=>openSector(s));
      if(a.mar!==null&&g.mares[a.mar])makeDest('Enseada','Mar',pic('mar'),()=>show({tipo:'mar',id:a.mar}));
      for(const [i,v] of points.entries())makeDest(v.dono!=null?(v.nivel>1?'Cabeçote':'Casa'):'Entroncamento',v.dono!=null?g.jogadores[v.dono].nome:(i===0?'Primeira':'Segunda')+' ponta',v.dono!=null?art(v.nivel>1?'cabecote':'casa',g.jogadores[v.dono]):photo,()=>openVertex(v));
      if(alvos.arestas.has(id))makeAction(alvos.plano?'Marcar plano aqui':g.fase==='preparacao'?(api().pecaInicial==='nave'?'Lançar barco aqui':'Abrir estrada aqui'):'Aplicar ação nesta passagem',()=>perform('aresta',id));
    }else if(tipo==='vertice'){
      const v=g.vertices[id];if(!v){closeScene();return;}
      const sides=v.setores.map(s=>g.setores[s]),edges=v.arestas.map(e=>g.arestas[e]);
      const representative=edges.find(a=>frontierNames[pair(g,a)]&&a.terra)||edges[0];
      title=v.dono!=null?(v.nivel>1?'Cabeçote':'Casa')+' de '+g.jogadores[v.dono].nome:'Entroncamento';
      over=sides.length?isle(g,sides[0]):'Mar aberto';terrain=sides[0]?.tipo||'mar';photo=frontierPhoto(g,representative);
      occupation=sides.some(s=>s.id===g.anomalia);
      if(v.dono!=null)sprite(v.nivel>1?'cabecote':'casa',[50,67],v.nivel>1?21:16,g.jogadores[v.dono]);
      caption=sides.length?'Terrenos vizinhos: '+sides.map(s=>info(s.tipo)[1]+(s.numero?' ('+s.numero+')':'')).join(', ')+'.':'Junção de rotas entre águas abertas.';
      if(v.entreposto)caption+=' Entreposto de '+info(v.entreposto)[1]+' com troca 2 por 1.';
      if(occupation)caption+=' O ladrão ocupa '+district(g,g.setores[g.anomalia])+'.';
      if(alvos.vertices.has(id))makeAction(alvos.plano?'Marcar plano neste ponto':g.fase==='preparacao'||api().modo==='posto'?'Fundar Casa aqui':api().modo==='cidadela'?'Erguer Cabeçote aqui':'Aplicar ação neste ponto',()=>perform('vertice',id));
      $('travessia-titulo').textContent='Caminhos a partir daqui';
      for(const a of edges)makeDest(place(g,a),side(g,a).map(t=>info(t)[1]).join(' × '),frontierPhoto(g,a),()=>openEdge(a));
    }else return;
    const img=$('vista-foto');if(img.getAttribute('src')!==photo)img.src=photo;
    img.alt=title;$('visita-nome').textContent=title;$('vista-local').textContent=over;$('vista-texto').textContent=caption;
    window.Ambiente?.setScene(info(terrain)[0],occupation);
  }
  document.addEventListener('paisagem:inspecionar',e=>{const {tipo,id}=e.detail;show({tipo,id});});
  let lastSurvey='';
  function surveyPoint(event){
    const hit=event.target.closest('[data-dica]');
    const g=world();if(!hit||!g)return;
    const label=hit.dataset.dica;
    if(label===lastSurvey)return;
    lastSurvey=label;
    const [type,id]=label.split(':');
    let sectors=[];
    if(type==='vertice'&&g.vertices[id])sectors=g.vertices[id].setores.map(k=>g.setores[k]);
    else if(type==='aresta'&&g.arestas[id])sectors=both(g,g.arestas[id]);
    else if(type==='setor'&&g.setores[id])sectors=[g.setores[id]];
    if(!sectors.length){$('leitura').hidden=true;return;}
    $('leitura-itens').replaceChildren();
    for(const s of sectors){
      const ocupado=s.id===g.anomalia;
      const row=el('p',''),image=new Image();image.src=pic(s.tipo,ocupado);image.alt='';
      const dado=s.numero?'Dado '+s.numero:'Sem produção';
      const recurso=el('span','');recurso.className='recurso-local';
      recurso.innerHTML=RecursosVisuais.icone(s.tipo);
      recurso.append(document.createTextNode(info(s.tipo)[1]));
      row.append(image,recurso,el('b',ocupado?dado+' · Ocupado':dado));
      $('leitura-itens').append(row);
    }
    $('leitura').hidden=false;
  }
  $('tabuleiro').addEventListener('pointerover',surveyPoint);
  $('tabuleiro').addEventListener('focusin',surveyPoint);
  document.addEventListener('partida:atualizada',e=>{
    const {jogo:g}=e.detail;
    if(g!==previousGame){previousGame=g;focusPlace=null;visitMode(false);window.Ambiente?.setScene('mapa',false);}
    lastSurvey='';$('leitura').hidden=true;
    $('partida').dataset.phase=g.fase;
    if(!focusPlace)acompanharTerritorio(g,window.MapaVivo?.getCamera?.());
    if(!focusPlace)postcard(g,g.setores[0]);
    else postcard(g,(focusPlace.tipo==='mar'?g.mares:g.setores)[focusPlace.id],focusPlace.tipo);
    if(!visita.open&&!$('passar').classList.contains('oculto'))visitMode(false);
    if(visita.open){if(!$('passar').classList.contains('oculto')||g.fase==='fim')closeScene();else renderVisit();}
    const f=$('fundacoes');f.hidden=g.fase!=='preparacao';if(!f.hidden){
      f.replaceChildren(el('small','Fundações no arquipélago'));
      for(const j of g.jogadores){const n=Object.values(g.vertices).filter(v=>v.dono===j.id).length;
        const row=el('p','');const dot=el('i','');dot.className='bolinha';dot.style.setProperty('--cor',j.cor);row.append(dot,el('span',j.nome),el('b',n+' / 2 Casas'));f.append(row);}
    }
  });
})();
