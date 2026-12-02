// Touch interactions, camera controls, and readable research costs.
const {chromium,webkit}=require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const base=(process.env.QA_BASE_URL).replace(/\/?$/,'/');
const sizes=[[568,320],[667,375],[740,360],[844,390],[915,412],[1024,600]];
const report={base,browser:'chromium',webkitInstalled:fs.existsSync(webkit.executablePath()),cases:[],runtimeErrors:[],limits:['Playwright desktop Chromium with touchscreen and CDP touch gestures, not physical devices.','This suite launches Chromium only.','Real browser chrome and notch/home safe areas still need physical-device validation.']};
(async()=>{
 const browser=await chromium.launch({headless:true});
 const context=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:568,height:320}});
 const page=await context.newPage(),client=await context.newCDPSession(page);
 page.on('pageerror',e=>report.runtimeErrors.push(e.message));
 const frames=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 const preview=async(w,h)=>{await page.setViewportSize({width:w,height:h});await page.goto(base+'?previa=baralho');await page.waitForFunction(()=>window.VilasEVelas?.jogo?.fase==='acoes'&&document.querySelector('#tabuleiro').getAttribute('aria-busy')==='false',null,{timeout:90000});};
 const check=async(name,fn)=>{try{report.cases.push({name,passed:true,...await fn()});console.log('PASS',name);}catch(e){const screenshot=path.join(outputDir, 'qa-landscape-gesture-failure-'+report.cases.length+'.png');await page.screenshot({path:screenshot}).catch(()=>{});report.cases.push({name,passed:false,error:e.message,screenshot});console.log('FAIL',name,e.message);}fs.writeFileSync(path.join(outputDir, 'qa-landscape-gestures-results.json'),JSON.stringify(report,null,2)+'\n');};
 const camera=()=>page.evaluate(()=>({...MapaVivo.getCamera().view}));
 const state=()=>page.evaluate(()=>JSON.stringify(VilasEVelas.jogo.jogadores));
 const touch=async(type,points)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 const boxedCosts=async(selector,container)=>page.locator(selector).evaluateAll((els,container)=>els.map(e=>{const r=e.getBoundingClientRect(),p=e.closest(container).getBoundingClientRect();return {label:e.getAttribute('aria-label')||e.textContent.trim(),left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,client:e.clientWidth,full:e.scrollWidth,inside:r.left>=p.left-.5&&r.right<=p.right+.5};}),container);
 try{
  for(const [w,h] of sizes)await check(`map gestures ${w}x${h}`,async()=>{
   await preview(w,h);const before=await state();const initial=await camera();
   await page.locator('#map-zoom-in').tap();await frames();const buttonIn=await camera();assert(buttonIn.width<initial.width,'zoom + failed');
   await page.locator('#map-zoom-out').tap();await frames();const buttonOut=await camera();assert(buttonOut.width>buttonIn.width,'zoom - failed');
   const box=await page.locator('#tabuleiro').boundingBox(),x=box.x+box.width*.5,y=box.y+box.height*.38;
   assert(await page.evaluate(({x,y})=>!!document.elementFromPoint(x,y)?.closest('#tabuleiro'),{x,y}),'map gesture point obscured');
   await touch('touchStart',[{x:x-30,y,id:1},{x:x+30,y,id:2}]);
   await touch('touchMove',[{x:x-55,y,id:1},{x:x+55,y,id:2}]);
   await touch('touchMove',[{x:x-80,y,id:1},{x:x+80,y,id:2}]);
   await touch('touchEnd',[]);await frames();const pinched=await camera();assert(pinched.width<buttonOut.width*.7,'pinch zoom failed');
   await touch('touchStart',[{x,y,id:3}]);await touch('touchMove',[{x:x-20,y:y-15,id:3}]);await touch('touchMove',[{x:x-50,y:y-30,id:3}]);await touch('touchEnd',[]);await frames();const dragged=await camera();
   assert(Math.abs(dragged.x-pinched.x)>.5||Math.abs(dragged.y-pinched.y)>.5,'touch pan failed');
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+40,y+20,{steps:4});await page.mouse.up();await frames();const mouse=await camera();assert(Math.abs(mouse.x-dragged.x)>.5||Math.abs(mouse.y-dragged.y)>.5,'mouse pan failed');
   await page.locator('#tabuleiro').focus();
   await page.keyboard.press('0');await frames();const keyboardFit=await camera();
   for(let n=0;n<4;n++)await page.keyboard.press('=');
   await frames();const keyboardZoom=await camera();assert(keyboardZoom.width<keyboardFit.width,'keyboard zoom failed');
   await page.keyboard.press('ArrowRight');await frames();const keyboardPan=await camera();assert(Math.abs(keyboardPan.x-keyboardZoom.x)>.5,'keyboard pan failed with room to move');
   assert.equal(await state(),before,'navigation changed private hand/game state');assert.equal(await page.locator('dialog[open]').count(),0,'map gesture accidentally opened dialog');
   const pageSize=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,scrollHeight:document.documentElement.scrollHeight}));
   assert(pageSize.scrollWidth<=w+1&&pageSize.scrollHeight<=h+1,'page overflow after gesture');
   return {initial,buttonIn,buttonOut,pinched,dragged,mouse,keyboardFit,keyboardZoom,keyboardPan,pageSize};
  });
  for(const [w,h] of [[568,320],[667,375],[740,360]])await check(`research cost visibility ${w}x${h}`,async()=>{
   await preview(w,h);const before=await state();await page.locator('#painel [data-acao="aba"][data-valor="pesquisa"]').tap();
   const costs=[];
   for(const type of ['propulsao','escudos','mercado','sondas']){
    const card=page.locator(`#cartas-acao [data-acao="consultar-pesquisa"][data-valor="${type}"]`);await card.scrollIntoViewIfNeeded();
    const gallery=await boxedCosts(`#cartas-acao [data-valor="${type}"] .deck-research-cost .chip`,'.deck-research-cost');assert(gallery.length>=2);gallery.forEach(c=>assert(c.inside&&c.full<=c.client+1,'gallery cost clipped '+JSON.stringify(c)));
    await card.tap();await page.locator('.consulta-custo').scrollIntoViewIfNeeded();
    const detail=await boxedCosts('.consulta-custo .chip','.consulta-texto');detail.forEach(c=>assert(c.inside&&c.full<=c.client+1,'detail cost clipped '+JSON.stringify(c)));
    const visibility=await page.locator('.consulta-custo').evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('.consulta-texto').getBoundingClientRect();return {y:r.y,bottom:r.bottom,paneY:p.y,paneBottom:p.bottom,inside:r.y>=p.y-1&&r.bottom<=p.bottom+1};});assert(visibility.inside,'cost not reachable in text scroller '+JSON.stringify(visibility));
    const confirm=await page.locator('#consulta-pesquisar').boundingBox();assert(confirm&&confirm.height>=44&&confirm.y+confirm.height<=h+1,'confirm not visible');
    costs.push({type,gallery,detail,visibility});await page.locator('#consulta-voltar').tap();
   }
   assert.equal(await state(),before,'inspection mutated game');return {costs};
  });
  await check('inner text scroll and focus survive orientation changes',async()=>{
   await preview(568,320);await page.locator('#mao [data-acao="abrir-cartas"]').tap();await page.locator('#cartas-acao [data-valor="pulso"]').tap();await page.locator('#consulta-detalhes').tap();
   await page.locator('#consulta-detalhes').focus();
   await page.locator('.consulta-texto').evaluate(e=>e.scrollTop=e.scrollHeight);
   const read=()=>page.locator('.consulta-texto').evaluate(e=>({top:e.scrollTop,max:e.scrollHeight-e.clientHeight,focus:document.activeElement.id,details:e.querySelector('details').open,dialog:e.closest('dialog').open}));
   const before=await read();assert(before.max>0&&before.top>0,'test must exercise real inner overflow');
   await page.setViewportSize({width:740,height:360});await frames();const wider=await read();assert(wider.top>=Math.min(before.top,wider.max)-2,'landscape resize lost scroll');assert.equal(wider.focus,before.focus);assert(wider.details&&wider.dialog);
   await page.setViewportSize({width:390,height:844});await frames();const portrait=await read();assert.equal(portrait.focus,before.focus);assert(portrait.details&&portrait.dialog);
   await page.setViewportSize({width:568,height:320});await frames();const returnLandscape=await read();assert.equal(returnLandscape.focus,before.focus);assert(returnLandscape.details&&returnLandscape.dialog);
   await page.locator('.consulta-detalhes p').last().scrollIntoViewIfNeeded();const lastReachable=await page.locator('.consulta-detalhes p').last().evaluate(e=>{const r=e.getBoundingClientRect(),p=e.closest('.consulta-texto').getBoundingClientRect();return r.bottom<=p.bottom+1;});assert(lastReachable,'final detail line unreachable after rotation');
   return {before,wider,portrait,returnLandscape,note:'Scroll naturally clamps when portrait fits all text; preserved focus/details, then last line remains reachable.'};
  });
  report.passed=report.cases.every(c=>c.passed)&&!report.runtimeErrors.length;fs.writeFileSync(path.join(outputDir, 'qa-landscape-gestures-results.json'),JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({passed:report.passed,cases:report.cases.length,failures:report.cases.filter(c=>!c.passed).map(c=>({name:c.name,error:c.error})),runtimeErrors:report.runtimeErrors,webkitInstalled:report.webkitInstalled}));if(!report.passed)process.exitCode=1;
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
