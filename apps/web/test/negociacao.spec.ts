import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { jogarUmaAcao } from './partida';

async function abrirCenario(pagina: Page, nome: string): Promise<void> {
  pagina.setDefaultTimeout(10_000);
  await pagina.goto(`/test/cenarios.html?cenario=${nome}`);
  await expect(pagina.locator('.mesa')).toBeVisible();
}

async function propor(pagina: Page, nome: 'negociarRecusas' | 'negociarAceite'): Promise<void> {
  await abrirCenario(pagina, nome);
  await pagina.getByRole('button', { name: 'Abrir ações', exact: true }).tap();
  await pagina.locator('button[data-acao="proporTroca"]').tap();
  const quantidades = pagina.locator('#formulario-acao .quantidades');
  await quantidades
    .nth(0)
    .getByRole('button', { name: /^Aumentar Madeira / })
    .tap();
  await quantidades
    .nth(0)
    .getByRole('button', { name: /^Aumentar Madeira / })
    .tap();
  await quantidades
    .nth(1)
    .getByRole('button', { name: /^Aumentar Pedra / })
    .tap();
  await pagina.getByTestId('acao-principal').tap();
  await expect(pagina.locator('.mesa')).toHaveAttribute('data-fase', 'troca');
  await expect(pagina.locator('.folha-mesa')).toHaveClass(/aberta/);
}

async function conferirControles(pagina: Page): Promise<void> {
  const pequenos = await pagina.locator('.folha-mesa button').evaluateAll((botoes) =>
    botoes
      .filter(
        (botao) => botao.getClientRects().length && getComputedStyle(botao).visibility !== 'hidden',
      )
      .flatMap((botao) => {
        const caixa = botao.getBoundingClientRect();
        return caixa.width < 43.9 || caixa.height < 43.9 ? [botao.textContent] : [];
      }),
  );
  expect(pequenos).toEqual([]);
  await expect(pagina.getByTestId('acao-principal')).toBeInViewport();
  expect(
    await pagina.evaluate(() => ({
      altura: document.documentElement.scrollHeight,
      largura: document.documentElement.scrollWidth,
    })),
  ).toEqual({ altura: 812, largura: 375 });
}

test('proponente encerra pelos controles a troca recusada pelos dois bots em 375×812', async ({
  page,
}) => {
  await propor(page, 'negociarRecusas');
  const folha = page.locator('.folha-mesa');
  await expect(folha).toContainText('Bento');
  await expect(folha).toContainText('Clara');
  await expect(folha.getByText('Recusou', { exact: true })).toHaveCount(2);
  await expect(folha.locator('.negociacao-troca .brasao')).toHaveCount(2);
  await expect(page.getByTestId('acao-principal')).toHaveText('Encerrar negociação');
  await expect(page.locator('.barra-mesa')).toContainText(/recus/i);
  await conferirControles(page);

  // Fechar por ✕ conserva a decisão na barra e no comando ao alcance do polegar.
  await folha.getByRole('button', { name: 'Fechar painel', exact: true }).tap();
  await expect(folha).not.toHaveClass(/aberta/);
  await expect(page.getByTestId('acao-principal')).not.toHaveText('Explorar e planejar');
  await page.getByTestId('acao-principal').tap();
  await expect(folha).toHaveClass(/aberta/);
  await page.getByTestId('acao-principal').tap();
  await expect(page.locator('.mesa')).toHaveAttribute('data-fase', 'acoes');
  await expect(page.getByTestId('acao-principal')).toHaveText('Encerrar turno');
  await expect(page.locator('.erro-mesa')).toHaveCount(0);
});

test('proponente fecha com quem aceitou depois de recolher a folha por arraste', async ({
  page,
}) => {
  await propor(page, 'negociarAceite');
  const folha = page.locator('.folha-mesa');
  await expect(folha.getByText('Aceitou', { exact: true })).toHaveCount(1);
  await expect(folha.getByText('Recusou', { exact: true })).toHaveCount(1);
  await expect(page.getByTestId('acao-principal')).toHaveText('Fechar troca com Bento');
  await conferirControles(page);
  const puxador = folha.locator('.puxador');
  const caixa = await puxador.boundingBox();
  expect(caixa).not.toBeNull();
  await page.mouse.move(caixa!.x + caixa!.width / 2, caixa!.y + caixa!.height / 2);
  await page.mouse.down();
  await page.mouse.move(caixa!.x + caixa!.width / 2, caixa!.y + 120, { steps: 5 });
  await page.mouse.up();
  await expect(folha).not.toHaveClass(/aberta/);
  await expect(page.getByTestId('acao-principal')).not.toHaveText('Explorar e planejar');
  expect(await jogarUmaAcao(page)).toBe(true);
  await expect(page.locator('.mesa')).toHaveAttribute('data-fase', 'acoes');
  expect(JSON.parse((await page.locator('.mesa').getAttribute('data-ultimo-comando'))!)).toEqual({
    jogador: 0,
    tipo: 'fecharTroca',
    parceiro: 1,
  });
  await expect(page.getByTestId('acao-principal')).toHaveText('Encerrar turno');
  await expect(page.locator('.erro-mesa')).toHaveCount(0);
});

test('quem responde vê quem propôs e espera a decisão dele após responder', async ({ page }) => {
  await abrirCenario(page, 'troca');
  await expect(page.locator('.folha-mesa')).toHaveClass(/aberta/);
  await expect(page.locator('.barra-mesa')).toContainText('Bento');
  await page.getByRole('button', { name: 'Recusar', exact: true }).tap();
  await expect(page.locator('.barra-mesa')).toContainText(/aguardando.*Bento/i);
  await expect(page.getByTestId('acao-principal')).toContainText(/aguardando.*Bento/i);
  await expect(page.getByRole('button', { name: 'Recusar', exact: true })).toHaveCount(0);
  await expect(page.locator('.mesa')).toHaveAttribute('data-fase', 'troca');
});

test('registra referências de negociação recusada e aceita em celular e computador', async ({
  page,
}) => {
  const pasta = fileURLToPath(new URL('./referencias/', import.meta.url));
  await mkdir(pasta, { recursive: true });
  for (const [width, height] of [
    [375, 812],
    [1280, 800],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const nome of ['negociacaoRecusada', 'negociacaoAceita']) {
      await abrirCenario(page, nome);
      await expect(page.locator('.folha-mesa')).toHaveClass(/aberta/);
      await page.evaluate(async () => {
        await document.fonts.ready;
        const fontes = new Set([
          ...[...document.images].map((imagem) => imagem.src),
          ...[...document.querySelectorAll('svg image')].map((imagem) =>
            imagem.getAttribute('href'),
          ),
        ]);
        await Promise.all(
          [...fontes]
            .filter((fonte): fonte is string => !!fonte)
            .map(async (src) => {
              const imagem = new Image();
              imagem.src = src;
              await imagem.decode();
            }),
        );
      });
      await page.screenshot({
        path: `${pasta}${nome}-${width}x${height}.png`,
        animations: 'disabled',
      });
    }
  }
});
