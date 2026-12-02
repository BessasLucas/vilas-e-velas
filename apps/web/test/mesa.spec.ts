import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { jogarAteFim, jogarUmaAcao, observarPartidaPublica } from './partida';

async function semRolagem(page: Page) {
  expect(
    await page.evaluate(() => ({
      altura: document.documentElement.scrollHeight,
      largura: document.documentElement.scrollWidth,
      tela: innerHeight,
      lado: innerWidth,
    })),
  ).toEqual({ altura: 812, largura: 375, tela: 812, lado: 375 });
}
async function cenario(page: Page, nome: string, ferramentas = false) {
  await page.goto(`/test/cenarios.html?cenario=${nome}${ferramentas ? '&ferramentas=1' : ''}`);
  await expect(page.locator('.mesa')).toBeVisible();
}
async function abrirAcoes(page: Page) {
  await page.getByRole('button', { name: 'Abrir ações', exact: true }).tap();
  await expect(page.locator('.grupos-acoes')).toBeVisible();
}

test('a troca responde em um toque e mantém os dois botões ao alcance', async ({ page }) => {
  await cenario(page, 'troca');
  await expect(page.getByText('Lugar', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Confirmar/ })).toHaveCount(0);
  for (const nome of ['Recusar', 'Aceitar']) {
    const botao = page.getByRole('button', { name: nome, exact: true });
    await expect(botao).toBeInViewport();
    const caixa = await botao.boundingBox();
    expect(caixa!.height).toBeGreaterThanOrEqual(56);
  }
  await expect(page.locator('.oferta-proponente .brasao')).toBeVisible();
  expect(await jogarUmaAcao(page)).toBe(true);
  await expect(page.locator('.oferta-troca')).toHaveCount(0);
  await expect(page.locator('.erro-mesa')).toHaveCount(0);
});

test('ações abrem até 60% da tela, ampliam por arraste e agrupam o banco', async ({ page }) => {
  await cenario(page, 'acoes');
  await abrirAcoes(page);
  const folha = page.locator('.folha-mesa');
  expect((await folha.boundingBox())!.height).toBeLessThanOrEqual(812 * 0.6 + 1);
  const puxador = page.getByRole('button', { name: 'Ampliar painel de ações' });
  const caixa = (await puxador.boundingBox())!;
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await page.mouse.down();
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y - 100, { steps: 5 });
  await page.mouse.up();
  await expect(folha).toHaveClass(/ampliada/);
  expect((await folha.boundingBox())!.height).toBeGreaterThan(812 * 0.6);
  await page.getByRole('button', { name: 'Banco e entrepostos', exact: false }).tap();
  await expect(page.locator('.seletor-banco')).toBeVisible();
  await page
    .locator('.recursos-banco')
    .first()
    .getByRole('button', { name: /^Madeira/ })
    .tap();
  await page
    .locator('.recursos-banco')
    .nth(1)
    .getByRole('button', { name: 'Barro', exact: true })
    .tap();
  await expect(page.locator('.resumo-banco')).toContainText('Entrego');
  await expect(page.locator('.resumo-banco')).toContainText('Recebo');
  await page.getByTestId('acao-principal').tap();
  await expect(page.locator('.erro-mesa')).toHaveCount(0);
  await semRolagem(page);
});

test('partida local completa em 375×812 com toque e controles da mesa', async ({ page }) => {
  const erros: string[] = [];
  page.on('pageerror', (erro) => erros.push(erro.message));
  await observarPartidaPublica(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Jogar neste aparelho', exact: true }).tap();
  await page.getByLabel('Estilo do arquipélago').selectOption('terraFirme');
  await page.getByLabel('Código do mapa', { exact: true }).fill('H');
  await page.getByRole('button', { name: /Bando/ }).tap();
  await page.getByRole('button', { name: /Contratos/ }).tap();
  await page.getByRole('button', { name: 'Começar a partida', exact: true }).tap();
  await expect(page.locator('.mesa')).toBeVisible();
  await jogarAteFim([page]);
  await expect(page.getByRole('button', { name: 'Nova expedição' })).toBeVisible();
  expect(erros).toEqual([]);
});

for (const nome of ['descarte', 'cavalaria', 'vitima', 'recurso', 'safra', 'troca']) {
  test(`a escolha ${nome} suspende uma construção em andamento`, async ({ page }) => {
    await cenario(page, 'acoes', true);
    await abrirAcoes(page);
    const construcao = page.locator('.acao[data-acao="construirLigacao"]:enabled').first();
    await construcao.tap();
    await expect(
      page.getByRole('button', { name: 'Escolher pela lista', exact: true }),
    ).toBeVisible();
    await page.getByText('Cenário de teste', { exact: true }).click();
    await page.getByLabel('Cenário de teste').selectOption(nome);
    await expect(page.locator('.mesa')).toHaveAttribute(
      'data-fase',
      (
        {
          descarte: 'descartar',
          cavalaria: 'cavalaria',
          vitima: 'roubar',
          recurso: 'escolher',
          safra: 'safra',
          troca: 'troca',
        } as Record<string, string>
      )[nome]!,
    );
    await expect(page.getByRole('button', { name: 'Abrir ações', exact: true })).toBeDisabled();
    await expect(page.locator('.narracao')).toBeDisabled();
    await expect(page.locator('.mao button')).toHaveCount(7);
    for (const botao of await page.locator('.mao button').all()) await expect(botao).toBeDisabled();
    await expect(page.locator('.lista-acoes')).toHaveCount(0);
    expect(await jogarUmaAcao(page)).toBe(true);
    await expect(page.locator('.erro-mesa')).toHaveCount(0);
    await semRolagem(page);
  });
}

test('todos os controles da mesa têm 44×44 pixels em todas as cenas', async ({ page }) => {
  for (const nome of [
    'fundacao',
    'acoes',
    'escolhaLugar',
    'descarte',
    'cavalaria',
    'vitima',
    'recurso',
    'safra',
    'troca',
    'negociacaoRecusada',
    'negociacaoAceita',
    'fim',
  ]) {
    await cenario(page, nome);
    if (nome === 'acoes') await abrirAcoes(page);
    const pequenos = await page
      .locator('.mesa button, .mesa select, .mesa input, .mesa summary, .mesa [role="button"]')
      .evaluateAll((elementos) =>
        elementos
          .filter((e) => {
            const estilo = getComputedStyle(e);
            return (
              estilo.visibility !== 'hidden' &&
              estilo.display !== 'none' &&
              e.getClientRects().length > 0
            );
          })
          .flatMap((e) => {
            const r = e.getBoundingClientRect();
            return r.width < 43.9 || r.height < 43.9
              ? [{ nome: e.getAttribute('aria-label') ?? e.textContent, w: r.width, h: r.height }]
              : [];
          }),
      );
    expect(pequenos, `Controles pequenos em ${nome}`).toEqual([]);
  }
});

test('a página não rola e o comando continua visível em todas as fases', async ({ page }) => {
  for (const nome of [
    'fundacao',
    'acoes',
    'escolhaLugar',
    'descarte',
    'cavalaria',
    'vitima',
    'recurso',
    'safra',
    'troca',
    'negociacaoRecusada',
    'negociacaoAceita',
    'fim',
  ]) {
    await cenario(page, nome);
    if (nome === 'acoes') await abrirAcoes(page);
    await semRolagem(page);
    if (nome !== 'fim') {
      const r = await page.getByTestId('acao-principal').boundingBox();
      expect(r).not.toBeNull();
      expect(r!.y + r!.height).toBeLessThanOrEqual(812);
      expect(r!.y).toBeGreaterThanOrEqual(650);
    }
  }
});

test('registra as dezoito referências de celular e computador', async ({ page }) => {
  const pasta = fileURLToPath(new URL('./referencias/', import.meta.url));
  await mkdir(pasta, { recursive: true });
  for (const [w, h] of [
    [375, 812],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width: w, height: h });
    for (const nome of [
      'entrada',
      'espera',
      'fundacao',
      'acoes',
      'escolhaLugar',
      'descarte',
      'cavalaria',
      'troca',
      'fim',
    ]) {
      await page.goto(nome === 'entrada' ? '/' : `/test/cenarios.html?cenario=${nome}`);
      await expect(
        page.locator(
          nome === 'entrada' ? '.saguao' : nome === 'espera' ? '.saguao-espera' : '.mesa',
        ),
      ).toBeVisible();
      if (nome === 'acoes') await abrirAcoes(page);
      await page.evaluate(async () => {
        await Promise.all([...document.images].map((i) => i.decode()));
        const fontes = [
          ...new Set(
            [...document.querySelectorAll('svg image')]
              .map((i) => i.getAttribute('href'))
              .filter((href): href is string => !!href),
          ),
        ];
        await Promise.all(
          fontes.map(async (src) => {
            const imagem = new Image();
            imagem.src = src;
            await imagem.decode();
          }),
        );
        await document.fonts.ready;
      });
      await page.screenshot({ path: `${pasta}${nome}-${w}x${h}.png`, animations: 'disabled' });
    }
  }
});

for (const painel of ['placar', 'historico', 'mao'] as const) {
  test(`uma decisão obrigatória fecha o painel de ${painel}`, async ({ page }) => {
    await cenario(page, 'acoes', true);
    if (painel === 'placar')
      await page
        .locator('.barra-mesa')
        .getByRole('button', { name: 'Casas da expedição', exact: true })
        .tap();
    if (painel === 'historico') await page.locator('.narracao').tap();
    const develops = page.getByRole('dialog', { name: 'Develops', exact: true });
    const cenarios = page.getByLabel('Cenário de teste');
    if (painel === 'mao') {
      await page.locator('.mao').getByRole('button', { name: 'Suas cartas', exact: true }).tap();
      await expect(develops).toBeVisible();
      // A troca de fotografia simula um avanço do transporte com a mesa modal.
      await cenarios.evaluate((elemento) => {
        const seletor = elemento as HTMLSelectElement;
        seletor.value = 'descarte';
        seletor.dispatchEvent(new Event('change', { bubbles: true }));
      });
    } else {
      await expect(page.locator('.folha-mesa')).toHaveClass(/aberta/);
      await page.getByText('Cenário de teste', { exact: true }).tap();
      await cenarios.selectOption('descarte');
    }
    await expect(page.locator('.mesa')).toHaveAttribute('data-fase', 'descartar');
    await expect(page.locator('#formulario-acao .quantidades')).toBeVisible();
    await expect(page.locator('.diario')).toHaveCount(0);
    await expect(develops).toBeHidden();
    expect(await jogarUmaAcao(page)).toBe(true);
    await semRolagem(page);
  });
}

test('os alvos têm 44 pixels no zoom útil e a visão geral só aproxima regiões', async ({
  page,
}) => {
  await cenario(page, 'fundacao');
  for (const controle of [
    'Afastar mapa',
    'Afastar mapa',
    'Aproximar mapa',
    'Aproximar mapa',
    'Aproximar mapa',
  ]) {
    await page.getByRole('button', { name: controle, exact: true }).tap();
    const tamanhos = await page.locator('[data-alvo]').evaluateAll((alvos) =>
      alvos.map((alvo) => {
        const caixa = alvo.getBoundingClientRect();
        return { largura: caixa.width, altura: caixa.height };
      }),
    );
    const geral = (await page.locator('.mapa').getAttribute('data-visao-geral')) === 'true';
    if (geral) expect(tamanhos).toHaveLength(0);
    else expect(tamanhos.length).toBeGreaterThan(0);
    for (const tamanho of tamanhos) {
      expect(tamanho.largura).toBeGreaterThanOrEqual(43.9);
      expect(tamanho.altura).toBeGreaterThanOrEqual(43.9);
    }
  }
  await page.locator('.mapa-svg').press('0');
  await expect(page.locator('.mapa')).toHaveAttribute('data-visao-geral', 'true');
  await expect(page.locator('[data-alvo]')).toHaveCount(0);
  const regiao = await page.locator('[data-terreno]').evaluateAll((elementos) => {
    const mapa = document.querySelector('.mapa-svg')!.getBoundingClientRect();
    return elementos
      .map((elemento) => {
        const caixa = elemento.getBoundingClientRect();
        return { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 };
      })
      .find(
        (p) => p.x > 25 && p.x < innerWidth - 80 && p.y > mapa.y + 115 && p.y < mapa.bottom - 75,
      );
  });
  expect(regiao).toBeDefined();
  const evento = await page.locator('.mesa').getAttribute('data-evento');
  await page.touchscreen.tap(regiao!.x, regiao!.y);
  await expect(page.locator('.mapa')).toHaveAttribute('data-visao-geral', 'false');
  await expect(page.locator('.mesa')).toHaveAttribute('data-evento', evento!);
  expect(await page.locator('[data-alvo]').count()).toBeGreaterThan(0);
  await semRolagem(page);
});

test('um toque entre alvos próximos aproxima o mapa sem escolher pelo jogador', async ({
  page,
}) => {
  await cenario(page, 'fundacao');
  const escalaAntes = Number(await page.locator('.mapa').getAttribute('data-camera-escala'));
  const ponto = await page.locator('[data-alvo]').evaluateAll((elementos) => {
    const alvos = elementos.map((elemento) => {
      const caixa = elemento.getBoundingClientRect();
      return { x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 };
    });
    const mapa = document.querySelector('.mapa-svg')!.getBoundingClientRect();
    for (const [indice, a] of alvos.entries()) {
      for (const b of alvos.slice(indice + 1)) {
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        if (x < 25 || x > innerWidth - 75 || y < mapa.y + 115 || y > mapa.bottom - 75) continue;
        const proximos = alvos
          .filter((alvo) => Math.abs(alvo.x - x) <= 22 && Math.abs(alvo.y - y) <= 22)
          .map((alvo) => Math.hypot(alvo.x - x, alvo.y - y))
          .sort((um, outro) => um - outro);
        if (proximos.length >= 2 && proximos[1]! - proximos[0]! < 6) return { x, y };
      }
    }
    return null;
  });
  expect(
    ponto,
    'A fundação apresenta pontos suficientemente próximos para verificar o desempate.',
  ).not.toBeNull();
  const evento = await page.locator('.mesa').getAttribute('data-evento');
  await page.touchscreen.tap(ponto!.x, ponto!.y);
  await expect(page.locator('.mapa-aviso')).toContainText('Lugares próximos');
  expect(Number(await page.locator('.mapa').getAttribute('data-camera-escala'))).toBeGreaterThan(
    escalaAntes,
  );
  await expect(page.locator('.cartao-confirmacao')).toHaveCount(0);
  await expect(page.locator('.mesa')).toHaveAttribute('data-evento', evento!);
  await semRolagem(page);
});
