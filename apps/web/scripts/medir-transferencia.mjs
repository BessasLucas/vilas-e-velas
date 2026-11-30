import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

// Executar contra o build de produção servido por `npm run preview --workspace @vivelas/web`.
const origem = process.env.MESA_URL ?? 'http://127.0.0.1:4173';
const navegador = await chromium.launch({ headless: true });
try {
  const contexto = await navegador.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const pagina = await contexto.newPage();
  const protocolo = await contexto.newCDPSession(pagina);
  await protocolo.send('Network.enable');
  await protocolo.send('Network.setCacheDisabled', { cacheDisabled: true });
  await protocolo.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: 1_600_000 / 8,
    uploadThroughput: 750_000 / 8,
  });
  let transferidos = 0;
  protocolo.on('Network.loadingFinished', ({ encodedDataLength }) => {
    transferidos += encodedDataLength;
  });
  await pagina.goto(origem);
  await pagina.getByRole('button', { name: 'Jogar neste aparelho', exact: true }).tap();
  await pagina.getByRole('button', { name: 'Começar a partida', exact: true }).tap();
  await pagina.locator('.mesa').waitFor();
  await pagina.evaluate(async () => {
    const urls = [...document.querySelectorAll('svg image')]
      .map((i) => i.getAttribute('href'))
      .filter(Boolean);
    await Promise.all(
      [...new Set(urls)].map(
        (src) =>
          new Promise((resolve) => {
            const imagem = new Image();
            imagem.onload = imagem.onerror = resolve;
            imagem.src = src;
          }),
      ),
    );
    await document.fonts.ready;
  });
  await pagina.waitForLoadState('networkidle');
  const resultado = {
    origem,
    viewport: '375×812',
    densidade: 2,
    navegador: navegador.version(),
    rede: '1,6 Mbps / 150 ms',
    bytesPrimeiroDesenho: transferidos,
    dentroDoOrcamento: transferidos <= 1_500_000,
  };
  await writeFile(
    new URL('../test/transferencia.json', import.meta.url),
    JSON.stringify(resultado, null, 2) + '\n',
  );
  console.log(JSON.stringify(resultado));
  if (!resultado.dentroDoOrcamento) process.exitCode = 1;
} finally {
  await navegador.close();
}
