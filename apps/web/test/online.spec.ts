import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import type { MensagemCliente, MensagemServidor } from '@vivelas/protocolo';
import { jogarAteFim, jogarUmaAcao, observarPartidaPublica } from './partida';

type Fotografia = Extract<MensagemServidor, { tipo: 'bemVindo' | 'avanco' }>;

function observarMesa(pagina: Page) {
  const recebidas: MensagemServidor[] = [];
  const enviadas: MensagemCliente[] = [];
  pagina.on('websocket', (socket) => {
    if (!socket.url().includes('/api/partidas/')) return;
    socket.on('framereceived', ({ payload }) => {
      recebidas.push(JSON.parse(String(payload)) as MensagemServidor);
    });
    socket.on('framesent', ({ payload }) => {
      enviadas.push(JSON.parse(String(payload)) as MensagemCliente);
    });
  });
  return {
    recebidas,
    enviadas,
    fotografia: () =>
      [...recebidas]
        .reverse()
        .find(
          (mensagem): mensagem is Fotografia =>
            mensagem.tipo === 'bemVindo' || mensagem.tipo === 'avanco',
        ),
  };
}

async function prepararOnline(pagina: Page, navegador: Browser, computador = false) {
  const contextoRival = await navegador.newContext({
    viewport: computador ? { width: 1280, height: 800 } : { width: 375, height: 812 },
    isMobile: !computador,
    hasTouch: !computador,
    locale: 'pt-BR',
    reducedMotion: 'reduce',
  });
  const rival = await contextoRival.newPage();
  await observarPartidaPublica(pagina);
  await observarPartidaPublica(rival);
  const mesa = observarMesa(pagina);
  const mesaRival = observarMesa(rival);
  const sufixo = Date.now().toString(36);
  await pagina.goto('/');
  await pagina.getByRole('button', { name: 'Jogar com amigos', exact: true }).tap();
  await pagina.getByLabel('Seu nome na mesa').fill(`Ana${sufixo}`);
  await pagina.getByRole('button', { name: 'Criar sala', exact: true }).tap();
  await pagina.getByLabel('Lugares na mesa').selectOption('2');
  await pagina.getByLabel('Tempo por decisão').selectOption('180000');
  await pagina.getByRole('button', { name: /Bando/ }).tap();
  await pagina.getByRole('button', { name: /Contratos/ }).tap();
  await pagina.getByRole('button', { name: 'Criar sala', exact: true }).tap();
  await expect(pagina.locator('.espera-convite strong')).toBeVisible();
  // O anfitrião escolhe o mapa pela tela; a sorte privada do jogo continua no servidor.
  await pagina.getByLabel('Estilo do arquipélago').selectOption('terraFirme');
  await pagina.getByLabel('Código do mapa', { exact: true }).fill('H');
  await expect(pagina.locator('.preparacao-desenho')).toHaveAttribute('data-codigo-mapa', 'H');
  await expect(pagina.getByRole('img', { name: 'Prévia do arquipélago' })).toBeVisible();
  const codigo = (await pagina.locator('.espera-convite strong').innerText()).trim();
  await rival.goto(`http://127.0.0.1:5173/?sala=${codigo}`);
  await rival.getByLabel('Seu nome na mesa').fill(`Bia${sufixo}`);
  await rival.getByRole('button', { name: 'Entrar na sala', exact: true }).click();
  await expect(pagina.locator('.espera-tripulacao')).toContainText(`Bia${sufixo}`);
  await expect(rival.locator('.espera-tripulacao')).toContainText(`Ana${sufixo}`);
  await expect(rival.getByLabel('Código do mapa', { exact: true })).toHaveValue('H');
  await expect(rival.getByLabel('Estilo do arquipélago')).toHaveValue('terraFirme');
  await expect(rival.getByLabel('Estilo do arquipélago')).toBeDisabled();
  await pagina.getByRole('button', { name: 'Iniciar partida', exact: true }).tap();
  await expect(pagina.locator('.mesa')).toBeVisible();
  await expect(rival.locator('.mesa')).toBeVisible();
  await expect.poll(() => mesa.fotografia()?.visao?.fase).toBe('preparacao');
  await expect.poll(() => mesaRival.fotografia()?.visao?.fase).toBe('preparacao');
  return { rival, contextoRival, mesa, mesaRival };
}

test('partida online inteira em dois aparelhos, da fundação à vitória, pelos controles', async ({
  page,
  browser,
}) => {
  const { rival, contextoRival, mesa, mesaRival } = await prepararOnline(page, browser);
  try {
    await jogarAteFim([page, rival]);
    await expect.poll(() => mesa.fotografia()?.visao?.fase).toBe('fim');
    await expect.poll(() => mesaRival.fotografia()?.visao?.fase).toBe('fim');
    expect(mesa.fotografia()?.visao?.vencedor).toBe(mesaRival.fotografia()?.visao?.vencedor);
    expect(mesa.recebidas.filter((mensagem) => mensagem.tipo === 'recusa')).toEqual([]);
    expect(mesaRival.recebidas.filter((mensagem) => mensagem.tipo === 'recusa')).toEqual([]);
    await expect(page.getByRole('button', { name: 'Nova expedição' })).toBeVisible();
    await expect(rival.getByRole('button', { name: 'Nova expedição' })).toBeVisible();
  } finally {
    await contextoRival.close();
  }
});

test('partida online entre celular com toque e computador com mouse, da sala à vitória', async ({
  page,
  browser,
}) => {
  const { rival, contextoRival, mesa, mesaRival } = await prepararOnline(page, browser, true);
  try {
    await jogarAteFim([page, rival]);
    await expect.poll(() => mesa.fotografia()?.visao?.fase).toBe('fim');
    await expect.poll(() => mesaRival.fotografia()?.visao?.fase).toBe('fim');
    expect(mesa.fotografia()?.visao?.vencedor).toBe(mesaRival.fotografia()?.visao?.vencedor);
    expect(mesa.recebidas.filter((m) => m.tipo === 'recusa')).toEqual([]);
    expect(mesaRival.recebidas.filter((m) => m.tipo === 'recusa')).toEqual([]);
    await expect(page.getByRole('button', { name: 'Nova expedição' })).toBeVisible();
    await expect(rival.getByRole('button', { name: 'Nova expedição' })).toBeVisible();
  } finally {
    await contextoRival.close();
  }
});

test('a rede cai durante a partida e a mesa retoma os eventos perdidos', async ({
  page,
  browser,
}) => {
  const { rival, contextoRival, mesa, mesaRival } = await prepararOnline(page, browser);
  try {
    for (let passo = 0; passo < 4 && !mesaRival.fotografia()?.acoes.length; passo++) {
      expect(await jogarUmaAcao(page)).toBe(true);
    }
    await expect.poll(() => mesaRival.fotografia()?.acoes.length ?? 0).toBeGreaterThan(0);
    const ultimoAntes = mesa.fotografia()!.n;
    const quadroAntes = mesa.recebidas.length;
    await page.context().setOffline(true);
    await expect(
      page.getByText('Reconectando à mesa. Suas jogadas estão guardadas.', { exact: true }),
    ).toBeVisible();
    expect(await jogarUmaAcao(rival)).toBe(true);
    await expect.poll(() => mesaRival.fotografia()!.n).toBeGreaterThan(ultimoAntes);
    const ultimoDepois = mesaRival.fotografia()!.n;
    await page.context().setOffline(false);
    await expect.poll(() => mesa.fotografia()!.n).toBeGreaterThanOrEqual(ultimoDepois);
    const retomada = mesa.recebidas
      .slice(quadroAntes)
      .find((mensagem) => mensagem.tipo === 'bemVindo');
    expect(retomada?.tipo).toBe('bemVindo');
    if (retomada?.tipo !== 'bemVindo') throw new Error('reconexaoSemFotografia');
    expect(retomada.eventos.length).toBeGreaterThan(0);
    expect(retomada.eventos.every((evento) => evento.n > ultimoAntes)).toBe(true);
    expect(new Set(retomada.eventos.map((evento) => evento.n)).size).toBe(retomada.eventos.length);
    expect([...mesa.enviadas].reverse().find((mensagem) => mensagem.tipo === 'ola')).toMatchObject({
      desde: ultimoAntes,
    });
    await expect(page.locator('.mesa')).toBeVisible();
    await expect(
      page.getByText('Reconectando à mesa. Suas jogadas estão guardadas.', { exact: true }),
    ).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
    await contextoRival.close();
  }
});
