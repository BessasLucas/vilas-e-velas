const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const sizes = [[568,320],[667,375],[740,360],[844,390],[915,412]];
const report = {checks:[],metrics:[],errors:[]};
const pass = text => {report.checks.push(text);console.log('PASS',text)};
const base = (process.env.QA_BASE_URL).replace(/\/?$/, '/') + '?previa=baralho';
async function start(p){await p.goto(base);await p.waitForFunction(()=>window.VilasEVelas?.jogo?.fase==='acoes');}
async function box(p,selector){return p.locator(selector).evaluate(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,right:r.right,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight,scrollWidth:e.scrollWidth,clientWidth:e.clientWidth}})}
async function onScreen(p,selector){const r=await box(p,selector),v=p.viewportSize();assert(r.x>=-1&&r.y>=-1&&r.right<=v.width+1&&r.bottom<=v.height+1,`${selector} outside viewport: ${JSON.stringify(r)}`);return r;}
async function touch(p,selector){for(const r of await p.locator(selector).evaluateAll(es=>es.filter(e=>e.getClientRects().length).map(e=>({id:e.id||e.textContent.trim(),w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))))assert(r.w>=43.9&&r.h>=43.9,`small target: ${JSON.stringify(r)}`)}
async function loaded(p,selector){await p.locator(selector).evaluateAll(es=>Promise.all(es.map(e=>e.decode().catch(()=>{}))));}
(async()=>{
const browser=await chromium.launch({headless:true});
try{
for(const [width,height] of sizes){
  const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width,height}});p.on('pageerror',e=>report.errors.push(e.message));await start(p);
  await p.locator('[data-acao="abrir-cartas"]').tap();
  await onScreen(p,'#cartas-acao');await onScreen(p,'#cartas-voltar');await touch(p,'#cartas-acao button');
  assert.equal(await p.locator('.deck-action').count(),6);
  const list=await box(p,'.deck-action-list');assert(list.scrollWidth<=list.clientWidth+1);
  await p.locator('.deck-action-list').evaluate(e=>e.scrollTop=e.scrollHeight);
  await p.locator('[data-acao="consultar-carta"][data-valor="veio"]').tap();
  const galleryScroll=await p.locator('.deck-action-list').evaluate(e=>e.scrollTop);
  assert(await p.locator('#consulta-jogar').isEnabled());await onScreen(p,'#consulta-carta');await onScreen(p,'#consulta-voltar');await onScreen(p,'#consulta-jogar');
  const art=await box(p,'.consulta-pintura'),text=await box(p,'.consulta-texto');assert(art.right<text.x,'art should sit left of text');
  await p.locator('#consulta-detalhes').focus();await p.keyboard.press('Enter');
  await p.locator('.consulta-texto').evaluate(e=>e.scrollTop=e.scrollHeight);
  const scroll=await p.locator('.consulta-texto').evaluate(e=>e.scrollTop);
  await onScreen(p,'#consulta-voltar');await onScreen(p,'#consulta-jogar');await touch(p,'#consulta-carta button,#consulta-carta summary');
  if(width===568){await loaded(p,'#consulta-carta img');await p.screenshot({path:path.join(outputDir, 'landscape-dialog-detail-568.png')});}
  await p.evaluate(()=>{VilasEVelas.jogo.cartaJogada=true;VilasEVelas.atualizar()});
  assert(await p.locator('#consulta-jogar').isDisabled());assert(await p.locator('.consulta-detalhes').evaluate(e=>e.open));assert.equal(await p.evaluate(()=>document.activeElement.id),'consulta-detalhes');
  const afterScroll=await p.locator('.consulta-texto').evaluate(e=>e.scrollTop);
  assert(afterScroll>=Math.min(scroll,await p.locator('.consulta-texto').evaluate(e=>e.scrollHeight-e.clientHeight))-1,'text scroll preserved after state update');
  await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>document.activeElement.dataset.valor),'veio');
  assert.equal(await p.locator('.deck-action-list').evaluate(e=>e.scrollTop),galleryScroll);
  await p.locator('[data-acao="consultar-carta"][data-valor="reliquia"]').tap();assert.equal(await p.locator('#consulta-jogar').count(),0);await onScreen(p,'#consulta-voltar');await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  assert.equal(await p.evaluate(()=>document.activeElement.dataset.acao),'abrir-cartas');
  await p.locator('[data-acao="consultar-recurso"][data-valor="ouro"]').tap();await onScreen(p,'#consulta-voltar');await p.keyboard.press('Escape');
  await p.locator('#painel [data-acao="aba"][data-valor="pesquisa"]').tap();assert.equal(await p.locator('.deck-research').count(),4);await onScreen(p,'#cartas-voltar');
  const clippedCosts=await p.locator('.deck-research-cost').evaluateAll(es=>es.filter(e=>{const r=e.getBoundingClientRect();return [...e.querySelectorAll('.chip')].some(c=>{const b=c.getBoundingClientRect();return b.x<r.x-1||b.right>r.right+1||b.y<r.y-1||b.bottom>r.bottom+1})}).length);assert.equal(clippedCosts,0,'research cost chips fit their row');
  if(width===568){await loaded(p,'#cartas-acao img');await p.screenshot({path:path.join(outputDir, 'landscape-dialog-gallery-568.png')});}
  await p.locator('[data-acao="consultar-pesquisa"][data-valor="sondas"]').tap();await onScreen(p,'.consulta-custo');await onScreen(p,'#consulta-pesquisar');
  await p.locator('#consulta-detalhes').tap();await p.locator('.consulta-texto').evaluate(e=>e.scrollTop=e.scrollHeight);await onScreen(p,'#consulta-voltar');await onScreen(p,'#consulta-pesquisar');
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.locator('#mesa-menu').tap();await onScreen(p,'#mesa-configuracoes');await touch(p,'#mesa-configuracoes button');
  for(const s of ['#mesa-sair','#mesa-reiniciar','#mesa-configuracoes-voltar'])await onScreen(p,s);
  if(width===568)await p.screenshot({path:path.join(outputDir, 'landscape-dialog-settings-568.png')});
  await p.locator('#mesa-reiniciar').tap();await onScreen(p,'#mesa-confirmacao');await onScreen(p,'#mesa-confirmacao-confirmar');await onScreen(p,'#mesa-confirmacao-cancelar');await touch(p,'#mesa-confirmacao button');await p.keyboard.press('Escape');assert.equal(await p.evaluate(()=>document.activeElement.id),'mesa-reiniciar');await p.keyboard.press('Escape');
  await p.locator('#guia').tap();await onScreen(p,'#manual');await p.locator('#manual').evaluate(e=>e.scrollTop=e.scrollHeight);await onScreen(p,'#manual [data-fechar]');await touch(p,'#manual [data-fechar]');await p.keyboard.press('Escape');
  await p.evaluate(()=>document.querySelector('#postal').click());
  assert(await p.locator('#visita').evaluate(e=>e.open));await onScreen(p,'#visita');await onScreen(p,'#fechar-vista');await touch(p,'#visita button');
  const vt=await box(p,'.vista-topo'),vb=await box(p,'.vista-base');assert(vb.y>=vt.bottom-1,'visit content does not overlap return control');await p.locator('#fechar-vista').tap();
  report.metrics.push({width,height,gallery:list,art,text,detailScroll:scroll,detailScrollAfterUpdate:afterScroll});pass(`${width}×${height}: gallery, detail, costs, passive, resource, internal scroll/focus, settings, confirmations, Guia`);await p.close();
}
const portrait=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});portrait.on('pageerror',e=>report.errors.push(e.message));await start(portrait);await portrait.locator('[data-acao="abrir-cartas"]').tap();await portrait.locator('[data-acao="consultar-carta"][data-valor="veio"]').tap();const ar=await box(portrait,'.consulta-pintura'),tx=await box(portrait,'.consulta-texto');assert(ar.bottom<=tx.y+1,'portrait art remains above text');assert((await box(portrait,'#consulta-carta')).width<=318);pass('390×844 portrait remains unchanged');
await portrait.setViewportSize({width:844,height:390});assert((await box(portrait,'.consulta-pintura')).right<(await box(portrait,'.consulta-texto')).x);await onScreen(portrait,'#consulta-voltar');await onScreen(portrait,'#consulta-jogar');await portrait.setViewportSize({width:390,height:844});assert((await box(portrait,'.consulta-pintura')).bottom<=(await box(portrait,'.consulta-texto')).y+1);await portrait.keyboard.press('Escape');await portrait.keyboard.press('Escape');assert.equal(await portrait.evaluate(()=>document.activeElement.dataset.acao),'abrir-cartas');pass('An open card rotates portrait → landscape → portrait and returns focus to the hand');await portrait.close();
assert.deepEqual(report.errors,[]);pass('No JavaScript errors');
}finally{fs.writeFileSync(path.join(outputDir, 'qa-landscape-dialogs-results.json'),JSON.stringify(report,null,2));await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
