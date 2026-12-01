import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { jogarUmaAcao, observarPartidaPublica } from './partida';

async function dimensoes(page: Page) {
  const medidas = await page.evaluate(() => ({
    altura: document.documentElement.scrollHeight,
    largura: document.documentElement.scrollWidth,
    tela: innerHeight,
    lado: innerWidth,
    x: scrollX,
    y: scrollY,
  }));
  expect(medidas.altura).toBeLessThanOrEqual(medidas.tela + 1);
  expect(medidas.largura).toBeLessThanOrEqual(medidas.lado + 1);
  expect([medidas.x, medidas.y]).toEqual([0, 0]);
  const pequenos = await page.locator('button, select, input, summary').evaluateAll((elementos) =>
    elementos
      .filter((e) => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
      .flatMap((e) => {
        const r = e.getBoundingClientRect();
        return r.width < 43.9 || r.height < 43.9
          ? [
              {
                nome: e.getAttribute('aria-label') ?? e.textContent,
                largura: r.width,
                altura: r.height,
              },
            ]
          : [];
      }),
  );
  expect(pequenos).toEqual([]);
}
async function prepararLocal(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Jogar neste aparelho', exact: true }).click();
  await page.getByLabel('Estilo do arquipélago').selectOption('terraFirme');
  await page.getByLabel('Código do mapa', { exact: true }).fill('H');
  await expect(page.getByRole('img', { name: 'Prévia do arquipélago' })).toBeVisible();
}
async function criarSala(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Jogar com amigos', exact: true }).click();
  await page.getByLabel('Seu nome na mesa').fill(`Ana${Date.now().toString(36)}`);
  await page.getByRole('button', { name: 'Criar sala', exact: true }).click();
  await page.getByRole('button', { name: 'Criar sala', exact: true }).click();
  await expect(page.locator('.espera-convite strong')).toBeVisible();
}

test('preparação local oferece sete estilos, descrição e três níveis por bot', async ({ page }) => {
  await prepararLocal(page);
  const estilos = page.getByLabel('Estilo do arquipélago');
  await expect(estilos.locator('option')).toHaveCount(7);
  for (const estilo of [
    'sorteado',
    'marAberto',
    'terraFirme',
    'ilhasIrmas',
    'cordilheira',
    'passagem',
    'sertao',
  ]) {
    await estilos.selectOption(estilo);
    await expect(page.getByRole('img', { name: 'Prévia do arquipélago' })).toBeVisible();
    await expect(page.locator('.preparacao-mapa > .preparacao-ajuda').first()).not.toBeEmpty();
  }
  const niveis = page.locator('.preparacao-bots select');
  await expect(niveis).toHaveCount(2);
  await niveis.nth(0).selectOption('facil');
  await niveis.nth(1).selectOption('dificil');
  await expect(niveis.nth(0)).toHaveValue('facil');
  await expect(niveis.nth(1)).toHaveValue('dificil');
  await expect(page.getByRole('button', { name: 'Começar a partida' })).toBeInViewport();
  await dimensoes(page);
});

test('o mesmo código, tamanho e estilo produzem a mesma prévia em duas sessões', async ({
  page,
  browser,
}) => {
  const contexto = await browser.newContext({
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1280, height: 800 },
    isMobile: false,
    hasTouch: false,
  });
  const outra = await contexto.newPage();
  try {
    await prepararLocal(page);
    await prepararLocal(outra);
    const desenho = () => page.locator('.preparacao-desenho svg').innerHTML();
    expect(await desenho()).toBe(await outra.locator('.preparacao-desenho svg').innerHTML());
    const antes = await desenho();
    await page.getByRole('button', { name: 'Sortear outro', exact: true }).tap();
    await expect(page.getByLabel('Código do mapa', { exact: true })).not.toHaveValue('H');
    await expect.poll(desenho).not.toBe(antes);
    await page.getByLabel('Código do mapa', { exact: true }).fill('H');
    await expect.poll(desenho).toBe(antes);
    await page.getByLabel('Código do mapa', { exact: true }).fill('ZZZZZZZ');
    await expect(page.getByLabel('Código do mapa', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await dimensoes(page);
    await dimensoes(outra);
  } finally {
    await contexto.close();
  }
});

test('online informa Difícil desabilitado e permite escolher nível antes e depois de preencher', async ({
  page,
}) => {
  await criarSala(page);
  const novos = page.getByLabel('Nível dos novos bots');
  await expect(novos.locator('option[value="dificil"]')).toBeDisabled();
  await expect(
    page.getByText('Difícil está disponível só em “Jogar neste aparelho” por enquanto.'),
  ).toBeVisible();
  await novos.selectOption('facil');
  await page.getByRole('button', { name: 'Completar lugares livres com bots', exact: true }).tap();
  const bots = page.locator('.espera-tripulacao select');
  await expect(bots).toHaveCount(2);
  await expect(bots.nth(0)).toHaveValue('facil');
  await expect(bots.nth(1)).toHaveValue('facil');
  await bots.nth(1).selectOption('normal');
  await expect(bots.nth(1)).toHaveValue('normal');
  await expect(bots.nth(0).locator('option[value="dificil"]')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Iniciar partida', exact: true })).toBeInViewport();
  const cores = await page.locator('.espera-cores button').evaluateAll((botoes) =>
    botoes.map((b) => ({
      fundo: getComputedStyle(b).backgroundColor,
      opacidade: getComputedStyle(b).opacity,
      brasao: b.querySelector('svg') !== null,
    })),
  );
  expect(new Set(cores.map((c) => c.fundo)).size).toBe(6);
  expect(cores.every((c) => c.opacidade === '1' && c.brasao)).toBe(true);
  await dimensoes(page);
});

test('faixa abre placar e estatística mostra somas, barras e total', async ({ page }) => {
  await page.goto('/test/cenarios.html?cenario=acoes');
  await page.getByRole('button', { name: /^Resumo dos jogadores/ }).tap();
  const dados = page.locator('.folha-conteudo .estatistica-dados');
  await expect(dados).toBeVisible();
  await expect(dados).toContainText('39 rolagens');
  await expect(dados.locator('li')).toHaveCount(11);
  await expect(dados.getByLabel('Soma 7: 8 vezes')).toBeVisible();
  await dimensoes(page);
});

test('resumo final revela pontos, usa brasões e registra a vitória no gráfico', async ({
  page,
}) => {
  await page.goto('/test/cenarios.html?cenario=fim');
  await expect(page.locator('.fim-partida')).toBeVisible();
  await expect(page.locator('.fim-partida h1, .fim-partida h2').first()).toContainText('Ana');
  await expect(page.locator('.fim-partida .placar .brasao')).toHaveCount(3);
  await expect(
    page.getByRole('img', {
      name: 'Evolução dos pontos de cada jogador, incluindo a pontuação final revelada',
    }),
  ).toBeVisible();
  await expect(page.locator('.evolucao-pontos [data-serie-jogador]')).toHaveCount(3);
  await page.getByText('Ver valores por turno', { exact: true }).tap();
  await expect(page.locator('.tabela-pontos tbody tr').last()).toContainText('Final');
  await expect(page.getByRole('button', { name: 'Nova expedição', exact: true })).toBeInViewport();
  await dimensoes(page);
});

test('desfazer local restaura a construção, os recursos e o cursor pelos controles', async ({
  page,
}) => {
  await observarPartidaPublica(page);
  await prepararLocal(page);
  await page.getByRole('button', { name: 'Começar a partida', exact: true }).tap();
  await expect(page.locator('.mesa')).toBeVisible();
  let desfez = false;
  for (let passo = 0; passo < 400 && !desfez; passo++) {
    const antes = {
      evento: await page.locator('.mesa').getAttribute('data-evento'),
      mao: await page.locator('.mao').innerText(),
    };
    const agiu = await jogarUmaAcao(page);
    const desfazer = page.getByRole('button', { name: 'Desfazer', exact: true });
    if (agiu && (await desfazer.count())) {
      await expect(desfazer).toBeInViewport();
      await desfazer.tap();
      await expect(page.locator('.mesa')).toHaveAttribute('data-evento', antes.evento!);
      await expect(page.locator('.mao')).toHaveText(antes.mao, { useInnerText: true });
      await expect(desfazer).toHaveCount(0);
      desfez = true;
    } else if (!agiu) {
      await page.waitForFunction(
        (n) => document.querySelector('.mesa')?.getAttribute('data-evento') !== n,
        antes.evento,
      );
    }
  }
  expect(desfez, 'A partida deve alcançar e desfazer uma construção segura.').toBe(true);
  await dimensoes(page);
});

test('registra referências T8 de preparação, prévia, estatística e resumo nas duas telas', async ({
  page,
}) => {
  const pasta = fileURLToPath(new URL('./referencias/', import.meta.url));
  await mkdir(pasta, { recursive: true });
  for (const [width, height] of [
    [375, 812],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    await prepararLocal(page);
    await dimensoes(page);
    await page.screenshot({
      path: `${pasta}preparacao-${width}x${height}.png`,
      animations: 'disabled',
    });
    await page.locator('.preparacao-bots').scrollIntoViewIfNeeded();
    await dimensoes(page);
    await page.screenshot({
      path: `${pasta}preparacao-niveis-${width}x${height}.png`,
      animations: 'disabled',
    });
    for (const nome of ['espera', 'acoes', 'fim']) {
      await page.goto(`/test/cenarios.html?cenario=${nome}`);
      if (nome === 'espera') {
        await expect(page.getByRole('img', { name: 'Prévia do arquipélago' })).toBeVisible();
        await page.locator('.espera-cores').scrollIntoViewIfNeeded();
        await dimensoes(page);
        await page.screenshot({
          path: `${pasta}espera-cores-${width}x${height}.png`,
          animations: 'disabled',
        });
        await page.locator('.preparacao-mapa').scrollIntoViewIfNeeded();
      } else await expect(page.locator('.mesa')).toBeVisible();
      if (nome === 'acoes') {
        await page.getByRole('button', { name: /^Resumo dos jogadores/ }).click();
        await page.locator('.folha-conteudo .estatistica-dados').scrollIntoViewIfNeeded();
      }
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => i.decode()));
      });
      await dimensoes(page);
      await page.screenshot({
        path: `${pasta}${nome === 'acoes' ? 'estatistica' : nome === 'fim' ? 'resumo-final' : 'espera-previa'}-${width}x${height}.png`,
        animations: 'disabled',
      });
    }
  }
});
