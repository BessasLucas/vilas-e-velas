// Painted once per archipelago. Positions are the engine's world coordinates;
// the same orthographic projection is used for buildings and navigation.
(() => {
  "use strict";
  const projection = 0.72;
  const radius = 58;
  const spacing = radius * Math.sqrt(3);
  const types = ["cereal","flora","comida","concreto","minerio","vazio","ouro","mar","charneca","laje","praia","recife"];
  const stone=3, clay=4, gold=6, sea=7, scrub=8, rocks=9, beach=10, reef=11;
  const textureSize = 512;
  const scriptUrl = document.currentScript.src;
  const directory = new URL("../assets/terreno/", scriptUrl);
  const cache = new Map();
  let materials, fineMaterials, offlineLibrary;

  function localSources() {
    if (location.protocol !== "file:" || window.VilasTexturasLocais) return Promise.resolve();
    return offlineLibrary ||= new Promise((resolve,reject) => {
      const loader=document.createElement("script");
      loader.onload=resolve;
      loader.onerror=()=>reject(new Error("Não foi possível abrir as texturas locais."));
      loader.src=new URL("local.js",directory).href;
      document.head.append(loader);
    });
  }

  async function readImage(type, size, subdir, embedded) {
    const image = new Image();
    image.src = embedded?.[type] || new URL(subdir + type + ".webp", directory).href;
    await image.decode();
    const target = document.createElement("canvas");
    target.width = target.height = size;
    const ctx = target.getContext("2d", {willReadFrequently:true});
    ctx.drawImage(image, 0, 0, size, size);
    const pixels = ctx.getImageData(0, 0, size, size).data;
    target.width=target.height=1;
    return new Uint32Array(pixels.buffer);
  }

  function loadMaterials() {
    return materials ||= localSources().then(() => Promise.all(types.map(type =>
      readImage(type, textureSize, "", window.VilasTexturasLocais)
    ))).catch(error=>{materials=undefined;throw error;});
  }

  function highDefinition() {
    return fineMaterials ||= loadMaterials().then(async base => {
      if(location.protocol==="file:" && !window.VilasTexturasProximas) {
        await new Promise((resolve,reject) => {
          const script=document.createElement("script");
          script.onload=resolve;
          script.onerror=()=>reject(new Error("Falha ao abrir terreno em alta definição."));
          script.src=new URL("hd/local.js",directory).href;
          document.head.append(script);
        });
      }
      // Preserve the inexpensive shore and water materials; each land biome
      // has a native 1024px aerial plate plus a matching 512px overview.
      const imgs=base.slice();
      for(let i=0;i<sea;i++) imgs[i]=await readImage(types[i],1024,"hd/",window.VilasTexturasProximas);
      return imgs;
    }).catch(error=>{fineMaterials=undefined;throw error;});
  }

  function fingerprint(sectors) {
    let hash = 2166136261;
    for (const s of sectors) {
      hash = Math.imul(hash ^ (s.q + 23), 16777619);
      hash = Math.imul(hash ^ (s.r + 17), 16777619);
      hash = Math.imul(hash ^ types.indexOf(s.tipo), 16777619);
    }
    return hash >>> 0;
  }

  function noiseFor(seed) {
    let n = seed;
    const lattice = new Float32Array(65536);
    for (let k = 0; k < lattice.length; k++) {
      n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
      lattice[k] = n / 4294967296;
    }
    return function valueNoise(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y);
      let u = x - ix, v = y - iy;
      u = u*u*(3-2*u); v = v*v*(3-2*v);
      const i = (ix & 255) | ((iy & 255) << 8);
      const j = ((ix+1) & 255) | ((iy & 255) << 8);
      const a = lattice[i], b = lattice[j], c = lattice[(i+256)&65535], d = lattice[(j+256)&65535];
      return a + u*(b-a) + v*(c-a + u*(a-b-c+d));
    };
  }

  const clamp = v => Math.max(0, Math.min(1, v));
  const mix = (a,b,w) => a + (b-a)*w;
  function smooth(v) { const t=clamp(v); return t*t*(3-2*t); }
  function mirrored(v) {
    const v2 = (v|0) & 1023;
    return v2 < 512 ? v2 : 1023-v2;
  }
  function pixel(image,u,v) {
    return image[mirrored(u) | (mirrored(v) << 9)];
  }
  function wave(image,u,v) {
    return image[(u & 511) | ((v & 511) << 9)];
  }
  function colorMix(a,b,w) {
    const v = 1-w;
    return ((v*(a&255) + w*(b&255))|0) |
      (((v*((a>>>8)&255) + w*((b>>>8)&255))|0)<<8) |
      (((v*((a>>>16)&255) + w*((b>>>16)&255))|0)<<16);
  }

  // A coarse field supplies continuously interpolated distances and broad relief.
  // Photo samples, coastline foam and erosion are evaluated at final pixel scale.
  function geometry(board, bounds, noise, seed) {
    const originX=bounds.x, originY=bounds.y/projection, step=2;
    const cols=Math.ceil(bounds.width/step)+2, rows=Math.ceil(bounds.height/(projection*step))+2;
    const count=cols*rows, shore=new Float32Array(count), relief=new Float32Array(count);
    const first=new Uint8Array(count), second=new Uint8Array(count), third=new Uint8Array(count), edge=new Float32Array(count);
    const land=board.setores.map((s,i) => {
      const angle=(noise(i*7.15,1.42)-0.5)*0.85;
      const scale=3.6 + .85*noise(i*2.12,4.57);
      return {x:s.x,y:s.y,kind:types.indexOf(s.tipo),u:223+noise(i,18)*66,v:223+noise(i,37)*66,
        cos:Math.cos(angle)*scale,sin:Math.sin(angle)*scale, tint:0.93+0.13*noise(i,12)};
    });
    // Generate the ocean neighborhood outside the playable edge, too.
    const taken=new Set(board.setores.map(s=>s.q + "," + s.r));
    const ocean=[];
    const axialLimit=Math.max(...[...board.setores,...board.mares].map(s=>Math.max(Math.abs(s.q),Math.abs(s.r))))+4;
    for (let r=-axialLimit;r<=axialLimit;r++)
      for (let q=-axialLimit;q<=axialLimit;q++)
        if (!taken.has(q+","+r)) ocean.push({x:spacing*(q+r/2),y:1.5*radius*r});
    // Small buckets keep sorting/search independent of image pixel count.
    const buckets=new Map();
    function candidates(ix,iy) {
      const key=ix + ":" + iy;
      let found=buckets.get(key);
      if (!found) {
        const x=ix*44+22,y=iy*44+22;
        const distance=s=>(s.x-x)**2+(s.y-y)**2;
        const nearest=(items,num)=>items.map((s,i)=>[distance(s),i]).sort((a,b)=>a[0]-b[0]).slice(0,num).map(v=>v[1]);
        found={l:nearest(land,8),w:nearest(ocean,8)};
        buckets.set(key,found);
      }
      return found;
    }
    for(let j=0;j<rows;j++) {
      const y=originY+j*step;
      for(let i=0;i<cols;i++){
        const x=originX+i*step, k=j*cols+i;
        // On the engine's regular lattice the perpendicular center bisectors
        // are precisely the six playable edges. Noise varies soil, not ownership.
        const c=candidates(Math.floor(x/44),Math.floor(y/44));
        let l1=1e9,l2=1e9,l3=1e9,s1=0,s2=0,s3=0,w1=1e9,seaId=0;
        for(const id of c.l) {
          const t=land[id], d=(t.x-x)**2+(t.y-y)**2;
          if(d<l1){l3=l2;s3=s2;l2=l1;s2=s1;l1=d;s1=id;}
          else if(d<l2){l3=l2;s3=s2;l2=d;s2=id;} else if(d<l3){l3=d;s3=id;}
        }
        for(const id of c.w) {
          const t=ocean[id], d=(t.x-x)**2+(t.y-y)**2;
          if(d<w1){w1=d;seaId=id;}
        }
        first[k]=s1;second[k]=s2;third[k]=s3;
        // The signed difference of squared distances divided by twice the
        // distance between generators measures distance to their bisector.
        const waterCenter=ocean[seaId];
        const normalLength=Math.hypot(land[s1].x-waterCenter.x,land[s1].y-waterCenter.y);
        const dryDistance=(w1-l1)/(2*normalLength);
        // Small coves erode land inwards. The dry material cannot protrude
        // into an ocean hex. Underwater reefs and breakers carry on outside.
        const erosion=1.35+2.1*noise(x*.063+31,y*.063)+.85*noise(x*.19,y*.19+9);
        shore[k]=dryDistance-erosion;
        edge[k]=(Math.sqrt(l2)-Math.sqrt(l1))*.5;
        const folds=noise(x*.011+27,y*.011+9)*.58+noise(x*.028-8,y*.028)*.28+noise(x*.069,y*.069)*.14;
        relief[k]=folds;
      }
    }
    return {cols,first,second,third,shore,edge,relief,land,step};
  }

  function sampleLand(t, imgs, x, y) {
    const dx=x-t.x, dy=y-t.y;
    const image=imgs[t.kind], u=t.u+t.cos*dx-t.sin*dy, v=t.v+t.sin*dx+t.cos*dy;
    if(image.length===1024*1024) {
      const u2=Math.floor(u*2)&2047, v2=Math.floor(v*2)&2047;
      const px=u2<1024?u2:2047-u2, py=v2<1024?v2:2047-v2;
      return image[px|(py<<10)];
    }
    return pixel(image,u,v);
  }

  function createWorld(board, seed) {
    const vs=Object.values(board.vertices), pad=125;
    const minX=Math.floor(Math.min(...vs.map(v=>v.x))-pad), maxX=Math.ceil(Math.max(...vs.map(v=>v.x))+pad);
    const minY=Math.floor((Math.min(...vs.map(v=>v.y))-pad)*projection), maxY=Math.ceil((Math.max(...vs.map(v=>v.y))+pad)*projection);
    const bounds={x:minX,y:minY,width:maxX-minX,height:maxY-minY};
    const noise=noiseFor(seed), field=geometry(board,bounds,noise,seed);
    return {bounds,noise,field};
  }

  function paint(world,imgs,bounds,width,height,signal) {
    const {noise,field}=world;
    const {cols,land,shore,relief,edge,first,second,third,step}=field;
    const dx=bounds.width/width, dy=bounds.height/height/projection;
    const minX=bounds.x, minY=bounds.y, full=world.bounds;
    const offX=bounds.x-full.x, offY=(bounds.y-full.y)/projection;
    const aborted=()=>new DOMException("A câmera mudou.", "AbortError");
    if(signal?.aborted) return Promise.reject(aborted());
    const canvas=document.createElement("canvas");
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d"), frame=ctx.createImageData(width,height);
    const out=new Uint32Array(frame.data.buffer);
    const water=imgs[sea], reefImg=imgs[reef], rockImg=imgs[rocks], beachImg=imgs[beach], scrubImg=imgs[scrub];
    const pack=(r,g,b)=>(r | (g<<8) | (b<<16));
    const oceanTint=pack(16,57,68), foam=pack(215,230,222);
    // A cooperative scanline pass also works on browsers without WebGL.
    return new Promise((resolve,reject) => {
      let row=0;
      function scan() {
        try {
          if(signal?.aborted) {reject(aborted());return;}
          const end=performance.now()+10;
          do {
            const y=minY/projection+row*dy, gy=(offY+row*dy)/step, j=gy|0, v=gy-j;
            for(let i=0;i<width;i++) {
              const x=minX+i*dx, gx=(offX+i*dx)/step, ix=gx|0,u=gx-ix, k=j*cols+ix;
              const blend=(arr) => mix(mix(arr[k],arr[k+1],u),mix(arr[k+cols],arr[k+cols+1],u),v);
              let dist=blend(shore);
              const broad=blend(relief), fine=noise(x*.45+21,y*.45)-.5;
              const ripples=noise(x*.075,y*.078+93);
              dist+=fine*.85;
              const offshore=dist < -14;
              const flow=broad*18 + ripples*6;
              let color,shade=1;
              if (dist < 0) {
                // Shift the wave photograph in both axes to hide repeat/reflection seams.
                const w1=wave(water,x*4.87+y*.28+flow*1.25,y*3.72+flow*.8);
                const w2=wave(water,x*3.38-y*.97-flow*.76,y*2.96+x*.97+flow);
                const w=colorMix(w1,w2,.2+.57*broad);
                color=colorMix(w,oceanTint,.54+smooth(-dist/160)*.22);
                if (dist > -78) {
                  const shoal=clamp(1+dist/(28+49*broad));
                  const shallows=pixel(reefImg,2900+x*5.5+flow,2400+y*5.8-flow);
                  color=colorMix(color,shallows,shoal*shoal*(.57+0.3*ripples));
                }
                if (!offshore) {
                  const strand=dist+(2.2+4*ripples);
                  const surf=Math.exp(-strand*strand/1.7)*(.18+.55*ripples);
                  const fringe=smooth((dist+1.3)/1.4)*(.34+.36*ripples);
                  color=colorMix(color,foam,Math.min(.86,surf+fringe));
                }
                shade=.90+.19*broad;
              } else {
                const nearestK=k+(u>=.5?1:0)+(v>=.5?cols:0);
                let a=land[first[nearestK]];
                const cliffiness=kind=>(kind===stone||kind===gold)?1:kind===clay?.56:.08;
                let tint=a.tint, cliff=cliffiness(a.kind);
                if(edge[nearestK]<9) {
                  // At a corner three slopes can meet. Sample against the
                  // actual world point so the overview and zoom agree even
                  // within the narrow buffer of grass and scree on an edge.
                  let b=land[second[nearestK]], c=land[third[nearestK]];
                  const distance=t=>Math.sqrt((t.x-x)**2+(t.y-y)**2);
                  let da=distance(a),db=distance(b),dc=distance(c);
                  if(db<da) {const old=a;a=b;b=old;const d=da;da=db;db=d;}
                  if(dc<da) {const old=a;a=c;c=old;const d=da;da=dc;dc=d;}
                  const span=7+(ripples-.5)*4+fine*1.2;
                  const wb=smooth(1-(db-da)/span),wc=smooth(1-(dc-da)/span),sum=1+wb+wc;
                  // Different biomes share only transition soil. Their trees,
                  // excavation patterns and animals stay in their own sector.
                  color=sampleLand(a,imgs,x,y);
                  const sameB=b.kind===a.kind?wb:0, sameC=c.kind===a.kind?wc:0;
                  if(sameB>0) color=colorMix(color,sampleLand(b,imgs,x,y),sameB/(1+sameB));
                  if(sameC>0) color=colorMix(color,sampleLand(c,imgs,x,y),sameC/(1+sameB+sameC));
                  const verge=Math.max(wb-sameB,wc-sameC);
                  if(verge>0) color=colorMix(color,pixel(scrubImg,2300+x*6.7,2400+y*6),verge);
                  cliff=(cliffiness(a.kind)+cliffiness(b.kind)*wb+cliffiness(c.kind)*wc)/sum;
                  tint=(a.tint+b.tint*wb+c.tint*wc)/sum;
                } else {
                  color=sampleLand(a,imgs,x,y);
                }
                const beachWidth=2.0+(1-cliff)*2.6+3*(broad-.36)+ripples*1.5;
                if(dist<beachWidth+5) {
                  const rockiness=smooth((cliff+ripples*.5-.50)/.48);
                  const bankU=2200+x*5.85+flow, bankV=2800+y*5.4;
                  const bank=colorMix(pixel(beachImg,bankU,bankV),pixel(rockImg,bankU,bankV),rockiness);
                  color=colorMix(bank,color,smooth((dist-beachWidth+3)/7));
                  const wet=1-smooth(dist/4.6);
                  color=colorMix(color,pack(32,55,47),wet*(.19+.24*cliff));
                }
                const slope=(relief[k+1]-relief[k])*.85+(relief[k+cols]-relief[k])*.57;
                shade=(.89+.22*broad-Math.min(.16,Math.max(-.16,slope*3.0)))*tint;
              }
              if(Math.abs(dist)<2.8) {
                const waterline=pixel(beachImg,2200+x*5.85+flow,2800+y*5.4);
                const wet=colorMix(waterline,pack(34,72,71),.5);
                color=colorMix(color,wet,1-smooth(Math.abs(dist)/2.8));
              }
              // Ease the outer ocean into the viewport's open-water color.
              const margin=Math.min(offX+i*dx,full.width-offX-i*dx,offY+row*dy,full.height/projection-offY-row*dy);
              if(offshore && margin<40) {
                color=colorMix(oceanTint,color,smooth(margin/40));
                shade=mix(1,shade,smooth(margin/40));
              }
              const r=Math.min(255,(color&255)*shade)|0, g=Math.min(255,((color>>>8)&255)*shade)|0, b=Math.min(255,((color>>>16)&255)*shade)|0;
              out[row*width+i]=0xff000000|(b<<16)|(g<<8)|r;
            }
            row++;
          } while(row<height && performance.now()<end);
          if(row<height) setTimeout(scan,0);
          else {
            ctx.putImageData(frame,0,0);
            if(location.protocol==="file:") {
              resolve({...bounds,href:canvas.toDataURL("image/webp",.93)});
              return;
            }
            canvas.toBlob(blob=>{
              if(signal?.aborted) {reject(aborted());return;}
              if(!blob) {reject(new Error("Falha ao compor a paisagem."));return;}
              resolve({...bounds,href:URL.createObjectURL(blob)});
            },"image/webp",.93);
          }
        } catch(error) {reject(error);}
      }
      scan();
    });
  }

  // The height field is shared between the overview and all camera requests.
  // Its outer margin is kept for natural water; crop requests are clipped to it.
  function entryFor(jogo) {
    const board=jogo.tabuleiro || jogo, key=fingerprint(board.setores);
    if (!cache.has(key)) {
      const world=createWorld(board,key);
      cache.set(key,{world});
      if(cache.size>2) {
        const oldest=cache.keys().next().value;
        cache.get(oldest).overview?.then(image=>{if(image.href.startsWith("blob:")) URL.revokeObjectURL(image.href);},()=>{});
        cache.delete(oldest);
      }
    }
    return cache.get(key);
  }

  function gerar(jogo) {
    const entry=entryFor(jogo), {world}=entry, {bounds}=world;
    const w=Math.min(3456,Math.ceil(bounds.width*2.75)), h=Math.ceil(w*bounds.height/bounds.width);
    return entry.overview ||= loadMaterials().then(imgs=>paint(world,imgs,bounds,w,h))
      .catch(error=>{entry.overview=undefined;throw error;});
  }

  async function detalhar(jogo,view,pixelWidth,signal) {
    if(signal?.aborted) throw new DOMException("A câmera mudou.","AbortError");
    const {world}=entryFor(jogo), full=world.bounds;
    const x=Math.max(full.x,view.x), y=Math.max(full.y,view.y);
    const width=Math.min(full.x+full.width,view.x+view.width)-x;
    const height=Math.min(full.y+full.height,view.y+view.height)-y;
    if(width<=0 || height<=0) return {x:view.x,y:view.y,width:1,height:1,href:"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'/%3E"};
    const scale=Math.min(12,pixelWidth/view.width,2048/width,2048/height,Math.sqrt(2700000/(width*height)));
    const imgs=await highDefinition();
    return paint(world,imgs,{x,y,width,height},Math.max(1,Math.ceil(width*scale)),Math.max(1,Math.ceil(height*scale)),signal);
  }
  window.Terreno={gerar,detalhar};
})();
