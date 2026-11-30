/* Os traços de colheita ligam o terreno que produziu à construção que o recebeu. */
(() => {
  'use strict';
  const svgNS='http://www.w3.org/2000/svg';
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const recursos=window.RecursosVisuais;
  let board,lastRoll='',lastCavalry=null,timer,field;
  function node(name,attrs={}) {
    const n=document.createElementNS(svgNS,name);
    for(const [key,value] of Object.entries(attrs))n.setAttribute(key,value);
    return n;
  }
  function travel(group,sector,vertex,resource,scale) {
    const dx=vertex.x-sector.x, dy=(vertex.y-sector.y)*.72-3;
    const path='M0 0 Q'+(dx/2+2)+' '+(dy/2-6)+' '+dx+' '+dy;
    const units=Math.min(vertex.nivel,2); // Mesmo rendimento de produzir() no motor.
    const route=node('g',{transform:'translate('+sector.x+' '+sector.y*.72+')',
      'data-recurso':resource.id,'data-quantidade':units,'data-jogador':vertex.dono,'data-origem':sector.id});
    route.append(node('path',{d:path,fill:'none',stroke:resource.cor,'stroke-width':1.5,
      'stroke-opacity':.72,'vector-effect':'non-scaling-stroke'}));
    group.append(route);
    for(let i=0;i<units;i++) {
      const parcel=node('g',{class:'rv-entrega'});
      const token=node('g',{transform:'scale('+scale+')'});
      token.append(node('circle',{r:12.1,fill:'#18251F',stroke:resource.cor,'stroke-width':1.15}));
      token.insertAdjacentHTML('beforeend',recursos.forma(resource.id));
      const motion=node('animateMotion',{path,dur:'.86s',begin:'indefinite',fill:'freeze'});
      parcel.append(token,motion);
      route.append(parcel);
      motion.beginElementAt(i*.33);
    }
  }
  function clear(){clearTimeout(timer);field?.remove();field=null;}
  document.addEventListener('partida:inicio',clear);
  document.addEventListener('partida:atualizada',({detail:{jogo:g}})=>{
    const svg=document.getElementById('tabuleiro');
    if(!svg||!g)return;
    if(board!==g){clear();board=g;lastRoll=g.dados?g.turno+':'+g.dados.join(''):'';lastCavalry=g.anomalia;return;}
    if(g.anomalia!==lastCavalry){
      lastCavalry=g.anomalia;
      if(!reduce.matches){
        const cavalry=svg.querySelector('.mv-ocupantes');
        cavalry?.animate([{opacity:0,translate:'-8px 2px'},{opacity:1,translate:'0 0'}],{duration:700,easing:'ease-out'});
      }
    }
    if(!g.dados){lastRoll='';clear();return;}
    const stamp=g.turno+':'+g.dados.join('');
    if(lastRoll===stamp)return;
    lastRoll=stamp;
    const sum=g.dados[0]+g.dados[1];
    clear();
    if(reduce.matches||sum===7||g.ultimaProducao?.turno!==g.turno)return;
    field=node('g',{'data-colheita':stamp,'pointer-events':'none','aria-hidden':'true'});
    svg.append(field);
    const pxPorUnidade=svg.getScreenCTM()?.a||1;
    const escala=Math.min(2.2,Math.max(.22,.72/pxPorUnidade));
    for(const s of g.setores){
      const resource=recursos.obter(s.tipo);
      if(s.numero!==sum||!resource?.produz)continue;
      for(const id of s.vertices){
        const v=g.vertices[id];
        if(v.dono===null||(s.id===g.anomalia&&!Regras.temTecnologia(g.jogadores[v.dono],'escudos')))continue;
        travel(field,s,v,resource,escala);
      }
    }
    if(!field.childElementCount){clear();return;}
    field.animate([{opacity:1,offset:0},{opacity:1,offset:.76},{opacity:0}],{duration:1650,fill:'forwards'});
    timer=setTimeout(clear,1750);
  });
})();
