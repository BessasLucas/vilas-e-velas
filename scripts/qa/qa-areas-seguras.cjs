const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const assert = require('node:assert/strict');
const fs = require('node:fs');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const results = { checks: [], errors: [] };
async function safe(p, selector, insets) {
  const v=p.viewportSize();
  const r=await p.locator(selector).evaluate(e=>{const b=e.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height}});
  assert(r.x>=Math.max(8,insets.left)-1&&r.y>=Math.max(8,insets.top)-1&&r.right<=v.width-Math.max(8,insets.right)+1&&r.bottom<=v.height-Math.max(8,insets.bottom)+1,`${selector} invades safe area: ${JSON.stringify({r,v,insets})}`);
  return r;
}
async function costsFit(p){assert.equal(await p.locator('.deck-research-cost').evaluateAll(es=>es.filter(e=>{const r=e.getBoundingClientRect();return [...e.querySelectorAll('.chip')].some(c=>{const b=c.getBoundingClientRect();return b.x<r.x-1||b.right>r.right+1||b.y<r.y-1||b.bottom>r.bottom+1})}).length),0,'all research costs fit');}
(async()=>{const b=await chromium.launch({headless:true});try{
for(const [width,height] of [[568,320],[844,390]])for(const [left,right] of [[44,0],[44,44],[0,44]]){
  const insets={top:0,right,bottom:21,left};
  const p=await b.newPage({hasTouch:true,isMobile:true,viewport:{width,height}});p.on('pageerror',e=>results.errors.push(e.message));
  await p.goto((process.env.QA_BASE_URL).replace(/\/?$/, '/') + '?previa=baralho');await p.waitForFunction(()=>window.VilasEVelas?.jogo?.fase==='acoes');
  await p.evaluate(i=>{for(const [k,v]of Object.entries(i))document.documentElement.style.setProperty(`--mesa-safe-${k}`,`${v}px`)},insets);
  const controls=await p.locator('.cabine button,.map-bar button,#mao button').evaluateAll(es=>es.map(e=>({id:e.id||e.dataset.valor||e.dataset.acao,rect:e.getBoundingClientRect().toJSON()})));
  assert.equal(controls.length,14,'header, HUD, gallery, primary action and six resources are present');
  for(const {id,rect:r} of controls){
    assert(r.left>=left-1&&r.right<=width-right+1&&r.top>=-1&&r.bottom<=height-insets.bottom+1,`control ${id} invades safe area ${JSON.stringify(r)}`);
    assert(r.width>=44&&r.height>=44,`control ${id} has inadequate touch target`);
  }
  await p.locator('[data-acao="abrir-cartas"]').tap();await safe(p,'#cartas-acao',insets);await safe(p,'#cartas-voltar',insets);
  await p.locator('[data-acao="consultar-carta"][data-valor="veio"]').tap();const detail=await safe(p,'#consulta-carta',insets);await safe(p,'#consulta-voltar',insets);await safe(p,'#consulta-jogar',insets);
  await p.locator('#consulta-detalhes').tap();await p.locator('.consulta-texto').evaluate(e=>e.scrollTop=e.scrollHeight);await safe(p,'#consulta-voltar',insets);await safe(p,'#consulta-jogar',insets);
  assert.equal(await p.locator('.consulta-texto').evaluate(e=>e.scrollWidth>e.clientWidth+1),false,'detail has no horizontal overflow');
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.locator('#painel [data-acao="aba"][data-valor="pesquisa"]').tap();await safe(p,'#cartas-acao',insets);await costsFit(p);
  await p.locator('[data-acao="consultar-pesquisa"][data-valor="escudos"]').tap();await safe(p,'.consulta-custo',insets);await safe(p,'#consulta-pesquisar',insets);await safe(p,'#consulta-voltar',insets);
  if(width===568&&left===44&&right===0){await p.locator('#consulta-carta img').evaluateAll(es=>Promise.all(es.map(e=>e.decode().catch(()=>{}))));await p.screenshot({path:path.join(outputDir, 'landscape-dialog-safe-left-568.png')});}
  await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.locator('#mesa-menu').tap();await safe(p,'#mesa-configuracoes',insets);for(const s of ['#mesa-sair','#mesa-reiniciar','#mesa-configuracoes-voltar'])await safe(p,s,insets);
  await p.locator('#mesa-reiniciar').tap();await safe(p,'#mesa-confirmacao',insets);await safe(p,'#mesa-confirmacao-cancelar',insets);await safe(p,'#mesa-confirmacao-confirmar',insets);await p.keyboard.press('Escape');await p.keyboard.press('Escape');
  await p.locator('#guia').tap();await safe(p,'#manual',insets);await p.locator('#manual').evaluate(e=>e.scrollTop=e.scrollHeight);await safe(p,'#manual [data-fechar]',insets);await p.keyboard.press('Escape');
  await p.evaluate(()=>document.querySelector('#postal').click());await safe(p,'#visita',insets);await safe(p,'#fechar-vista',insets);await p.locator('#fechar-vista').tap();
  results.checks.push({viewport:{width,height},insets,detail,passed:true});console.log(`PASS ${width}×${height} safe left${left}/right${right}/bottom21: all dialogs, persistent actions, costs, no text overflow`);await p.close();
}
assert.deepEqual(results.errors,[]);
}finally{fs.writeFileSync(path.join(outputDir, 'qa-landscape-dialog-safeareas-results.json'),JSON.stringify(results,null,2));await b.close()}})().catch(e=>{console.error(e);process.exitCode=1});
