const path = require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const fs = require('node:fs');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const checks = [];
const assert=require('node:assert/strict');
const {criarPartida,visao}=require(path.join(process.env.GAME_REPO_ROOT || process.cwd(), 'online/motor.cjs'));
const url=new URL(process.env.QA_BASE_URL).href;
const saveKey='vivelas.expedicao.partida.v1',menuKey='vivelas.expedicao.menu.v1';

(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:568,height:320},hasTouch:true,isMobile:true});
 const errors=[];
 const pass = name => { checks.push(name); console.log('PASS', name); };
 page.on('pageerror',e=>errors.push(e.message));
 const game=()=>page.evaluate(()=>{const g=VilasEVelas.jogo;return g&&{seed:g.semente,map:g.formato,bando:!!g.enxame,contratos:!!g.contratos,players:g.jogadores.map(j=>({name:j.nome,bot:j.bot})),fase:g.fase,turno:g.turno,recursos:g.jogadores.map(j=>j.recursos),cartas:g.jogadores.map(j=>j.cartas),tecnologias:g.jogadores.map(j=>j.tecnologias)};});
 const closeSettings=async()=>{if(await page.locator('#mesa-configuracoes').evaluate(e=>e.open))await page.locator('#mesa-configuracoes-voltar').tap();};
 const assertExit=async()=>{
  await page.waitForFunction(()=>!VilasEVelas.jogo&&!document.querySelector('#inicio').classList.contains('oculto'));
  for(const id of ['cartas-acao','consulta-carta','mesa-configuracoes','mesa-confirmacao'])assert(!(await page.locator('#'+id).evaluate(e=>e.open)),id+' remains open');
  assert.equal(await page.locator('#mao').textContent(),'');assert.equal(await page.locator('#painel').textContent(),'');
 };
 try{
  await page.goto(url);
  await page.locator('#ajustes').tap();
  await page.getByLabel('Nome do jogador 1',{exact:true}).fill('Marta');
  await page.getByLabel('Nome do jogador 2',{exact:true}).fill('Tomas');
  await page.getByLabel('Tipo do jogador 3',{exact:true}).selectOption('fora');
  await page.locator('#config-mapa').selectOption('pequeno');
  await page.locator('#config-enxame').check();await page.locator('#config-contratos').check();
  await page.locator('#pronto-config').tap();await page.locator('#comecar').tap();
  await page.evaluate(()=>{
   const g=VilasEVelas.jogo;while(g.fase==='preparacao')Bot.jogar(g);
   g.fase='acoes';g.jogadores[0].recursos.cereal=8;g.jogadores[0].cartas=[{tipo:'veio',turno:0}];
   VilasEVelas.atualizar();
  });
  const baseline=await game();await page.reload();await page.waitForFunction(()=>VilasEVelas.jogo?.fase==='acoes');assert.deepEqual(await game(),baseline);
  for(const [width,height]of[[360,800],[390,844],[768,1024],[1024,768],[1366,768],[1920,1080]]){
   await page.setViewportSize({width,height});
   const layout=await page.evaluate(()=>({vw:innerWidth,scroll:document.documentElement.scrollWidth,header:document.querySelector('.cabine').getBoundingClientRect().toJSON(),buttons:[...document.querySelectorAll('.cabine button')].filter(e=>e.getClientRects().length).map(e=>({id:e.id,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,left:e.getBoundingClientRect().left,right:e.getBoundingClientRect().right}))}));
   assert(layout.scroll<=layout.vw+1,`page overflow at ${width}`);
   assert.deepEqual(layout.buttons.map(b=>b.id),['guia','audio','mesa-menu']);
   for(const b of layout.buttons){assert(b.w>=44&&b.h>=44);assert(b.left>=0&&b.right<=width+1);}
  }
  pass('clean header controls, >=44px targets and no page overflow at six sizes');
  await page.setViewportSize({width:568,height:320});
  await page.locator('#mesa-menu').tap();assert(await page.locator('#mesa-configuracoes').evaluate(e=>e.open));
  await page.locator('#mesa-reiniciar').tap();assert(await page.locator('#mesa-confirmacao').evaluate(e=>e.open));
  await page.locator('#mesa-confirmacao-cancelar').tap();assert.deepEqual(await game(),baseline);await closeSettings();
  await page.locator('#mesa-menu').tap();await page.locator('#mesa-reiniciar').tap();await page.keyboard.press('Escape');assert.deepEqual(await game(),baseline);await closeSettings();
  await page.locator('#mesa-menu').tap();await page.locator('#mesa-reiniciar').tap();await page.locator('#mesa-confirmacao-confirmar').tap();
  const fresh=await game();
  for(const key of ['seed','map','bando','contratos','players'])assert.deepEqual(fresh[key],baseline[key],key);
  assert.equal(fresh.fase,'preparacao');assert.equal(fresh.turno,0);
  assert(fresh.recursos.every(r=>Object.values(r).every(n=>n===0)));assert(fresh.cartas.every(c=>c.length===0));assert(fresh.tecnologias.every(t=>t.length===0));
  pass('restart cancel/Escape no mutation; confirm resets progress while retaining resumed players/map/seed/modules');
  await page.locator('#mesa-menu').tap();await page.locator('#mesa-sair').tap();await assertExit();
  const offlineSave=await page.evaluate(k=>localStorage.getItem(k),saveKey);assert(offlineSave);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),menuKey),'1');
  await page.reload();assert.equal(await game(),null);await page.locator('#continuar').tap();assert.deepEqual(await game(),fresh);
  await page.locator('#mesa-menu').tap();await page.locator('#mesa-sair').tap();await assertExit();
  pass('offline exit cleans private DOM, preserves save, remains at initial after reload and resumes same game');
  await page.goto(new URL('?previa=baralho',url).href);
  await page.waitForFunction(()=>VilasEVelas.jogo?.jogadores[0].cartas.length===7);
  await page.locator('#mao [data-acao="abrir-cartas"]').tap();
  await page.locator('#cartas-acao [data-acao="consultar-carta"][data-valor="veio"]').tap();
  await page.locator('#consulta-jogar').tap();
  await page.waitForFunction(()=>VilasEVelas.jogo.cartaJogada);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),saveKey),offlineSave);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),menuKey),'1');
  await page.goto(url);await assertExit();
  pass('preview query and a confirmed Develop leave the regular game save and menu marker intact');

  const codigo='QA23456',token='qa-menu-seat-token';
  const compact=criarPartida([{nome:'Marta'},{nome:'Rival'}],'pequeno');compact.fase='acoes';compact.turno=2;compact.jogadores[0].recursos.cereal=7;compact.jogadores[0].cartas=[{tipo:'veio',turno:0}];
  const snapshot=()=>({codigo,token,status:'jogando',jogo:visao(compact,0),assento:0,anfitriao:true,revisao:1,jogadores:[{nome:'Marta'},{nome:'Rival'}]});
  let polls=0,holdNext=true,held;
  await page.route('**/api/salas**',async route=>{
   if(route.request().method()==='POST'){await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(snapshot())});return;}
   polls++;
   if(holdNext){holdNext=false;held=route;return;}
   await route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(snapshot())});
  });
  await page.locator('#jogar-online').tap();await page.locator('#sala-nome').fill('Marta');await page.locator('#sala-confirmar').tap();
  await page.waitForFunction(()=>VilasEVelas.online===true);
  assert.equal(await page.locator('#mesa-menu').getAttribute('aria-label'),'Sair');
  const credential=await page.evaluate(k=>localStorage.getItem(k),'vivelas-salas-v1:'+codigo);assert.equal(credential,token);
  const onlineBefore=await game();
  await page.locator('#mesa-menu').tap();assert(await page.locator('#mesa-confirmacao').evaluate(e=>e.open));assert(!(await page.locator('#mesa-configuracoes').evaluate(e=>e.open)));
  await page.locator('#mesa-confirmacao-cancelar').tap();assert.deepEqual(await game(),onlineBefore);
  await page.locator('#mesa-menu').tap();await page.keyboard.press('Escape');assert.deepEqual(await game(),onlineBefore);
  for(let n=0;!held&&n<30;n++)await new Promise(r=>setTimeout(r,100));assert(held,'poll did not start');
  await page.locator('#mesa-menu').tap();await page.locator('#mesa-confirmacao-confirmar').tap();await assertExit();
  assert(!new URL(page.url()).searchParams.has('sala'));
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),'vivelas-salas-v1:'+codigo),credential);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),saveKey),offlineSave);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),menuKey),'1');
  const countAtExit=polls;await held.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...snapshot(),revisao:2})});
  await new Promise(r=>setTimeout(r,2000));assert.equal(await game(),null);assert.equal(polls,countAtExit);
  await page.reload();assert.equal(await game(),null);
  pass('online cancel/Escape, exit cleans private DOM/query, keeps credentials/offline save, stops polling and ignores late response');
  await page.locator('#jogar-online').tap();assert(await page.locator('#sala-retomar').isVisible());await page.locator('#sala-retomar').tap();await page.waitForFunction(()=>VilasEVelas.online===true);
  assert.deepEqual(await game(),onlineBefore);
  pass('retained credential resumes the same online seat');
  assert.deepEqual(errors,[]);pass('zero browser runtime errors');
 }finally{
  fs.writeFileSync(path.join(outputDir, 'qa-session-menus-results.json'), JSON.stringify({checks, errors}, null, 2)+'\n');
  await browser.close();
 }
})().catch(e=>{console.error(e);process.exitCode=1;});
