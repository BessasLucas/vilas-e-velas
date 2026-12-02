const path = require('node:path');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const R = require(path.join(process.env.GAME_REPO_ROOT || process.cwd(), 'js/regras.js'));
const Bot = require(path.join(process.env.GAME_REPO_ROOT || process.cwd(), 'js/bot.js'));
const { visao, aplicarAcao } = require(path.join(process.env.GAME_REPO_ROOT || process.cwd(), 'online/motor.cjs'));
const TYPES = ['propulsao', 'escudos', 'mercado', 'sondas'];
const checks = [], metrics = [];
const pass = name => { checks.push(name); console.log('PASS', name); };
const empty = () => Object.fromEntries(R.TODOS.map(r => [r, 0]));
function game() {
  const g = R.novoJogo({ jogadores: [{ nome: 'Você', bot: false }, { nome: 'Bento', bot: true }, { nome: 'Clara', bot: true }], semente: 120128, mapa: 'medio', enxame: false, contratos: false });
  for (let i = 0; g.fase === 'preparacao' && i < 24; i++) Bot.jogar(g);
  R.rolar(g);
  assert.equal(g.fase, 'acoes');
  g.jogadores[0].recursos = Object.fromEntries(R.TODOS.map(r => [r, 20]));
  return g;
}
function compact(g) {
  const { setores, mares, entrepostos, vertices, arestas, rng, ...e } = g;
  return { ...e, construcoes: Object.values(vertices).filter(v => v.dono !== null || v.sentinela).map(({ id, dono, nivel, sentinela }) => ({ id, dono, nivel, sentinela })), ligacoes: Object.values(arestas).filter(a => a.dono !== null).map(({ id, dono, peca, turno }) => ({ id, dono, peca, ...(turno == null ? {} : { turno }) })) };
}
function rules() {
  for (const tec of TYPES) {
    const g = game(), j = g.jogadores[0], before = j.pontos;
    j.recursos = { ...empty(), ...R.TECNOLOGIAS[tec].custo };
    assert(R.pesquisar(g, tec));
    assert.equal(j.pontos, before + 1);
    assert.deepEqual(j.recursos, empty());
    assert.deepEqual(j.tecnologias, [tec]);
    assert.equal(g.cartaJogada, false);
    assert.equal(g.fase, 'acoes');
    const frozen = JSON.stringify(j);
    assert.equal(R.pesquisar(g, tec), false);
    assert.equal(JSON.stringify(j), frozen);
    const goldGame = game(); goldGame.jogadores[0].recursos = { ...empty(), ouro: 8 };
    assert(R.pesquisar(goldGame, tec));
    assert.deepEqual(goldGame.jogadores[0].recursos, empty());
  }
  pass('All four research costs exact; +1 public point; permanent once-only ownership; no immediate choice/Develop use; 8 Ouro substitute four missing basics');
  let g = game();
  g.jogadores[0].recursos = { ...empty(), concreto: 1, minerio: 1, ouro: 3 };
  const before = JSON.stringify(g.jogadores[0]);
  assert.equal(R.pesquisar(g, 'propulsao'), false);
  assert.equal(JSON.stringify(g.jogadores[0]), before);
  g.jogadores[0].recursos.ouro = 4;
  assert(R.pesquisar(g, 'propulsao'));
  assert.deepEqual(g.jogadores[0].recursos, empty());
  for (const fase of ['rolar', 'escolher', 'pulso', 'anomalia', 'troca', 'fim']) {
    g = game(); g.fase = fase; assert.equal(R.pesquisar(g, 'mercado'), false);
  }
  pass('Gold covers only missing resources at 2:1; insufficient payment and non-action phases reject without mutation');
  g = game(); const startingPoints = g.jogadores[0].pontos;
  g.cartaJogada = true;
  for (const tec of TYPES) assert(R.pesquisar(g, tec));
  assert.equal(g.jogadores[0].pontos, startingPoints + 4);
  assert.deepEqual(R.custoLigacao(g, g.jogadores[0], 'rota'), { minerio: 1 });
  assert.deepEqual(R.custoLigacao(g, g.jogadores[0], 'nave'), { flora: 1 });
  assert.equal(R.podeSerRoubado(g.jogadores[0]), false);
  const resource = R.RECURSOS.find(r => !R.temEntreposto(g, g.jogadores[0], r));
  assert.equal(R.taxaBanco(g, g.jogadores[0], resource), 3);
  const port = g.entrepostos[0]; g.vertices[port.vertices[0]].dono = 0;
  assert.equal(R.taxaBanco(g, g.jogadores[0], port.recurso), 2);
  pass('Multiple technologies in one turn despite Develop used; Engenharia prices, Abrigos immunity, Mercado 3:1 and port 2:1 applied passively');
  g = R.novoJogo({ jogadores: [{ nome: 'Você', bot: false }, { nome: 'Rival', bot: false }], semente: 120128, mapa: 'medio' });
  g.fase = 'acoes'; g.jogadores[0].recursos = { ...empty(), cereal: 2, concreto: 2 };
  assert(R.pesquisar(g, 'sondas')); assert.equal(g.fase, 'acoes');
  g.fase = 'rolar'; g.rng = () => 0; assert(R.rolar(g));
  assert.equal(g.fase, 'escolher');
  assert.equal(R.escolherRecurso(g, 'ouro'), false);
  assert(R.escolherRecurso(g, 'cereal'));
  assert.equal(g.jogadores[0].recursos.cereal, 1); assert.equal(g.fase, 'acoes');
  g.fase = 'rolar'; let i = 0; g.rng = () => i++ ? .99 : 0; assert(R.rolar(g));
  assert.equal(g.fase, 'anomalia');
  assert.equal(g.escolhasPendentes, 0);
  pass('Batedores purchase does not choose immediately; next own zero-production non-7 roll offers exactly one basic resource, excludes Ouro and seven');
  g = game(); let server = compact(g); server.jogadores.forEach(j => j.bot = false);
  assert.throws(() => aplicarAcao(server, 1, { tipo: 'pesquisar', args: ['mercado'] }), /vez/);
  server.jogadores[0].recursos = { ...empty(), ouro: 7 };
  assert.throws(() => aplicarAcao(server, 0, { tipo: 'pesquisar', args: ['mercado'] }), /disponível/);
  server.jogadores[0].recursos.ouro = 8;
  server = aplicarAcao(server, 0, { tipo: 'pesquisar', args: ['mercado'] });
  assert.deepEqual(server.jogadores[0].recursos, empty());
  assert.throws(() => aplicarAcao(server, 0, { tipo: 'pesquisar', args: ['mercado'] }), /disponível/);
  assert.deepEqual(visao(server, 1).jogadores[0].tecnologias, ['mercado']);
  assert.equal(Object.hasOwn(visao(server, 1).jogadores[0], 'recursos'), false);
  pass('Real online server enforces turn, payment and once-only purchase; researched technology public while resource hand remains private');
}

async function browserQA() {
  const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true });
  const errors = [], consoleErrors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  const restart = async () => { await page.goto(new URL('?previa=baralho', process.env.QA_BASE_URL).href); await page.waitForFunction(() => VilasEVelas.jogo?.fase === 'acoes'); };
  const clear = async () => {
    for (const id of ['cartas-acao', 'consulta-carta']) {
      assert.equal(await page.locator('#' + id).evaluate(e => e.open), false);
      assert.equal(await page.locator('#' + id).innerText(), '');
    }
  };
  const close = async () => { if (await page.locator('#consulta-carta').evaluate(e => e.open)) await page.keyboard.press('Escape'); if (await page.locator('#cartas-acao').evaluate(e => e.open)) await page.keyboard.press('Escape'); };
  const open = async () => {
    if (await page.locator('#cartas-acao').evaluate(e => e.open)) return;
    const reopen = page.locator('#painel [data-acao="abrir-pesquisas"]');
    if (await reopen.count()) await reopen.tap();
    else await page.locator('#painel [data-acao="aba"][data-valor="pesquisa"]').tap();
  };
  const card = tec => page.locator(`#cartas-acao [data-acao="consultar-pesquisa"][data-valor="${tec}"]`);
  const consult = async tec => { await open(); await card(tec).tap(); };
  const back = async () => page.locator('#consulta-voltar').tap();
  const state = () => page.evaluate(() => JSON.stringify({ fase: VilasEVelas.jogo.fase, turno: VilasEVelas.jogo.turno, atual: VilasEVelas.jogo.atual, jogadores: VilasEVelas.jogo.jogadores, cartaJogada: VilasEVelas.jogo.cartaJogada }));
  const setResources = recursos => page.evaluate(recursos => { Object.assign(VilasEVelas.jogo.jogadores[0].recursos, recursos); VilasEVelas.atualizar(); }, recursos);
  const decode = () => page.evaluate(async () => { await Promise.all([...document.querySelectorAll('#cartas-acao img,#consulta-carta img')].map(i => i.decode())); });
  try {
    await restart();
    const baseline = await state(); await open();
    assert.deepEqual(await page.locator('#cartas-acao .deck-research').evaluateAll(es => es.map(e => e.dataset.valor)), TYPES);
    assert.match(await page.locator('#cartas-titulo').innerText(), /Pesquisa/);
    for (const tec of TYPES) {
      assert.match(await card(tec).evaluate(e => getComputedStyle(e).filter), /grayscale\(1\)/);
      const renderedCost = await card(tec).locator('.deck-research-cost .chip').evaluateAll(es => es.map(e => e.getAttribute('title')));
      const expected = Object.entries(R.TECNOLOGIAS[tec].custo).map(([r, n]) => n + ' ' + R.NOMES[r]);
      assert.deepEqual(renderedCost.sort(), expected.sort());
      await consult(tec); await decode();
      assert(!/grayscale/.test(await page.locator('#consulta-carta .deck-art').evaluate(e => getComputedStyle(e).filter)));
      assert.equal(await page.locator('#consulta-pesquisar').isDisabled(), false);
      await page.locator('#consulta-detalhes').tap();
      const details = await page.locator('.consulta-detalhes').innerText();
      assert.match(details, /ponto público/); assert.match(details, /Não consome seu Develop/);
      if (tec === 'sondas') { assert.match(details, /exceto quando sai 7/); assert.match(details, /sem Ouro/); }
      await back(); assert.equal(await page.evaluate(() => document.activeElement.dataset.valor), tec);
      assert.equal(await state(), baseline);
    }
    await close(); await clear();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.acao), 'abrir-pesquisas');
    pass('Research tab opens four grayscale cards with exact official costs; fullcolor details, all effects/conditions, no mutation and keyboard return');

    await setResources({ ...empty(), concreto: 1, minerio: 1, ouro: 3 });
    await consult('propulsao'); assert(await page.locator('#consulta-pesquisar').isDisabled());
    await page.locator('#consulta-detalhes').focus(); await page.keyboard.press('Enter');
    await setResources({ ouro: 4 });
    assert.equal(await page.locator('#consulta-pesquisar').isDisabled(), false);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'consulta-detalhes');
    assert.match(await page.locator('#consulta-estado').innerText(), /4 Ouro/);
    const points = await page.evaluate(() => VilasEVelas.jogo.jogadores[0].pontos);
    await page.locator('#consulta-pesquisar').tap(); await clear();
    assert.deepEqual(await page.evaluate(() => ({ recursos: VilasEVelas.jogo.jogadores[0].recursos, tecs: VilasEVelas.jogo.jogadores[0].tecnologias, pontos: VilasEVelas.jogo.jogadores[0].pontos, usada: VilasEVelas.jogo.cartaJogada })), { recursos: empty(), tecs: ['propulsao'], pontos: points + 1, usada: false });
    assert.equal(await page.evaluate(() => document.activeElement.dataset.acao), 'abrir-pesquisas');
    await open(); assert.equal(await card('propulsao').evaluate(e => getComputedStyle(e).filter), 'none');
    await consult('propulsao'); assert.equal(await page.locator('#consulta-pesquisar').count(), 0); await close();
    pass('Live payment eligibility/focus correct; Engenharia mixed payment consumes exact 1 Pedra+1 Barro+4 Ouro, +1 point; researched card colored and cannot repurchase');

    await setResources(Object.fromEntries(R.TODOS.map(r => [r, 20])));
    await page.evaluate(() => { VilasEVelas.jogo.cartaJogada = true; VilasEVelas.atualizar(); });
    for (const tec of ['escudos', 'mercado', 'sondas']) {
      await consult(tec); assert.equal(await page.locator('#consulta-pesquisar').isDisabled(), false);
      await page.locator('#consulta-pesquisar').tap(); await clear();
    }
    assert.deepEqual(await page.evaluate(() => ({ tecs: VilasEVelas.jogo.jogadores[0].tecnologias, fase: VilasEVelas.jogo.fase, usada: VilasEVelas.jogo.cartaJogada, pontos: VilasEVelas.jogo.jogadores[0].pontos })), { tecs: TYPES, fase: 'acoes', usada: true, pontos: points + 4 });
    pass('Three further research confirmations in same turn work after a Develop; Batedores remains in actions without granting immediate choice');

    await restart();
    await page.evaluate(() => { VilasEVelas.jogo.atual = 1; VilasEVelas.atualizar(); });
    await consult('mercado'); assert(await page.locator('#consulta-pesquisar').isDisabled());
    assert.match(await page.locator('#consulta-estado').innerText(), /sua vez/);
    await page.evaluate(() => { VilasEVelas.jogo.atual = 0; VilasEVelas.jogo.fase = 'escolher'; VilasEVelas.atualizar(); });
    assert(await page.locator('#consulta-pesquisar').isDisabled());
    await page.evaluate(() => { VilasEVelas.jogo.fase = 'acoes'; VilasEVelas.atualizar(); });
    assert.equal(await page.locator('#consulta-pesquisar').isDisabled(), false); await close();
    pass('Research remains inspectable out of turn/choice phase; confirmation enabled only on own action phase');

    await restart();
    let server = compact(game()); server.jogadores.forEach(j => j.bot = false);
    server.jogadores[0].recursos = { ...empty(), concreto: 1, minerio: 1, ouro: 4 };
    const startingServerPoints = server.jogadores[0].pontos;
    await page.exposeFunction('__qaResearchSubmit', action => { server = aplicarAcao(server, 0, action); return visao(server, 0); });
    await page.evaluate(data => {
      VilasEVelas.aplicarOnline(data, 0, 'qa-research');
      SalasOnline.enviarAcao = async action => { const next = await window.__qaResearchSubmit(action); VilasEVelas.aplicarOnline(next, 0, 'qa-research'); return true; };
    }, visao(server, 0));
    await consult('propulsao'); await page.locator('#consulta-pesquisar').tap();
    await page.waitForFunction(() => VilasEVelas.jogo.jogadores[0].tecnologias.includes('propulsao'));
    await clear();
    assert.deepEqual(server.jogadores[0].recursos, empty());
    assert.equal(server.jogadores[0].pontos, startingServerPoints + 1);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.acao), 'abrir-pesquisas');
    await consult('mercado'); assert(await page.locator('#consulta-pesquisar').isDisabled());
    await page.evaluate(data => VilasEVelas.aplicarOnline(data, 1, 'qa-research'), visao(server, 1));
    await clear();
    assert.equal(await page.evaluate(() => Object.hasOwn(VilasEVelas.jogo.jogadores[0], 'recursos')), false);
    pass('Online research invokes real server payment/point rules, restores focus after confirmation, and clears private eligibility/cost details on seat switch');

    await restart();
    await page.setViewportSize({ width: 320, height: 568 });
    const portrait = compact(game());
    portrait.jogadores.forEach(j => j.bot = false);
    portrait.enxame = { passo: 2, ataques: 0, dado: 'ciencia', ultimo: null };
    const portraitSnapshot = () => page.evaluate(data => VilasEVelas.aplicarOnline(data, 0, 'qa-research-portrait'), visao(portrait, 0));
    await portraitSnapshot();
    await consult('sondas');
    await page.locator('#consulta-detalhes').tap();
    await page.locator('#consulta-detalhes').focus();
    const consultation = page.locator('#consulta-carta');
    const readPosition = () => consultation.evaluate(e => ({
      top:e.scrollTop,max:e.scrollHeight-e.clientHeight,details:e.querySelector('details').open,focus:document.activeElement.id
    }));
    await consultation.evaluate(e => e.scrollTop = e.scrollHeight);
    const beforeUpdate = await readPosition();
    assert(beforeUpdate.top>0,'portrait reading check must exercise external overflow');
    const oldArticle = await consultation.locator('article').elementHandle();
    portrait.jogadores[0].recursos = empty();
    await portraitSnapshot();
    assert(await page.locator('#consulta-pesquisar').isDisabled());
    assert.equal(await oldArticle.evaluate(e => e.isConnected),false,'snapshot must replace consultation content');
    const afterUpdate = await readPosition();
    assert.equal(afterUpdate.focus,beforeUpdate.focus);
    assert(afterUpdate.details);
    assert(Math.abs(afterUpdate.top - Math.min(beforeUpdate.top, afterUpdate.max)) <= 2);
    pass('Online portrait snapshot replaces the research article and preserves external scroll, Details and focus');

    await restart();
    await page.evaluate(() => { VilasEVelas.jogo.jogadores[1].bot = false; VilasEVelas.atualizar(); });
    await page.locator('[data-acao="revelar"]').tap(); await consult('sondas');
    await page.evaluate(() => { Regras.encerrarTurno(VilasEVelas.jogo); VilasEVelas.atualizar(); });
    await clear(); pass('Hotseat handoff clears both research dialogs');

    await restart();
    for (const [w, h] of [[360, 800], [390, 844], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h }); await open(); await decode();
      const m = await page.evaluate(() => ({ w: innerWidth, pageWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('#cartas-acao .deck-research')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.dataset.valor), small: [...document.querySelectorAll('#cartas-acao button')].filter(e => e.offsetWidth < 44 || e.offsetHeight < 44).map(e => e.textContent) }));
      assert.equal(m.w, m.pageWidth); assert.deepEqual(m.clipped, []); assert.deepEqual(m.small, []);
      await consult('sondas'); await decode(); await page.locator('#consulta-detalhes').tap();
      assert.equal(await page.locator('#consulta-carta').evaluate(e => e.scrollWidth > e.clientWidth), false);
      await back(); await close(); metrics.push({ w, h, ...m });
    }
    assert.deepEqual(errors, []); assert.deepEqual(consoleErrors, []);
    pass('Six viewports: no card clipping/page overflow, complete Batedores details reachable, 44px targets, no browser errors');
  } finally { await browser.close(); }
}

(async () => {
  rules();
  if (!process.argv.includes('--rules-only')) await browserQA();
  fs.writeFileSync(path.join(outputDir, 'qa-research-results.json'), JSON.stringify({ checks, metrics }, null, 2));
})().catch(error => { console.error(error); process.exitCode = 1; });
