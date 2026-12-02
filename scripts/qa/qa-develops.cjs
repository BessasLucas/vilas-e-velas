const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE_PATH || require.resolve('playwright', {paths:[process.cwd(),__dirname]}));
const assert = require('node:assert/strict');
const fs = require('node:fs');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, { recursive: true });
const { visao, aplicarAcao } = require(path.join(process.env.GAME_REPO_ROOT || process.cwd(), 'online/motor.cjs'));
const TYPES = ['pulso', 'desvio', 'contrabando', 'veio', 'fantasma', 'reliquia'];
const previewURL = new URL('?previa=baralho', process.env.QA_BASE_URL).href;

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true });
  const errors = [], consoleErrors = [], checks = [], metrics = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
  const pass = name => { checks.push(name); console.log('PASS', name); };
  const open = async () => {
    if (!await page.locator('#cartas-acao').evaluate(e => e.open)) await page.locator('#mao [data-acao="abrir-cartas"]').tap();
  };
  const card = type => page.locator(`#cartas-acao [data-acao="consultar-carta"][data-valor="${type}"]`);
  const consult = async type => { await open(); await card(type).tap(); };
  const back = async () => { await page.locator('#consulta-voltar').tap(); };
  const close = async () => { if (await page.locator('#consulta-carta').evaluate(e => e.open)) await page.keyboard.press('Escape'); if (await page.locator('#cartas-acao').evaluate(e => e.open)) await page.keyboard.press('Escape'); };
  const clear = async () => {
    for (const id of ['cartas-acao', 'consulta-carta']) {
      assert.equal(await page.locator('#' + id).evaluate(e => e.open), false);
      assert.equal(await page.locator('#' + id).innerText(), '');
    }
  };
  const state = () => page.evaluate(() => JSON.stringify({ fase: VilasEVelas.jogo.fase, atual: VilasEVelas.jogo.atual, turno: VilasEVelas.jogo.turno, jogadores: VilasEVelas.jogo.jogadores, usada: VilasEVelas.jogo.cartaJogada }));
  const restart = async () => { await page.goto(previewURL); await page.waitForFunction(() => VilasEVelas.jogo?.fase === 'acoes'); };
  const setHand = async cards => page.evaluate(cards => {
    const g = VilasEVelas.jogo;
    g.jogadores[0].cartas = cards.map(c => ({ tipo: c.tipo, turno: c.new ? g.turno : 0 }));
    g.cartaJogada = false;
    g.atual = 0;
    g.fase = 'acoes';
    VilasEVelas.atualizar();
  }, cards);
  const six = async () => {
    assert.deepEqual(await page.locator('#cartas-acao [data-acao="consultar-carta"]').evaluateAll(es => es.map(e => e.dataset.valor)), TYPES);
    assert.match(await page.locator('#cartas-titulo').innerText(), /Develops/);
  };
  const quantity = async type => {
    const value = await card(type).evaluate(e => {
      const count = e.querySelector('.deck-action-count, .deck-quantity, .deck-card-count, .deck-count');
      return count?.textContent.trim() ?? e.getAttribute('aria-label');
    });
    const match = value.match(/(?:^|\D)(\d+)\s*(?:cópias?|cartas?|unidades?)?/);
    assert(match, 'No readable count for ' + type + ': ' + value);
    return Number(match[1]);
  };
  const gray = async type => card(type).evaluate(e => [getComputedStyle(e).filter, getComputedStyle(e.querySelector('img')).filter].join(' '));
  try {
    await restart();
    assert.equal(await page.locator('#mao .deck-action').count(), 0);
    await open(); await six();
    assert.equal(await quantity('veio'), 2);
    const previewBaseline = await state();
    await consult('veio');
    assert.equal(await page.locator('#consulta-jogar').isDisabled(), false);
    await page.locator('.consulta-detalhes summary').tap();
    await page.evaluate(() => VilasEVelas.atualizar());
    assert(await page.locator('.consulta-detalhes').evaluate(e => e.open));
    await back();
    assert.equal(await page.evaluate(() => document.activeElement.dataset.valor), 'veio');
    assert.equal(await state(), previewBaseline);
    await close(); await clear();
    pass('Six stable Develops types; duplicate Pepita count; consulting leaves state untouched; details and return focus persist');

    await setHand([]); await open(); await six();
    for (const type of TYPES) {
      assert.equal(await quantity(type), 0);
      assert.match(await gray(type), /grayscale\(1\)/);
      const before = await state();
      await consult(type);
      assert(!/grayscale\(1\)/.test(await page.locator('#consulta-carta .deck-art').evaluate(e => getComputedStyle(e).filter)));
      assert((await page.locator('.consulta-efeito').innerText()).length > 10);
      if (type === 'reliquia') assert.equal(await page.locator('#consulta-jogar').count(), 0);
      else if (await page.locator('#consulta-jogar').count()) assert(await page.locator('#consulta-jogar').isDisabled());
      await back();
      assert.equal(await state(), before);
      assert.equal(await page.evaluate(() => document.activeElement.dataset.valor), type);
    }
    pass('Empty hand still displays all six zero-count grayscale types; every type inspectable in color without mutation or activation');

    await close();
    await setHand([{ tipo: 'veio', new: true }, { tipo: 'reliquia' }]);
    await open(); await six();
    for (const type of TYPES) assert.equal(await quantity(type), ['veio', 'reliquia'].includes(type) ? 1 : 0);
    await consult('veio'); assert(await page.locator('#consulta-jogar').isDisabled()); await back();
    await consult('reliquia'); assert.equal(await page.locator('#consulta-jogar').count(), 0); await back();
    pass('Partial hand quantities and newly purchased/passive availability remain correct');

    await close();
    await setHand([{ tipo: 'veio', new: true }, { tipo: 'reliquia' }, { tipo: 'veio' }]);
    await consult('veio'); assert.equal(await page.locator('#consulta-jogar').isDisabled(), false);
    const beforeGold = await page.evaluate(() => VilasEVelas.jogo.jogadores[0].recursos.ouro);
    await page.locator('#consulta-jogar').tap(); await clear();
    assert.deepEqual(await page.evaluate(() => ({ ouro: VilasEVelas.jogo.jogadores[0].recursos.ouro, cartas: VilasEVelas.jogo.jogadores[0].cartas, turno: VilasEVelas.jogo.turno })),
      { ouro: beforeGold + 4, cartas: [{ tipo: 'veio', turno: 1 }, { tipo: 'reliquia', turno: 0 }], turno: 1 });
    pass('Old + new duplicate Pepita plays eligible older copy, grants exactly 4 Ouro and retains the new copy');

    await setHand([{ tipo: 'reliquia' }, { tipo: 'veio' }, { tipo: 'veio', new: true }]);
    await consult('veio');
    await page.evaluate(() => { VilasEVelas.jogo.jogadores[0].cartas.unshift({ tipo: 'desvio', turno: 0 }); VilasEVelas.atualizar(); });
    if (!await page.locator('#consulta-carta').evaluate(e => e.open)) await consult('veio');
    assert.equal(await page.locator('#consulta-titulo').innerText(), 'Pepita');
    assert.equal(await page.locator('#consulta-jogar').isDisabled(), false);
    const shiftGold = await page.evaluate(() => VilasEVelas.jogo.jogadores[0].recursos.ouro);
    await page.locator('#consulta-jogar').tap(); await clear();
    assert.deepEqual(await page.evaluate(() => ({ ouro: VilasEVelas.jogo.jogadores[0].recursos.ouro, cartas: VilasEVelas.jogo.jogadores[0].cartas.map(c => c.tipo) })), { ouro: shiftGold + 4, cartas: ['desvio', 'reliquia', 'veio'] });
    pass('Changing hand indices during inspection never plays a different type or a newly purchased copy');

    await restart();
    const compact = await page.evaluate(() => {
      const { setores, mares, entrepostos, vertices, arestas, rng, ...e } = VilasEVelas.jogo;
      return { ...e, construcoes: Object.values(vertices).filter(v => v.dono !== null || v.sentinela).map(({ id, dono, nivel, sentinela }) => ({ id, dono, nivel, sentinela })), ligacoes: Object.values(arestas).filter(a => a.dono !== null).map(({ id, dono, peca, turno }) => ({ id, dono, peca, ...(turno == null ? {} : { turno }) })) };
    });
    compact.jogadores.forEach(j => j.bot = false);
    compact.jogadores[0].cartas = [{ tipo: 'veio', turno: 1 }, { tipo: 'reliquia', turno: 0 }, { tipo: 'veio', turno: 0 }];
    compact.jogadores[1].cartas = [{ tipo: 'pulso', turno: 0 }, { tipo: 'pulso', turno: 0 }];
    compact.atual = 0; compact.cartaJogada = false;
    const project = () => visao(compact, 0);
    const snapshot = async data => page.evaluate(data => VilasEVelas.aplicarOnline(data, 0, 'qa-develops'), data);
    const blocked = project(); blocked.cartasJogaveis = [];
    await snapshot(blocked); await consult('veio');
    assert(await page.locator('#consulta-jogar').isDisabled());
    await snapshot(project());
    assert(await page.locator('#consulta-carta').evaluate(e => e.open));
    assert.equal(await page.locator('#consulta-jogar').isDisabled(), false);
    await back();
    await card('veio').focus(); await snapshot(project());
    assert.equal(await page.evaluate(() => document.activeElement.dataset.valor), 'veio');
    assert.equal(await quantity('pulso'), 0);
    assert.equal(await quantity('veio'), 2);
    assert.equal(await page.evaluate(() => Object.hasOwn(VilasEVelas.jogo.jogadores[1], 'cartas')), false);
    pass('Online server cartasJogaveis remains authoritative, same-owner focus survives updates, rival hand contents absent');

    await consult('veio');
    await page.locator('#consulta-detalhes').tap();
    await page.locator('#consulta-detalhes').focus();
    const scroller = page.locator('.consulta-texto');
    const beforePoll = await scroller.evaluate(e => {
      e.scrollTop = e.scrollHeight;
      return {top:e.scrollTop,details:e.querySelector('details').open,focus:document.activeElement.id};
    });
    assert(beforePoll.top>0,'online reading check must scroll before snapshot');
    const oldTextNode = await scroller.elementHandle();
    compact.jogadores[0].cartas.unshift({ tipo: 'desvio', turno: 0 });
    compact.jogadores[0].cartas.push({ tipo: 'veio', turno: compact.turno });
    await snapshot(project());
    assert(await page.locator('#consulta-carta').evaluate(e => e.open));
    assert.equal(await oldTextNode.evaluate(e => e.isConnected),false,'snapshot must replace consultation content');
    assert.match(await page.locator('#consulta-estado').innerText(),/3 na mão/);
    const afterPoll = await scroller.evaluate(e => ({
      top:e.scrollTop,max:e.scrollHeight-e.clientHeight,details:e.querySelector('details').open,focus:document.activeElement.id
    }));
    assert.equal(afterPoll.details,beforePoll.details);
    assert.equal(afterPoll.focus,beforePoll.focus);
    assert(Math.abs(afterPoll.top - Math.min(beforePoll.top, afterPoll.max)) <= 2);
    assert.equal(await page.locator('#consulta-titulo').innerText(), 'Pepita');
    let server = structuredClone(compact);
    await page.exposeFunction('__qaDevelopsSubmit', action => { server = aplicarAcao(server, 0, action); return visao(server, 0); });
    await page.evaluate(() => { SalasOnline.enviarAcao = async action => { const next = await window.__qaDevelopsSubmit(action); VilasEVelas.aplicarOnline(next, 0, 'qa-develops'); return true; }; });
    await page.locator('#consulta-jogar').tap();
    await page.waitForFunction(() => VilasEVelas.jogo.cartaJogada === true);
    await clear();
    assert.deepEqual(server.jogadores[0].cartas.map(c => c.tipo), ['desvio', 'veio', 'reliquia', 'veio']);
    assert.equal(server.jogadores[0].cartas.at(-1).turno, compact.turno);
    assert.equal(server.jogadores[0].recursos.ouro, compact.jogadores[0].recursos.ouro + 4);
    pass('Online snapshot preserves detail, focus and reading position; confirmation sends the current eligible index to the server rules');

    await open(); await consult('reliquia');
    await page.evaluate(data => VilasEVelas.aplicarOnline(data, 1, 'qa-develops'), visao(server, 1));
    await clear(); await open(); await six();
    assert.equal(await quantity('pulso'), 2); assert.equal(await quantity('veio'), 0);
    await page.evaluate(() => VilasEVelas.voltarAoInicio()); await clear();
    pass('Changing online seats and leaving game erases old private dialogs; new seat quantities derive only from its own hand');

    await restart();
    await page.evaluate(() => { VilasEVelas.jogo.jogadores[1].bot = false; VilasEVelas.atualizar(); });
    await page.locator('[data-acao="revelar"]').tap(); await consult('reliquia');
    await page.evaluate(() => { Regras.encerrarTurno(VilasEVelas.jogo); VilasEVelas.atualizar(); });
    await clear();
    assert.equal(await page.locator('#mao [data-acao="abrir-cartas"]').count(), 0);
    pass('Hotseat handoff hides entry and clears both private dialogs');

    await restart();
    for (const [w, h] of [[360, 800], [390, 844], [768, 1024], [1024, 768], [1366, 768], [1920, 1080]]) {
      await page.setViewportSize({ width: w, height: h }); await open(); await six();
      const m = await page.evaluate(() => ({ width: innerWidth, pageWidth: document.documentElement.scrollWidth, clipped: [...document.querySelectorAll('#cartas-acao .deck-action')].filter(e => e.scrollHeight > e.clientHeight + 1).map(e => e.dataset.valor), small: [...document.querySelectorAll('#cartas-acao button')].filter(e => e.offsetWidth < 44 || e.offsetHeight < 44).map(e => e.textContent) }));
      assert.equal(m.width, m.pageWidth); assert.deepEqual(m.clipped, []); assert.deepEqual(m.small, []);
      await consult('pulso'); assert.equal(await page.locator('#consulta-titulo').innerText(), 'Safra Extra'); await back();
      assert.equal(await page.evaluate(() => document.activeElement.dataset.valor), 'pulso');
      await close(); metrics.push({ w, h, ...m });
    }
    pass('Six requested viewports: stable catalogue, no clipped card content/page overflow, 44px targets and return focus');
    assert.deepEqual(errors, []); assert.deepEqual(consoleErrors, []);
    fs.writeFileSync(path.join(outputDir, 'qa-develops-results.json'), JSON.stringify({ checks, metrics, errors, consoleErrors }, null, 2));
    console.log('ALL PASS', checks.length, 'checks; no console or runtime errors');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
