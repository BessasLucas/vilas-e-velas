import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { classicoV1 } from '@vivelas/conteudo';

const tamanhos = [
  [568, 320],
  [667, 375],
  [740, 360],
  [844, 390],
  [915, 412],
  [1024, 600],
  [320, 568],
  [360, 640],
  [360, 800],
  [375, 812],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1366, 768],
  [1920, 1080],
] as const;

const recursos = ['Pedra', 'Barro', 'Feno', 'Madeira', 'Ovelha', 'Ouro'];
const desenvolvimentos = ['Safra Extra', 'Vento Forte', 'Pedágio', 'Pepita', 'Mutirão', 'Relíquia'];
const pesquisas = ['Engenharia', 'Abrigos', 'Mercado', 'Batedores'];
const jogar = /^(Jogar|Ativar)/i;
const pesquisar = /^(Pesquisar|Confirmar pesquisa)/i;

function mao(page: Page) {
  return page.locator('.mao');
}

function botaoRecurso(page: Page, nome: string) {
  return mao(page).getByRole('button', { name: new RegExp(nome, 'i') });
}

function consulta(page: Page, nome: string) {
  return page
    .getByRole('dialog')
    .filter({ has: page.getByRole('heading', { name: nome, exact: true }) });
}

async function ir(page: Page, dedicado = false, vento = false) {
  await page.goto(
    dedicado
      ? `/test/responsivo-fixture.html${vento ? '?vento=1' : ''}`
      : '/test/cenarios.html?cenario=acoes',
  );
  await expect(page.locator('.mesa')).toHaveAttribute('data-fase', 'acoes');
}

async function abrirDevelops(page: Page) {
  await mao(page).getByRole('button', { name: 'Suas cartas', exact: true }).tap();
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: /Develops/i }),
  });
}

async function abrirPesquisas(page: Page) {
  const chave = page.getByRole('button', { name: /^(Pesquisa|Pesquisas)(\b|$)/i }).first();
  if (!(await chave.isVisible())) await page.getByRole('button', { name: 'Abrir ações' }).tap();
  await chave.tap();
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: /^Pesquisas?/i }),
  });
}

function carta(galeria: Locator, nome: string) {
  return galeria.getByRole('button', { name: new RegExp(nome, 'i') });
}

async function voltar(dialogo: Locator) {
  await dialogo.getByRole('button', { name: /^(Voltar|Fechar)/i }).tap();
  await expect(dialogo).toBeHidden();
}

async function caixaNaTela(alvo: Locator) {
  await expect(alvo).toBeVisible();
  const caixa = (await alvo.boundingBox())!;
  const tela = alvo.page().viewportSize()!;
  expect(caixa.width).toBeGreaterThanOrEqual(43.9);
  expect(caixa.height).toBeGreaterThanOrEqual(43.9);
  expect(caixa.x).toBeGreaterThanOrEqual(-1);
  expect(caixa.y).toBeGreaterThanOrEqual(-1);
  expect(caixa.x + caixa.width).toBeLessThanOrEqual(tela.width + 1);
  expect(caixa.y + caixa.height).toBeLessThanOrEqual(tela.height + 1);
  return caixa;
}

async function paginaSemRolagem(page: Page) {
  expect(
    await page.evaluate(() => ({
      horizontal: document.documentElement.scrollWidth - innerWidth,
      vertical: document.documentElement.scrollHeight - innerHeight,
      x: scrollX,
      y: scrollY,
    })),
  ).toEqual({ horizontal: 0, vertical: 0, x: 0, y: 0 });
}

async function arteVisivel(dialogo: Locator) {
  await expect(dialogo).toBeVisible();
  return dialogo.locator('img').evaluateAll(async (imagens) => {
    const imagem = imagens.find(
      (i): i is HTMLImageElement =>
        i instanceof HTMLImageElement && i.getBoundingClientRect().width > 0,
    );
    if (!imagem) throw new Error('Consulta sem ilustração visível.');
    await imagem.decode();
    if (!(imagem.naturalWidth > 0 && imagem.naturalHeight > 0))
      throw new Error('Ilustração sem dimensões.');
    return imagem.currentSrc;
  });
}

for (const [width, height] of tamanhos) {
  test(`mesa com toque em ${width}×${height}`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const erros: string[] = [];
    page.on('pageerror', (erro) => erros.push(erro.message));
    await ir(page);
    await paginaSemRolagem(page);
    await expect(mao(page).getByRole('button')).toHaveCount(7);
    const caixas = [];
    for (const nome of recursos) caixas.push(await caixaNaTela(botaoRecurso(page, nome)));
    const rotulosCortados = await mao(page)
      .locator('.baralho-recurso')
      .evaluateAll((botoes) =>
        botoes.flatMap((botao) => {
          const rotulo = botao.querySelector('.baralho-recurso-nome')!;
          const limite = botao.getBoundingClientRect();
          const texto = document.createRange();
          texto.selectNodeContents(rotulo);
          const caixa = texto.getBoundingClientRect();
          return caixa.left < limite.left || caixa.right > limite.right ? [rotulo.textContent] : [];
        }),
      );
    expect(rotulosCortados).toEqual([]);
    await caixaNaTela(mao(page).getByRole('button', { name: 'Suas cartas', exact: true }));
    await caixaNaTela(page.getByTestId('acao-principal'));
    await caixaNaTela(page.getByRole('button', { name: 'Aproximar mapa' }));
    await caixaNaTela(page.getByRole('button', { name: 'Afastar mapa' }));
    if (height <= 500 && width >= 520) {
      expect(new Set(caixas.map((r) => Math.round(r.x))).size).toBe(3);
      expect(new Set(caixas.map((r) => Math.round(r.y))).size).toBe(2);
    }
    const mapa = page.locator('.mapa-svg');
    await expect(mapa).toBeVisible();
    const alcancavel = await mapa.evaluate((svg) => {
      const r = svg.getBoundingClientRect();
      return [0.25, 0.5, 0.75]
        .flatMap((x) =>
          [0.25, 0.5, 0.65].map((y) =>
            svg.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height * y)),
          ),
        )
        .filter(Boolean).length;
    });
    expect(alcancavel).toBeGreaterThanOrEqual(4);
    if (width >= 900 || (height <= 500 && width >= 520)) {
      const folha = page.locator('.folha-conteudo');
      await expect(folha).toBeVisible();
      const custos = await folha.evaluate((painel) => {
        const limite = painel.getBoundingClientRect();
        const chips = [...painel.querySelectorAll('.acao .custo > span')];
        return {
          excesso: painel.scrollWidth - painel.clientWidth,
          total: chips.length,
          cortados: chips.flatMap((chip) => {
            const custo = chip.getBoundingClientRect();
            const botao = chip.closest('button')!.getBoundingClientRect();
            return custo.left < Math.max(limite.left, botao.left) - 1 ||
              custo.right > Math.min(limite.right, botao.right) + 1
              ? [chip.getAttribute('aria-label')]
              : [];
          }),
        };
      });
      expect(custos.total).toBeGreaterThan(0);
      expect(custos.excesso).toBeLessThanOrEqual(1);
      expect(custos.cortados).toEqual([]);
      const turno = (await page.locator('.turno-mesa').boundingBox())!;
      const palco = (await page.locator('.palco').boundingBox())!;
      const comando = (await page.locator('.comando-mesa').boundingBox())!;
      expect(palco.y + palco.height).toBeGreaterThanOrEqual(turno.y - 1);
      expect(Math.max(palco.y + palco.height, turno.y + turno.height)).toBeGreaterThanOrEqual(
        comando.y + comando.height - 1,
      );
    }
    const ouro = botaoRecurso(page, 'Ouro');
    await ouro.tap();
    const detalhe = consulta(page, 'Ouro');
    await arteVisivel(detalhe);
    await voltar(detalhe);
    await expect(ouro).toBeFocused();
    await paginaSemRolagem(page);
    expect(erros).toEqual([]);
    await page.screenshot({
      path: info.outputPath(`mesa-${width}x${height}.png`),
      animations: 'disabled',
    });
  });
}

test('as 16 ilustrações aparecem nas seis consultas de recursos, seis Develops e quatro pesquisas', async ({
  page,
}) => {
  await ir(page, true);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.evaluate(() => window.bancadaResponsiva.atualizarOuro(13));
  const ouro = botaoRecurso(page, 'Ouro');
  await expect(ouro).toHaveAccessibleName(/Ouro: 13/);
  const contagem = await ouro.evaluate((botao) => {
    const quantidade = botao.querySelector('.baralho-contagem b')!;
    const icone = botao.querySelector('.baralho-contagem svg')!.getBoundingClientRect();
    const texto = document.createRange();
    texto.selectNodeContents(quantidade);
    const numero = texto.getBoundingClientRect();
    const limite = botao.getBoundingClientRect();
    return {
      cabe: numero.right <= limite.right && icone.right <= numero.left,
      texto: quantidade.textContent,
    };
  });
  expect(contagem).toEqual({ cabe: true, texto: '13' });
  const artes = new Set<string>();
  for (const nome of recursos) {
    await botaoRecurso(page, nome).tap();
    const detalhe = consulta(page, nome);
    artes.add(await arteVisivel(detalhe));
    await voltar(detalhe);
  }
  for (const [abrir, nomes] of [
    [abrirDevelops, desenvolvimentos],
    [abrirPesquisas, pesquisas],
  ] as const) {
    const galeria = await abrir(page);
    for (const nome of nomes) {
      await carta(galeria, nome).tap();
      const detalhe = consulta(page, nome);
      artes.add(await arteVisivel(detalhe));
      await voltar(detalhe);
      await expect(carta(galeria, nome)).toBeFocused();
    }
    await voltar(galeria);
  }
  expect(artes.size).toBe(16);
});

test('Develops agrupam Pepita, consultam ausentes e confirmam o índice elegível da visão atual', async ({
  page,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await ir(page, true);
  const galeria = await abrirDevelops(page);
  await expect(carta(galeria, 'Pepita')).toHaveCount(1);
  await expect(carta(galeria, 'Pepita')).toContainText('2');

  for (const nome of ['Pedágio', 'Vento Forte', 'Relíquia']) {
    await carta(galeria, nome).tap();
    const detalhe = consulta(page, nome);
    await arteVisivel(detalhe);
    if (nome === 'Vento Forte') {
      await expect(detalhe).toContainText(/(comprad|próximo|novo)/i);
      await expect(detalhe.getByRole('button', { name: jogar })).not.toBeEnabled();
    } else {
      await expect(detalhe.getByRole('button', { name: jogar })).toHaveCount(0);
    }
    await voltar(detalhe);
  }
  const mesa = page.locator('.mesa');
  const cursor = (await mesa.getAttribute('data-evento'))!;
  const antes = await page.evaluate(() => window.bancadaResponsiva.lerVisao());
  await carta(galeria, 'Pepita').tap();
  const detalhe = consulta(page, 'Pepita');
  await expect(mesa).toHaveAttribute('data-evento', cursor);
  expect(await page.evaluate(() => window.bancadaResponsiva.lerVisao())).toEqual(antes);
  const detalhes = detalhe.getByText('Detalhes', { exact: true });
  await detalhes.tap();
  await detalhes.focus();
  await page.evaluate(() => window.bancadaResponsiva.reordenarPepitas());
  await expect(detalhe).toContainText(/3\s+(na mão|cópias|cartas)/i);
  await expect(detalhes).toBeFocused();
  await expect(detalhe.locator('details')).toHaveAttribute('open', '');
  await detalhe.getByRole('button', { name: jogar }).tap();
  await expect(detalhe).toBeHidden();
  await expect(mesa).toHaveAttribute(
    'data-ultimo-comando',
    /"tipo":"jogarCarta".*"carta":4|"carta":4.*"tipo":"jogarCarta"/,
  );
  await expect(botaoRecurso(page, 'Ouro')).toContainText(
    String(4 + classicoV1.definicoes.base.pepita),
  );
});

test('pesquisa mostra custo oficial, usa Ouro só após confirmação e nunca oferece recompra', async ({
  page,
}) => {
  await ir(page, true);
  const galeria = await abrirPesquisas(page);
  await carta(galeria, 'Engenharia').tap();
  const detalhe = consulta(page, 'Engenharia');
  const custo = classicoV1.definicoes.base.tecnologias.engenharia.custo;
  for (const [recurso, quantidade] of Object.entries(custo)) {
    await expect(detalhe.locator('.baralho-consulta .baralho-custo')).toContainText(
      new RegExp(`${quantidade}\\s+${recurso}`, 'i'),
    );
  }
  const confirmar = detalhe.getByRole('button', { name: pesquisar });
  await expect(confirmar).toBeEnabled();
  const antes = await page.evaluate(() => window.bancadaResponsiva.lerVisao());
  expect(antes?.jogadores[0]?.recursos).toMatchObject({ ouro: 4, barro: 1, pedra: 1 });
  await page.evaluate(() => window.bancadaResponsiva.atualizarOuro(0));
  await expect(confirmar).toBeDisabled();
  await page.evaluate(() => window.bancadaResponsiva.atualizarOuro(4));
  await expect(confirmar).toBeEnabled();
  await confirmar.tap();
  await expect(detalhe).toBeHidden();
  await expect(botaoRecurso(page, 'Ouro')).toContainText('0');
  const depois = await page.evaluate(() => window.bancadaResponsiva.lerVisao());
  expect(depois?.jogadores[0]?.tecnologias).toContain('engenharia');
  expect(depois?.jogadores[0]?.recursos).toMatchObject({ ouro: 0, barro: 0, pedra: 0 });
  const atual = await abrirPesquisas(page);
  await carta(atual, 'Engenharia').tap();
  await expect(detalhe.getByRole('button', { name: pesquisar })).toHaveCount(0);
});

test('uma visão de outro assento limpa as consultas privadas', async ({ page }) => {
  await ir(page, true);
  const galeria = await abrirDevelops(page);
  await carta(galeria, 'Relíquia').tap();
  const detalhe = consulta(page, 'Relíquia');
  await expect(detalhe).toBeVisible();
  const anterior = await page.evaluate(() => window.bancadaResponsiva.lerVisao());
  expect(anterior?.jogadores[1]).not.toHaveProperty('cartas');
  await page.evaluate(() => window.bancadaResponsiva.trocarAssento());
  await expect(page.locator('.mesa')).toHaveAttribute('data-assento', '1');
  await expect(detalhe).toHaveCount(0);
  await expect(galeria).toHaveCount(0);
  const atual = await page.evaluate(() => window.bancadaResponsiva.lerVisao());
  expect(atual?.jogadores[0]).not.toHaveProperty('cartas');
  expect(atual?.jogadores[1]?.cartas).toHaveLength(1);
});

test('zoom, pinça e arraste movem a câmera sem jogar ou rolar a página', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await ir(page);
  const mapa = page.locator('.mapa');
  const ler = () =>
    mapa.evaluate((e) => {
      const { cameraEscala, cameraX, cameraY } = (e as HTMLElement).dataset;
      return { escala: Number(cameraEscala), x: Number(cameraX), y: Number(cameraY) };
    });
  const antes = await ler();
  const evento = await page.locator('.mesa').getAttribute('data-evento');
  await page.getByRole('button', { name: 'Aproximar mapa' }).tap();
  await expect.poll(async () => (await ler()).escala).toBeGreaterThan(antes.escala);
  await page.getByRole('button', { name: 'Afastar mapa' }).tap();
  await expect.poll(async () => (await ler()).escala).toBeCloseTo(antes.escala);
  const ponto = await page.locator('.mapa-svg').evaluate((svg) => {
    const r = svg.getBoundingClientRect();
    return [0.45, 0.55, 0.65]
      .map((n) => ({ x: r.x + r.width / 2, y: r.y + r.height * n }))
      .find(({ x, y }) =>
        [-40, 0, 40].every((d) => svg.contains(document.elementFromPoint(x + d, y))),
      );
  });
  expect(ponto).toBeDefined();
  const { x, y } = ponto!;
  const sessao = await context.newCDPSession(page);
  const gesticular = (
    type: 'touchStart' | 'touchMove' | 'touchEnd',
    touchPoints: { x: number; y: number; id: number }[],
  ) => sessao.send('Input.dispatchTouchEvent', { type, touchPoints });
  await gesticular('touchStart', [
    { x: x - 16, y, id: 1 },
    { x: x + 16, y, id: 2 },
  ]);
  await gesticular('touchMove', [
    { x: x - 26, y, id: 1 },
    { x: x + 26, y, id: 2 },
  ]);
  await gesticular('touchMove', [
    { x: x - 39, y, id: 1 },
    { x: x + 39, y, id: 2 },
  ]);
  await gesticular('touchEnd', []);
  await expect.poll(async () => (await ler()).escala).toBeGreaterThan(antes.escala);
  const aposPinca = await ler();
  await gesticular('touchStart', [{ x, y, id: 3 }]);
  await gesticular('touchMove', [{ x: x + 18, y, id: 3 }]);
  await gesticular('touchMove', [{ x: x + 35, y: y + 12, id: 3 }]);
  await gesticular('touchEnd', []);
  await expect
    .poll(async () => Math.hypot((await ler()).x - aposPinca.x, (await ler()).y - aposPinca.y))
    .toBeGreaterThan(2);
  const svg = page.locator('.mapa-svg');
  const antesTeclado = await ler();
  await svg.press('Equal');
  await expect.poll(async () => (await ler()).escala).toBeGreaterThan(antesTeclado.escala);
  const aposZoom = await ler();
  await svg.press('ArrowRight');
  await expect.poll(async () => Math.abs((await ler()).x - aposZoom.x)).toBeGreaterThan(2);
  await expect(page.locator('.mesa')).toHaveAttribute('data-evento', evento!);
  await paginaSemRolagem(page);
});

test('a consulta permanece aberta ao girar e preserva foco, Detalhes e posição após atualização', async ({
  page,
}, info) => {
  await page.setViewportSize({ width: 568, height: 320 });
  await ir(page, true);
  const galeria = await abrirPesquisas(page);
  await carta(galeria, 'Batedores').tap();
  const detalhe = consulta(page, 'Batedores');
  const resumo = detalhe.locator('summary');
  await resumo.tap();
  await resumo.focus();
  const area = detalhe.locator('.baralho-texto');
  const leia = () =>
    area.evaluate((e) => ({ posicao: e.scrollTop, maximo: e.scrollHeight - e.clientHeight }));
  await area.evaluate((e) => {
    e.scrollTop = Math.min(e.scrollHeight - e.clientHeight, 20);
  });
  const antes = await leia();
  expect(antes.posicao).toBeGreaterThan(0);
  const botao = detalhe.getByRole('button', { name: pesquisar });
  await expect(botao).toBeDisabled();
  await page.evaluate(() => window.bancadaResponsiva.atualizarOuro(12));
  await expect(botao).toBeEnabled();
  const depois = await leia();
  expect(Math.abs(depois.posicao - Math.min(antes.posicao, depois.maximo))).toBeLessThanOrEqual(2);
  await expect(resumo).toBeFocused();
  for (const [width, height] of [
    [375, 812],
    [740, 360],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(detalhe).toBeVisible();
    await expect(detalhe.locator('details')).toHaveAttribute('open', '');
    await expect(resumo).toBeFocused();
    await caixaNaTela(botao);
    await paginaSemRolagem(page);
  }
  await page.screenshot({ path: info.outputPath('consulta-paisagem.png'), animations: 'disabled' });
  await voltar(detalhe);
  await expect(carta(galeria, 'Batedores')).toBeFocused();
});

for (const [nome, fase, comando] of [
  ['Safra Extra', 'safra', 'ativarTerreno'],
  ['Vento Forte', 'cavalaria', 'moverCavalaria'],
] as const) {
  test(`${nome} volta ao mapa e o toque escolhe um terreno real`, async ({ page }) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await ir(page, true, fase === 'cavalaria');
    const galeria = await abrirDevelops(page);
    await carta(galeria, nome).tap();
    const detalhe = consulta(page, nome);
    await detalhe.getByRole('button', { name: jogar }).tap();
    await expect(detalhe).toBeHidden();
    const mesa = page.locator('.mesa');
    await expect(mesa).toHaveAttribute('data-fase', fase);
    const lerTotais = () =>
      page.evaluate(() =>
        window.bancadaResponsiva.lerVisao()?.jogadores.map((j) => j.totalRecursos),
      );
    const antes = await lerTotais();
    const toque = await page.locator('.mapa-svg .alvo-mapa').evaluateAll((alvos) =>
      alvos
        .map((alvo) => {
          const r = alvo.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        })
        .find(
          ({ x, y }) =>
            x > 22 &&
            y > 22 &&
            x < innerWidth - 22 &&
            y < innerHeight - 22 &&
            document.elementFromPoint(x, y)?.closest('.mapa-svg'),
        ),
    );
    expect(toque).toBeDefined();
    await page.touchscreen.tap(toque!.x, toque!.y);
    await expect(page.locator('.mapa-svg .alvo-mapa.selecionado')).toBeVisible();
    await page.getByTestId('acao-principal').tap();
    await expect(mesa).toHaveAttribute('data-fase', 'acoes');
    await expect(mesa).toHaveAttribute('data-ultimo-comando', new RegExp(`"tipo":"${comando}"`));
    if (fase === 'cavalaria') expect(await lerTotais()).toEqual(antes);
  });
}

test('Bando configurado em partida real mostra os dados de produção e o dado de evento na bancada', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Jogar neste aparelho', exact: true }).tap();
  const bando = page.getByRole('button', { name: /Bando/i });
  await expect(bando).toBeVisible();
  await bando.tap();
  await expect(bando).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Começar a partida', exact: true }).tap();
  await expect(page.locator('.mesa')).toBeVisible();
  await page.setViewportSize({ width: 568, height: 320 });
  await ir(page, true);
  const modulos = await page.evaluate(() => window.bancadaResponsiva.lerVisao()?.modulos);
  expect(modulos?.producao).toMatchObject({ dados: [expect.any(Number), expect.any(Number)] });
  expect(modulos?.bando).toMatchObject({ dado: expect.any(String) });
  await expect(page.locator('.ultimos-dados i')).toHaveCount(2);
  await expect(page.locator('.turno-mesa [data-dado-evento]')).toBeVisible();
  await page.screenshot({
    path: info.outputPath('dados-bando-568x320.png'),
    animations: 'disabled',
  });
});

for (const [left, right] of [
  [44, 0],
  [44, 44],
  [0, 44],
] as const) {
  test(`paisagem respeita área segura esquerda ${left} e direita ${right}`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width: 568, height: 320 });
    await ir(page);
    const margens = { top: 8, right, bottom: 21, left };
    await page.locator('.mesa').evaluate((mesa, area) => {
      for (const [lado, valor] of Object.entries(area))
        (mesa as HTMLElement).style.setProperty(`--mesa-safe-${lado}`, `${valor}px`);
    }, margens);
    const segura = async (alvo: Locator) => {
      const r = await caixaNaTela(alvo);
      expect(r.x).toBeGreaterThanOrEqual(left - 1);
      expect(r.y).toBeGreaterThanOrEqual(margens.top - 1);
      expect(r.x + r.width).toBeLessThanOrEqual(568 - right + 1);
      expect(r.y + r.height).toBeLessThanOrEqual(320 - margens.bottom + 1);
    };
    for (const nome of recursos) await segura(botaoRecurso(page, nome));
    await segura(page.getByTestId('acao-principal'));
    await segura(page.getByRole('button', { name: 'Aproximar mapa' }));
    await segura(page.getByRole('button', { name: 'Afastar mapa' }));
    const galeria = await abrirDevelops(page);
    await segura(galeria);
    await carta(galeria, 'Pepita').tap();
    const detalhe = consulta(page, 'Pepita');
    await segura(detalhe);
    await segura(detalhe.getByRole('button', { name: jogar }));
    await segura(detalhe.getByRole('button', { name: /^Voltar/i }));
    await paginaSemRolagem(page);
    await page.screenshot({
      path: info.outputPath(`area-segura-${left}-${right}.png`),
      animations: 'disabled',
    });
    if (left === 44 && right === 0) {
      await voltar(detalhe);
      await voltar(galeria);
      await page.getByRole('button', { name: 'Voltar ao saguão', exact: true }).tap();
      const saida = consulta(page, 'Voltar ao saguão');
      await segura(saida);
      await page.screenshot({
        path: info.outputPath('menu-online-568x320.png'),
        animations: 'disabled',
      });
      await page.keyboard.press('Escape');
      await expect(saida).toBeHidden();
    }
  });
}

test('menu local cancela saída e reinício, confirma reinício e volta ao saguão com confirmação', async ({
  page,
}, info) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Jogar neste aparelho', exact: true }).tap();
  await page.getByLabel('Estilo do arquipélago').selectOption('terraFirme');
  await page.getByLabel('Código do mapa', { exact: true }).fill('H');
  await page.getByRole('button', { name: 'Começar a partida', exact: true }).tap();
  const mesa = page.locator('.mesa');
  await expect(mesa).toBeVisible();
  const guia = page.getByRole('button', { name: 'Guia', exact: true });
  await guia.tap();
  await expect(consulta(page, 'Guia')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(consulta(page, 'Guia')).toBeHidden();
  const configuracoes = page.getByRole('button', { name: 'Configurações', exact: true });
  await configuracoes.tap();
  const menu = consulta(page, 'Configurações');
  await expect(menu).toBeVisible();
  await page.screenshot({
    path: info.outputPath('menu-local-375x812.png'),
    animations: 'disabled',
  });
  const reiniciar = menu.getByRole('button', { name: 'Reiniciar partida', exact: true });
  await reiniciar.tap();
  const reinicio = consulta(page, 'Reiniciar partida');
  await expect(reinicio.getByRole('button', { name: 'Confirmar reinício' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(reinicio).toBeHidden();
  await expect(menu.getByRole('heading', { name: 'Configurações' })).toBeFocused();
  await reiniciar.tap();
  await reinicio.getByRole('button', { name: 'Confirmar reinício' }).tap();
  await expect(reinicio).toBeHidden();
  await expect(mesa).toHaveAttribute('data-fase', 'preparacao');

  await configuracoes.tap();
  const sair = menu.getByRole('button', { name: /Sair|Voltar ao saguão/i });
  await sair.tap();
  const saida = consulta(page, 'Voltar ao saguão');
  await expect(saida.getByRole('button', { name: 'Confirmar saída' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(saida).toBeHidden();
  await expect(menu.getByRole('heading', { name: 'Configurações' })).toBeFocused();
  await sair.tap();
  await saida.getByRole('button', { name: 'Confirmar saída' }).tap();
  await expect(mesa).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Jogar neste aparelho', exact: true }),
  ).toBeVisible();
});

test('Meus números fecha o Guia, destaca terrenos e devolve foco ao mapa', async ({ page }) => {
  await ir(page);
  const mapa = page.locator('.mapa-svg');
  const turno = await page.locator('.mesa').getAttribute('data-evento');
  await page.getByRole('button', { name: 'Guia', exact: true }).tap();
  const guia = consulta(page, 'Guia');
  const primeiroNumero = guia
    .getByRole('group', { name: 'Meus números' })
    .getByRole('button')
    .first();
  await expect(primeiroNumero).toBeVisible();
  await primeiroNumero.tap();
  await expect(guia).toBeHidden();
  await expect(mapa).toBeFocused();
  await expect(mapa.locator('.numero-consultado').first()).toBeVisible();
  await expect(page.locator('.mesa')).toHaveAttribute('data-evento', turno!);
  await paginaSemRolagem(page);
});
