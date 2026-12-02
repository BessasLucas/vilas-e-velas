const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE_PATH || 'playwright');

const fs = require('node:fs'), path = require('node:path');
const outputDir = path.resolve(process.env.QA_OUTPUT_DIR || '.qa-responsivo');
fs.mkdirSync(outputDir, {recursive: true});
const base = process.env.QA_BASE_URL || 'http://127.0.0.1:8125/';
const margens = {top: 0, right: 0, bottom: 21, left: 44};

async function medirPartida(page) {
  return page.evaluate(() => {
    const partida = document.querySelector('#partida');
    const controles = [...document.querySelectorAll('#mao .deck-resource, #mao .deck-toggle, #mao .primario, .map-bar button')];
    return {
      altura: innerHeight,
      largura: innerWidth,
      documentoAltura: document.documentElement.scrollHeight,
      documentoLargura: document.documentElement.scrollWidth,
      alturaMinima: getComputedStyle(partida).minHeight,
      linhas: getComputedStyle(partida).gridTemplateRows,
      topoPainel: document.querySelector('#charter').getBoundingClientRect().top,
      baseMao: Math.max(...controles.filter(controle => controle.closest('#mao')).map(controle => controle.getBoundingClientRect().bottom)),
      controles: controles.map(e => {
        const caixa = e.getBoundingClientRect();
        return {id: e.id || e.dataset.valor || e.dataset.acao, y: caixa.y, x: caixa.x,
          largura: caixa.width, altura: caixa.height, base: caixa.bottom, direita: caixa.right};
      }),
    };
  });
}

async function medirSobreposto(page, seletor) {
  return page.locator(seletor).evaluate((raiz) => {
    const retangulo = elemento => {
      const {x, y, right, bottom, width, height} = elemento.getBoundingClientRect();
      return {x, y, right, bottom, width, height};
    };
    const estilo = getComputedStyle(raiz);
    const cartao = raiz.querySelector('.cartao-fim');
    return {
      cartao: retangulo(cartao),
      alturaMaxima: getComputedStyle(cartao).maxHeight,
      preenchimento: [estilo.paddingTop, estilo.paddingRight, estilo.paddingBottom, estilo.paddingLeft].map(parseFloat),
    };
  });
}

async function fixture(page) {
  const response = await page.goto(new URL('?previa=baralho', base).href, {waitUntil: 'domcontentloaded'});
  assert(response.ok());
  await page.waitForFunction(() => window.VilasEVelas?.jogo?.fase === 'acoes');
  await page.evaluate(() => document.fonts.ready);
}

(async () => {
  const browser = await chromium.launch({headless: true});
  const page = await browser.newPage({viewport: {width: 800, height: 501}, hasTouch: true});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const report = [];
  const falhas = [];
  const verificar = async (nome, fn) => {
    try { await fn(); }
    catch (error) { falhas.push({nome, erro: error.message}); }
  };
  try {
    for (const [width, height] of [[740, 501], [800, 501], [1000, 501], [1000, 600], [1024, 600]]) {
      await page.setViewportSize({width, height});
      await fixture(page);
      const original = await medirPartida(page);
      const registro = {viewport: `${width}x${height}`, original};
      report.push(registro);
      await verificar(registro.viewport, async () => {
        assert(original.documentoAltura <= height + 1, `Documento com ${original.documentoAltura}px de altura em ${height}px`);
        assert(original.documentoLargura <= width + 1);
        if (width <= 1000) assert(original.baseMao <= original.topoPainel + 1,
          `Mão até y${original.baseMao} cruza painel que começa em y${original.topoPainel}`);
        assert(original.controles.length >= 10);
        for (const alvo of original.controles) {
          assert(alvo.y >= 0 && alvo.x >= 0 && alvo.base <= height + 1 && alvo.direita <= width + 1, JSON.stringify(alvo));
          assert(alvo.largura >= 44 && alvo.altura >= 44, JSON.stringify(alvo));
        }
      });
    }

    for (const [width, height] of [[1366, 768], [1024, 600], [768, 1024], [568, 320]]) {
      await page.setViewportSize({width, height});
      await fixture(page);
      const navegacao = await page.locator('#painel .abas').evaluate(() => {
        const jogo = VilasEVelas.jogo;
        jogo.enxame = {passo: 2, ataques: 0, dado: 'ciencia', ultimo: null};
        VilasEVelas.atualizar();
        const atual = document.querySelector('#painel .abas');
        const retangulo = elemento => {
          const {left, top, right, bottom, width, height} = elemento.getBoundingClientRect();
          return {left, top, right, bottom, width, height};
        };
        return {
          flexWrap: getComputedStyle(atual).flexWrap,
          largura: atual.clientWidth,
          larguraConteudo: atual.scrollWidth,
          botoes: [...atual.querySelectorAll('button')].map(botao => {
            const faixa = document.createRange();
            faixa.selectNodeContents(botao);
            const estilo = getComputedStyle(botao);
            return {rotulo: botao.textContent, caixa: retangulo(botao), texto: retangulo(faixa),
              recuoEsquerdo: parseFloat(estilo.paddingLeft), recuoDireito: parseFloat(estilo.paddingRight)};
          }),
        };
      });
      report.push({viewport: `${width}x${height}`, navegacao});
      await verificar(`cinco abas com Bando em ${width}x${height}`, async () => {
        assert.equal(navegacao.botoes.length, 5);
        const paisagemCurta = height <= 500;
        assert.equal(navegacao.flexWrap, paisagemCurta ? 'nowrap' : 'wrap');
        if (paisagemCurta) assert(navegacao.larguraConteudo > navegacao.largura);
        else assert(navegacao.larguraConteudo <= navegacao.largura + 1);
        for (const {rotulo, caixa, texto, recuoEsquerdo, recuoDireito} of navegacao.botoes) {
          assert(caixa.width >= 44 && caixa.height >= 44, rotulo);
          assert(texto.left >= caixa.left + recuoEsquerdo - 1 &&
            texto.right <= caixa.right - recuoDireito + 1 &&
            texto.top >= caixa.top && texto.bottom <= caixa.bottom,
          `Rótulo sem espaço dentro do botão: ${JSON.stringify({rotulo, caixa, texto})}`);
        }
      });
    }

    await page.setViewportSize({width: 320, height: 568});
    await fixture(page);
    await page.evaluate(() => {
      const jogo = VilasEVelas.jogo;
      for (const recurso of Object.keys(jogo.jogadores[0].recursos)) jogo.jogadores[0].recursos[recurso] = 99;
      jogo.jogadores[0].recursos.ouro = 13;
      VilasEVelas.atualizar();
    });
    const contagens = await page.locator('#mao .deck-resource').evaluateAll(cartas => cartas.map(carta => {
      const caixa = carta.getBoundingClientRect();
      const contagem = carta.querySelector('.deck-count');
      const icone = contagem.querySelector('svg').getBoundingClientRect();
      const faixa = document.createRange();
      faixa.selectNodeContents(contagem.querySelector('b'));
      const texto = faixa.getBoundingClientRect();
      return {tipo: carta.dataset.valor, texto: faixa.toString(), largura: caixa.width, altura: caixa.height,
        esquerdaIcone: icone.left, direitaIcone: icone.right, esquerdaTexto: texto.left,
        direitaTexto: texto.right, esquerdaAlvo: caixa.left, direitaAlvo: caixa.right};
    }));
    report.push({viewport: '320x568', contagens});
    await verificar('contagens de dois dígitos', async () => {
      assert.equal(contagens.length, 6);
      for (const carta of contagens) {
        assert(carta.largura >= 44 && carta.altura >= 44 && carta.texto.length === 2, JSON.stringify(carta));
        assert(carta.esquerdaIcone >= carta.esquerdaAlvo && carta.direitaIcone <= carta.esquerdaTexto &&
          carta.direitaTexto <= carta.direitaAlvo - 1, JSON.stringify(carta));
      }
    });

    await page.setViewportSize({width: 568, height: 320});
    await fixture(page);
    const abas = await page.locator('#charter').evaluate(painel => {
      painel.scrollTop = painel.scrollHeight;
      const recorte = painel.getBoundingClientRect();
      const aba = painel.querySelector('.abas button').getBoundingClientRect();
      return {rolagem: painel.scrollTop, painelTopo: recorte.top, painelBase: recorte.bottom,
        abaTopo: aba.top, abaBase: aba.bottom, alturaAba: aba.height,
        areaVisivel: Math.min(recorte.bottom, aba.bottom) - Math.max(recorte.top + painel.clientTop, aba.top)};
    });
    report.push({viewport: '568x320', abas});
    await verificar('abas com painel rolado', async () => {
      assert(abas.rolagem > 0);
      assert(abas.areaVisivel >= 44, JSON.stringify(abas));
    });
    await page.evaluate(margens => {
      for (const [lado, valor] of Object.entries(margens)) document.documentElement.style.setProperty(`--mesa-safe-${lado}`, `${valor}px`);
      const jogo = VilasEVelas.jogo;
      jogo.jogadores[1].bot = false;
      VilasEVelas.atualizar();
    }, margens);
    const testarSobreposto = async (seletor) => {
      await page.locator(`${seletor} .cartao-fim`).waitFor({state: 'visible'});
      const medidas = await medirSobreposto(page, seletor);
      report.push({viewport: '568x320', seletor, margens, medidas});
      await verificar(seletor, async () => {
        assert.deepEqual(medidas.preenchimento, [8, 8, 21, 44]);
        assert.equal(medidas.alturaMaxima, '291px');
        assert(medidas.cartao.x >= 44);
        assert(medidas.cartao.bottom <= 299);
      });
    };
    await testarSobreposto('#passar');
    assert.equal(await page.locator('#mao .deck-resource').count(), 0, 'A mão deve ficar escondida antes da confirmação');
    await page.getByRole('dialog', {name: 'Passar a vez'}).getByRole('button', {name: /mostrar minha mão/i}).tap();
    await page.locator('#passar').waitFor({state: 'hidden'});
    assert.equal(await page.locator('#mao .deck-resource').count(), 6);
    await page.evaluate(() => {
      const jogo = VilasEVelas.jogo;
      jogo.fase = 'fim';
      jogo.vencedor = 0;
      VilasEVelas.atualizar();
    });
    await testarSobreposto('#fim');
    await page.getByRole('dialog', {name: 'Fim de jogo'}).getByRole('button', {name: 'Ver o mapa'}).tap();
    await page.locator('#fim').waitFor({state: 'hidden'});
  } finally {
    await browser.close();
    fs.writeFileSync(path.join(outputDir, 'qa-fronteiras-results.json'), JSON.stringify({report, falhas, errors}, null, 2));
    console.log(JSON.stringify({report, falhas, errors}, null, 2));
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(falhas, []);
})().catch(error => {console.error(error); process.exitCode = 1;});
