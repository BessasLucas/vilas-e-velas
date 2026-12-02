// Acceptance checks against the served Vilas e Velas build.
// Does not change project source. QA_BASE_URL may point at another review server.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const {visao}=require(path.join(process.env.GAME_REPO_ROOT || process.cwd(),'online/motor.cjs'));
const base=(process.env.QA_BASE_URL).replace(/\/?$/,'/');
const out=outputDir;
const sizes=[[568,320],[667,375],[740,360],[844,390],[915,412],[1024,600],[320,568],[360,640],[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1920,1080]];
const report={base,browser:'chromium',webkitInstalled:fs.existsSync(webkit.executablePath()),limits:['Viewport emulation in desktop Chromium with touch enabled; not real iOS/Android browser chrome.','Safe-area environment in this browser is zero; physical notch/home indicator requires device QA.'],cases:[],runtimeErrors:[]};

(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:568,height:320}});
 const page=await context.newPage();
 page.on('pageerror',e=>report.runtimeErrors.push(e.message));
 const check=async(name,fn)=>{try{const detail=await fn();report.cases.push({name,passed:true,...detail});console.log('PASS',name);}catch(e){const screenshot=path.join(out,'qa-landscape-failure-'+report.cases.length+'.png');await page.screenshot({path:screenshot}).catch(()=>{});report.cases.push({name,passed:false,error:String(e.message),screenshot});console.log('FAIL',name,String(e.message));}fs.writeFileSync(path.join(out,'qa-landscape-results.json'),JSON.stringify(report,null,2)+'\n');};
 const state=()=>page.evaluate(()=>{const g=VilasEVelas.jogo;return JSON.stringify({fase:g.fase,atual:g.atual,turno:g.turno,jogadores:g.jogadores,cartaJogada:g.cartaJogada,anomalia:g.anomalia});});
 const preview=async(w,h)=>{
  await page.setViewportSize({width:w,height:h});await page.goto(base+'?previa=baralho');
  await page.waitForFunction(()=>VilasEVelas.jogo?.fase==='acoes');
  await page.waitForFunction(()=>!document.querySelector('.mv-loading-terrain'),{},{timeout:90000});
  await page.evaluate(()=>{const g=VilasEVelas.jogo;g.jogadores[0].nome='MarianaPereira';g.jogadores[0].recursos.ouro=13;g.dados=[3,5];g.enxame={passo:2,ataques:0,dado:'ciencia',ultimo:null};VilasEVelas.atualizar();});
 };
 const openDevelops=async()=>{if(!(await page.locator('#cartas-acao').evaluate(e=>e.open)))await page.locator('#mao [data-acao="abrir-cartas"]').tap();};
 const consult=async type=>{await openDevelops();await page.locator(`#cartas-acao [data-acao="consultar-carta"][data-valor="${type}"]`).tap();};
 const closeCollection=async()=>{if(await page.locator('#consulta-carta').evaluate(e=>e.open))await page.locator('#consulta-voltar').tap();if(await page.locator('#cartas-acao').evaluate(e=>e.open))await page.locator('#cartas-voltar').tap();};
 const inViewport=async selector=>page.locator(selector).evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return {id:e.id||e.dataset.valor||e.className,x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom,visible:r.width>0&&r.height>0&&r.left>=-.5&&r.top>=-.5&&r.right<=innerWidth+.5&&r.bottom<=innerHeight+.5};}));
 const readableDetail=async()=>{
  assert(await page.locator('#consulta-carta').evaluate(e=>e.open));
  assert.equal(await page.locator('.consulta-pintura .deck-art').evaluate(e=>getComputedStyle(e).filter),'none');
  const effect=page.locator('.consulta-efeito');await effect.scrollIntoViewIfNeeded();
  assert(await effect.evaluate(e=>e.scrollHeight<=e.clientHeight+1&&getComputedStyle(e).textOverflow!=='ellipsis'));
  await page.locator('#consulta-detalhes').tap();
  await page.locator('.consulta-detalhes p').last().scrollIntoViewIfNeeded();
  const buttons=await inViewport('.consulta-botoes button');
  buttons.forEach(b=>assert(b.visible&&b.width>=44&&b.height>=44,JSON.stringify(b)));
  assert(await page.locator('#consulta-carta').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  return {detailScroll:await page.locator('#consulta-carta').evaluate(e=>({top:e.scrollTop,client:e.clientHeight,full:e.scrollHeight}))};
 };
 try{
  for(const [w,h]of sizes){
   await check(`viewport ${w}x${h}`,async()=>{
    await preview(w,h);
    const metrics=await page.evaluate(()=>{
     const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
     const map=document.querySelector('#palco'),m=map.getBoundingClientRect();let reachable=0,total=0;
     for(const x of [.25,.5,.75])for(const y of [.2,.4,.6]){total++;const top=document.elementFromPoint(m.x+m.width*x,m.y+m.height*y);if(top?.closest('#tabuleiro'))reachable++;}
     return {width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight,map:rect(map),reachable,total,dice:document.querySelectorAll('#dados-mesa .dado').length,name:document.querySelector('#status .turno-texto strong')?.textContent,turn:rect(document.querySelector('#mao .primario'))};
    });
    assert(metrics.scrollWidth<=w+1,'page horizontal scroll '+JSON.stringify(metrics));assert(metrics.scrollHeight<=h+1,'page vertical scroll '+JSON.stringify(metrics));
    assert(metrics.map.width>=160&&metrics.map.height>=100,'map too small '+JSON.stringify(metrics.map));assert(metrics.reachable>=6,'map obstructed '+JSON.stringify(metrics));
    assert.equal(metrics.dice,3);assert(metrics.name.includes('MarianaPereira'));
    const resources=await inViewport('#mao .deck-resource');assert.equal(resources.length,6);resources.forEach(r=>assert(r.visible&&r.width>=44&&r.height>=44,'resource '+JSON.stringify(r)));
    const turn=await inViewport('#mao .primario');assert(turn[0].visible&&turn[0].width>=44&&turn[0].height>=44,'turn action '+JSON.stringify(turn));
    const targets=await inViewport('.cabine button,.map-bar button,#mao [data-acao="abrir-cartas"]');assert.equal(targets.length,7);targets.forEach(r=>assert(r.visible&&r.width>=44&&r.height>=44,'header/HUD/Develops target '+JSON.stringify(r)));
    const dice=await inViewport('#dados-mesa .dado');
    dice.forEach(d=>assert(d.visible,'Bando die outside viewport '+JSON.stringify(d)));
    assert.equal(await page.locator('#dados-mesa .dado.vermelho').getAttribute('aria-label'),'dado 3');
    assert.equal(await page.locator('#dados-mesa .dado.evento svg').getAttribute('aria-label'),'Sinal de Ciência');
    const hot=await page.locator('#mao [data-valor="ouro"] .deck-count b').evaluate(e=>{
      const range=document.createRange();range.selectNodeContents(e);
      const text=range.getBoundingClientRect(),card=e.closest('button').getBoundingClientRect();
      return {text:e.textContent,inside:text.left>=card.left-.5&&text.right<=card.right+.5&&text.top>=card.top-.5&&text.bottom<=card.bottom+.5};
    });
    assert.deepEqual(hot,{text:'13',inside:true});
    if(w>=520&&w>h&&h<=500){
      assert.equal(new Set(resources.map(r=>Math.round(r.x))).size,3,'three resource columns');
      assert.equal(new Set(resources.map(r=>Math.round(r.y))).size,2,'two resource rows');
    }
    const before=await state();await consult('pulso');assert.equal(await state(),before);const detail=await readableDetail();await closeCollection();assert.equal(await state(),before);
    await consult('desvio');await page.locator('#consulta-jogar').tap();await page.waitForFunction(()=>VilasEVelas.jogo.fase==='anomalia');
    assert(!(await page.locator('#cartas-acao').evaluate(e=>e.open)));assert(!(await page.locator('#consulta-carta').evaluate(e=>e.open)));
    const resourcesBefore=await page.evaluate(()=>VilasEVelas.jogo.jogadores.map(j=>j.recursos));
    const candidate=await page.evaluate(()=>[...document.querySelectorAll('#tabuleiro .mv-label.mv-operable')].map(e=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {id:Number(e.dataset.setor),x,y,hit:document.elementFromPoint(x,y)?.closest('.mv-label')===e};}).find(e=>e.hit&&e.x>0&&e.x<innerWidth&&e.y>0&&e.y<innerHeight));
    assert(candidate,'No reachable Vento target after closing dialogs');await page.touchscreen.tap(candidate.x,candidate.y);
    await page.waitForFunction(id=>VilasEVelas.jogo.fase==='acoes'&&VilasEVelas.jogo.anomalia===id,candidate.id);
    assert.deepEqual(await page.evaluate(()=>VilasEVelas.jogo.jogadores.map(j=>j.recursos)),resourcesBefore);
    return {metrics,resources,targets,dice,...detail,ventoTarget:candidate.id};
   });
  }
  await check('568x320 new/passive Develop states and research cost/confirmation',async()=>{
   await preview(568,320);
   await page.evaluate(()=>{const g=VilasEVelas.jogo;g.jogadores[0].cartas=g.jogadores[0].cartas.filter(c=>c.tipo!=='veio'||c.turno===g.turno);VilasEVelas.atualizar();});
   await consult('veio');assert(await page.locator('#consulta-jogar').isDisabled());assert((await page.locator('#consulta-estado').innerText()).includes('Recém-comprada'));await readableDetail();await closeCollection();
   await consult('reliquia');assert.equal(await page.locator('#consulta-jogar').count(),0);await closeCollection();
   const before=await page.evaluate(()=>{const j=VilasEVelas.jogo.jogadores[0];return {resources:{...j.recursos},points:j.pontos,used:VilasEVelas.jogo.cartaJogada};});
   await page.locator('#painel [data-acao="aba"][data-valor="pesquisa"]').click();
   await page.locator('#cartas-acao [data-acao="consultar-pesquisa"][data-valor="propulsao"]').tap();
   assert.equal(await page.locator('.consulta-custo .chip[aria-label="2 Pedra"]').count(),1);assert.equal(await page.locator('.consulta-custo .chip[aria-label="2 Barro"]').count(),1);
   assert.deepEqual(await page.evaluate(()=>VilasEVelas.jogo.jogadores[0].recursos),before.resources);await readableDetail();
   await page.locator('#consulta-pesquisar').tap();
   const after=await page.evaluate(()=>{const j=VilasEVelas.jogo.jogadores[0];return {resources:j.recursos,points:j.pontos,used:VilasEVelas.jogo.cartaJogada,research:j.tecnologias};});
   assert(after.research.includes('propulsao'));assert.equal(after.points,before.points+1);assert.equal(after.resources.concreto,before.resources.concreto-2);assert.equal(after.resources.minerio,before.resources.minerio-2);assert.equal(after.used,before.used);
   await page.locator('#painel [data-acao="abrir-pesquisas"]').click();await page.locator('#cartas-acao [data-valor="propulsao"]').tap();assert.equal(await page.locator('#consulta-pesquisar').count(),0);await closeCollection();
   return {before,after};
  });
  await check('568x320 Safra reaches the board and the bot step remains usable',async()=>{
   await preview(568,320);
   await consult('pulso');
   await page.locator('#consulta-jogar').tap();
   await page.waitForFunction(()=>VilasEVelas.jogo.fase==='pulso');
   assert.equal(await page.locator('dialog[open]').count(),0);
   const candidate=await page.evaluate(()=>[...document.querySelectorAll('#tabuleiro .mv-label.mv-operable')].map(e=>{
    const rect=e.getBoundingClientRect(),x=rect.x+rect.width/2,y=rect.y+rect.height/2;
    return {x,y,hit:document.elementFromPoint(x,y)?.closest('.mv-label')===e,id:Number(e.dataset.setor)};
   }).find(e=>e.hit));
   assert(candidate,'No reachable Safra target');
   await page.touchscreen.tap(candidate.x,candidate.y);
   await page.waitForFunction(()=>VilasEVelas.jogo.fase==='acoes');
   assert.equal(await page.evaluate(()=>VilasEVelas.jogo.cartaJogada),true);
   await page.locator('#mao [data-acao="encerrar"]').tap();
   await page.waitForFunction(()=>VilasEVelas.jogo.atual===1&&VilasEVelas.jogo.fase==='rolar');
   const [step]=await inViewport('#mao [data-acao="passo"]');
   assert(step.visible&&step.width>=44&&step.height>=44,'bot step must be visible and tappable');
   await page.locator('#mao [data-acao="passo"]').tap();
   await page.waitForFunction(()=>VilasEVelas.jogo.fase!=='rolar'||VilasEVelas.jogo.atual!==1);
   return {safraTarget:candidate.id,step};
  });
  await check('rotation with open detail preserves focus, details and reading position',async()=>{
   await preview(844,390);await consult('pulso');await readableDetail();
   await page.locator('#consulta-detalhes').focus();
   await page.locator('#consulta-carta').evaluate(e=>e.scrollTop=e.scrollHeight);
   const before=await page.locator('#consulta-carta').evaluate(e=>({scroll:e.scrollTop,max:e.scrollHeight-e.clientHeight,focus:document.activeElement.id}));
   await page.setViewportSize({width:390,height:844});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const portrait=await page.locator('#consulta-carta').evaluate(e=>({scroll:e.scrollTop,max:e.scrollHeight-e.clientHeight,focus:document.activeElement.id,open:e.open,details:e.querySelector('details').open}));
   assert(portrait.open&&portrait.details);assert.equal(portrait.focus,before.focus);assert(portrait.scroll>=Math.min(before.scroll,portrait.max)-2);
   await page.setViewportSize({width:740,height:360});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   assert(await page.locator('#consulta-carta').evaluate(e=>e.open&&e.querySelector('details').open));assert.equal(await page.evaluate(()=>document.activeElement.id),before.focus);
   await closeCollection();return {before,portrait};
  });
  await check('568x320 local restart and online exit cancellation',async()=>{
   await preview(568,320);const before=await state();
   await page.locator('#mesa-menu').click();await page.locator('#mesa-reiniciar').click();
   (await inViewport('#mesa-confirmacao button')).forEach(b=>assert(b.visible&&b.width>=44&&b.height>=44));
   await page.locator('#mesa-confirmacao-cancelar').tap();assert.equal(await state(),before);
   if(await page.locator('#mesa-configuracoes').evaluate(e=>e.open))await page.locator('#mesa-configuracoes-voltar').tap();
   const compact=await page.evaluate(()=>{const {setores,mares,entrepostos,vertices,arestas,rng,...e}=VilasEVelas.jogo;return {...e,construcoes:Object.values(vertices).filter(v=>v.dono!==null||v.sentinela).map(({id,dono,nivel,sentinela})=>({id,dono,nivel,sentinela})),ligacoes:Object.values(arestas).filter(a=>a.dono!==null).map(({id,dono,peca,turno})=>({id,dono,peca,...(turno==null?{}:{turno})}))};});
   compact.jogadores.forEach(j=>j.bot=false);await page.evaluate(v=>VilasEVelas.aplicarOnline(v,0,'qa-landscape'),visao(compact,0));
   const onlineBefore=await state();await page.locator('#mesa-menu').tap();
   (await inViewport('#mesa-confirmacao button')).forEach(b=>assert(b.visible&&b.width>=44&&b.height>=44));await page.locator('#mesa-confirmacao-cancelar').tap();assert.equal(await state(),onlineBefore);
   return {};
  });
  report.passed=report.cases.every(c=>c.passed)&&!report.runtimeErrors.length;
  fs.writeFileSync(path.join(out,'qa-landscape-results.json'),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,failures:report.cases.filter(c=>!c.passed).map(c=>c.name),runtimeErrors:report.runtimeErrors,webkitInstalled:report.webkitInstalled}));
  if(!report.passed)process.exitCode=1;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
