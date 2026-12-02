const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const base=process.env.QA_BASE_URL || 'http://127.0.0.1:8125/';
const report={base,browser:'Chromium with touch',backend:'original Node/SQLite local, no intercepted API requests',checks:[],errors:[]};
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  const contexts=await Promise.all([{width:844,height:390},{width:390,height:844}].map(viewport=>browser.newContext({hasTouch:true,viewport})));
  const pages=await Promise.all(contexts.map(c=>c.newPage()));
  for(const p of pages)p.on('pageerror',e=>report.errors.push(e.message));
  await pages[0].goto(base);await pages[0].locator('#jogar-online').tap();
  await pages[0].locator('#sala-nome').fill('MarianaPereira');
  await pages[0].locator('#sala-mapa').selectOption('pequeno');
  await pages[0].locator('#sala-confirmar').tap();
  await pages[0].waitForFunction(()=>document.querySelector('#sala-codigo').textContent.length===7);
  const code=await pages[0].locator('#sala-codigo').textContent();
  await pages[1].goto(base+'?sala='+code);await pages[1].locator('#sala-nome').fill('Bento');await pages[1].locator('#sala-confirmar').tap();
  await pages[0].locator('#sala-iniciar').waitFor({state:'visible'});
  await pages[0].waitForFunction(()=>!document.querySelector('#sala-iniciar').disabled);
  await pages[0].locator('#sala-iniciar').tap();
  await Promise.all(pages.map(p=>p.waitForFunction(()=>VilasEVelas.online&&VilasEVelas.jogo?.fase==='preparacao')));
  report.checks.push('Two independent browser contexts create/join/start a real local room through UI');
  const privacy=async()=>{
   for(let i=0;i<pages.length;i++){
    const projection=await pages[i].evaluate(()=>{const g=VilasEVelas.jogo;return {hasDeck:Object.hasOwn(g,'baralho'),hasRng:Object.hasOwn(g,'rng'),players:g.jogadores.map(j=>({resources:Object.hasOwn(j,'recursos'),cards:Object.hasOwn(j,'cartas'),privatePoints:Object.hasOwn(j,'pontosTotais')}))};});
    assert(!projection.hasDeck&&!projection.hasRng);
    projection.players.forEach((j,n)=>assert.deepEqual(j,{resources:n===i,cards:n===i,privatePoints:n===i}));
   }
  };
  await privacy();
  // Legal setup commands travel through the actual front-end room client and original backend.
  for(const seat of [0,1,1,0]){
   const p=pages[seat];
   await p.waitForFunction(s=>VilasEVelas.jogo?.fase==='preparacao'&&VilasEVelas.jogo.atual===s&&VilasEVelas.jogo.etapa==='posto',seat);
   await p.evaluate(async()=>{const v=Regras.verticesIniciais(VilasEVelas.jogo)[0];await SalasOnline.enviarAcao({tipo:'colocarPostoInicial',args:[v.id]});});
   await p.waitForFunction(()=>VilasEVelas.jogo.etapa!=='posto');
   await p.evaluate(async()=>{const a=Regras.arestasIniciais(VilasEVelas.jogo,'rota')[0];await SalasOnline.enviarAcao({tipo:'colocarRotaInicial',args:[a.id,'rota']});});
  }
  await Promise.all(pages.map(p=>p.waitForFunction(()=>VilasEVelas.jogo?.fase==='rolar')));
  await privacy();report.checks.push('Legal foundation synchronizes both seats, private hands remain isolated');
  await pages[0].locator('#mao [data-acao="rolar"]').tap();
  await pages[0].waitForFunction(()=>VilasEVelas.jogo.fase!=='rolar');
  if(await pages[0].evaluate(()=>VilasEVelas.jogo.fase==='anomalia')){
   await pages[0].evaluate(async()=>{const g=VilasEVelas.jogo;await SalasOnline.enviarAcao({tipo:'moverTempestade',args:[g.setores.find(s=>s.id!==g.anomalia).id]});});
  }
  if(await pages[0].evaluate(()=>VilasEVelas.jogo.fase==='roubar')){
   await pages[0].evaluate(async()=>{await SalasOnline.enviarAcao({tipo:'roubar',args:[VilasEVelas.jogo.alvosRoubo[0]]});});
  }
  await pages[0].waitForFunction(()=>VilasEVelas.jogo.fase==='acoes');
  await pages[0].locator('#mao [data-acao="encerrar"]').tap();
  await Promise.all(pages.map(p=>p.waitForFunction(()=>VilasEVelas.jogo?.turno===2&&VilasEVelas.jogo.atual===1)));
  report.checks.push('Real roll/end-turn UI actions synchronize the other screen');
  for(const p of pages){
   assert.equal(await p.locator('#mesa-menu').getAttribute('aria-label'),'Sair');
   const geometry=await p.evaluate(()=>({w:innerWidth,h:innerHeight,sw:document.documentElement.scrollWidth,sh:document.documentElement.scrollHeight}));
   assert(geometry.sw<=geometry.w&&geometry.sh<=geometry.h);
  }
  await pages[0].locator('#mao [data-acao="abrir-cartas"]').tap();
  await pages[0].locator('[data-acao="consultar-carta"][data-valor="reliquia"]').tap();
  assert.equal(await pages[0].locator('#consulta-jogar').count(),0);
  await pages[0].locator('#consulta-voltar').tap();await pages[0].locator('#cartas-voltar').tap();
  await pages[0].locator('#mesa-menu').tap();await pages[0].locator('#mesa-confirmacao-cancelar').tap();
  assert(await pages[0].evaluate(()=>VilasEVelas.online));
  await pages[0].locator('#mesa-menu').tap();await pages[0].locator('#mesa-confirmacao-confirmar').tap();
  await pages[0].waitForFunction(()=>!VilasEVelas.jogo);
  assert.equal(await pages[0].locator('#mao').textContent(),'');
  assert.equal(await pages[0].locator('#consulta-carta').textContent(),'');
  assert.equal(await pages[0].locator('dialog[open]').count(),0);
  assert(await pages[1].evaluate(()=>VilasEVelas.online&&VilasEVelas.jogo.turno===2));
  await pages[0].locator('#jogar-online').tap();await pages[0].locator('#sala-retomar').tap();
  await pages[0].waitForFunction(()=>VilasEVelas.online&&VilasEVelas.jogo?.turno===2);
  await privacy();
  report.checks.push('Online exit cancellation/confirmation cleans dialogs, preserves other seat and resumes same room');
  assert.deepEqual(report.errors,[]);report.passed=true;
 }catch(e){report.passed=false;report.error=e.stack;process.exitCode=1;}
 finally {await browser.close();const out=process.env.QA_OUTPUT_DIR||'.qa-responsivo';fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'qa-online-real.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));}
})();
