import { strict as assert } from 'node:assert';
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { abrirCache, assinarEntradas } from './cache-imagens.mjs';

async function preparar(t) {
  const pasta = await mkdtemp(join(tmpdir(), 'vivelas-arte-'));
  t.after(() => rm(pasta, { recursive: true, force: true }));
  const fonte = join(pasta, 'fonte.txt');
  await writeFile(fonte, 'arte original');
  const assinatura = await assinarEntradas([fonte], 'receita-1');
  return { pasta, fonte, assinatura };
}

test('reutiliza os arquivos e o manifesto sem alterar suas datas', async (t) => {
  const { pasta, assinatura } = await preparar(t);
  const cache = await abrirCache(pasta, assinatura);
  assert.equal(await cache.completo(), false);
  await writeFile(join(pasta, 'mapa.webp'), 'derivado');
  await cache.registrar('mapa.webp', { largura: 128, altura: 90 });
  await cache.concluir();
  const antes = await Promise.all(
    ['mapa.webp', 'geracao.json'].map((nome) => stat(join(pasta, nome))),
  );
  const retomado = await abrirCache(pasta, assinatura);
  assert.equal(await retomado.completo(), true);
  assert.equal((await retomado.ler('mapa.webp')).largura, 128);
  await retomado.concluir();
  const depois = await Promise.all(
    ['mapa.webp', 'geracao.json'].map((nome) => stat(join(pasta, nome))),
  );
  assert.deepEqual(
    depois.map((arquivo) => arquivo.mtimeMs),
    antes.map((arquivo) => arquivo.mtimeMs),
  );
});

test('arquivo ausente pede reparo e conserva os demais derivados', async (t) => {
  const { pasta, assinatura } = await preparar(t);
  const cache = await abrirCache(pasta, assinatura);
  for (const nome of ['casa.webp', 'barco.webp']) {
    await writeFile(join(pasta, nome), nome);
    await cache.registrar(nome);
  }
  await cache.concluir();
  await rm(join(pasta, 'casa.webp'));
  const retomado = await abrirCache(pasta, assinatura);
  assert.equal(await retomado.completo(), false);
  assert.equal(await retomado.ler('casa.webp'), null);
  assert.ok(await retomado.ler('barco.webp'));
  await writeFile(join(pasta, 'casa.webp'), 'casa.webp');
  await retomado.registrar('casa.webp');
  await retomado.concluir();
  assert.equal(await (await abrirCache(pasta, assinatura)).completo(), true);
});

test('mudança na fonte ou receita invalida a biblioteca mesmo com todos os arquivos presentes', async (t) => {
  const { pasta, fonte, assinatura } = await preparar(t);
  const cache = await abrirCache(pasta, assinatura);
  await writeFile(join(pasta, 'mapa.webp'), 'derivado');
  await cache.registrar('mapa.webp');
  await cache.concluir();
  await writeFile(fonte, 'arte alterada');
  for (const novaAssinatura of [
    await assinarEntradas([fonte], 'receita-1'),
    await assinarEntradas([fonte], 'receita-2'),
  ]) {
    assert.notEqual(novaAssinatura, assinatura);
    const retomado = await abrirCache(pasta, novaAssinatura);
    assert.equal(await retomado.completo(), false);
    assert.equal(await retomado.ler('mapa.webp'), null);
  }
  assert.equal(await readFile(join(pasta, 'mapa.webp'), 'utf8'), 'derivado');
});
