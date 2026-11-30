import sharp from 'sharp';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { abrirCache, assinarEntradas } from './cache-imagens.mjs';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const destino = resolve(raiz, 'apps/web/public/arte');
const densidades = [1, 2, 3];
const registros = [];
let geradas = 0;

// Somente caminhos de entrada conservam o vocabulário da edição herdada.
const terrenos = {
  pedreira: 'concreto',
  barreiro: 'minerio',
  campina: 'cereal',
  floresta: 'flora',
  pasto: 'comida',
  garimpo: 'ouro',
  deserto: 'vazio',
  mar: 'mar',
  charneca: 'charneca',
  rochedos: 'laje',
  praia: 'praia',
  recife: 'recife',
};
const mascaras = {
  casa: [
    'M191 73L398 8Q403 6 407 11L482 101 206 196 151 102 172 103 192 95Z',
    'M74 87L149 65 150 96 79 96Z M192 53L308 19 350 24 195 70Z',
    'M145 25L165 14 193 28 173 42Z',
    'M7 191L91 135 188 202 99 267Z',
  ],
  cabecote: [
    'M170 179L232 142 296 180 213 208Z M299 159L361 183 341 213 299 192Z',
    'M79 148Q92 144 101 151L118 152 106 159 116 164 100 163 79 169Z',
    'M273 14Q287 13 298 19L320 25 306 24 315 31 301 29 274 32Z',
    'M450 143Q462 141 475 148L505 154 486 154 500 164 476 160 450 165Z',
    'M20 240L77 260 132 240 132 259 77 280 21 260Z',
    'M201 91L250 110 311 90 311 104 250 127 201 109Z',
    'M400 243L424 256 488 232 488 251 425 277 400 265Z',
  ],
  barco: [
    'M66 127Q164 102 297 69Q306 101 317 151Q333 207 307 265Q293 250 268 256Q214 261 124 326Q140 250 66 127Z',
    'M304 329Q357 220 442 112Q444 203 407 300Q350 310 304 329Z',
    'M120 14Q131 13 147 19Q163 29 183 25Q177 34 169 37Q157 40 143 34L121 39Z',
  ],
  rota: [
    'M12 46Q111 40 205 45T389 43L489 45 491 66Q391 64 282 67T118 66L11 70Z',
    'M11 85Q111 83 205 86T391 85L490 84 490 111Q395 107 282 110T116 111L11 113Z',
  ],
};
const pecas = {
  casa: 'casa',
  cabecote: 'cabecote',
  barco: 'barco',
  rota: 'estrada',
  cavalaria: 'cavalaria-no-mapa',
  sentinela: 'exercito',
};
const marcos = {
  campina: 'feno',
  pasto: 'ovelhas',
  floresta: 'arvores',
  pedreira: 'pedreira',
  barreiro: 'olaria',
  garimpo: 'ouro',
  deserto: 'deserto',
  ancoradouro: 'ancoradouro',
  recife: 'recife',
};

const fontesTerrenos = await Promise.all(
  Object.entries(terrenos).map(async ([nome, arquivo]) => {
    const hd = `assets/terreno/hd/${arquivo}.webp`;
    const origem = await stat(resolve(raiz, hd))
      .then(() => hd)
      .catch(() => `assets/terreno/${arquivo}.webp`);
    return [nome, origem];
  }),
);
const fontes = [
  ...fontesTerrenos.map(([, origem]) => resolve(raiz, origem)),
  ...Object.values(pecas).map((arquivo) => resolve(raiz, `assets/${arquivo}.webp`)),
  ...Object.values(marcos).flatMap((arquivo) =>
    ['a', 'b'].map((variante) => resolve(raiz, `assets/marcos/${arquivo}-${variante}.webp`)),
  ),
  resolve(raiz, 'assets/vale.jpg'),
  resolve(raiz, 'packages/conteudo/src/aparencia.ts'),
  resolve(raiz, 'index.html'),
  fileURLToPath(import.meta.url),
  fileURLToPath(new URL('./cache-imagens.mjs', import.meta.url)),
];
const cache = await abrirCache(
  destino,
  await assinarEntradas(fontes, JSON.stringify(sharp.versions)),
);
if (await cache.completo()) {
  console.log('Arte atualizada; nenhuma imagem precisa ser gerada.');
  process.exit(0);
}

async function gerar(origem, nome, largura, qualidade = 74) {
  const arquivo = Buffer.isBuffer(origem) ? origem : resolve(raiz, origem);
  await mkdir(dirname(resolve(destino, nome)), { recursive: true });
  for (const densidade of densidades) {
    for (const formato of ['webp', 'avif']) {
      const relativo = `${nome}@${densidade}x.${formato}`;
      let resultado = await cache.ler(relativo);
      if (!resultado) {
        const imagem = await sharp(arquivo)
          .rotate()
          .resize({ width: largura * densidade })
          [formato]({ quality: qualidade, effort: formato === 'avif' ? 4 : 5 })
          .toFile(resolve(destino, relativo));
        await cache.registrar(relativo, { largura: imagem.width, altura: imagem.height });
        resultado = await cache.ler(relativo);
        geradas++;
      }
      registros.push({
        arquivo: relativo,
        largura: resultado.largura,
        altura: resultado.altura,
        bytes: resultado.bytes,
      });
    }
  }
}

async function gravarTexto(nome, conteudo) {
  if (await cache.ler(nome)) return;
  const arquivo = resolve(destino, nome);
  const anterior = await readFile(arquivo, 'utf8').catch(() => null);
  if (anterior !== conteudo) await writeFile(arquivo, conteudo);
  await cache.registrar(nome);
}

await mkdir(destino, { recursive: true });
for (const [nome, origem] of fontesTerrenos) await gerar(origem, `terrenos/${nome}`, 128);
for (const [nome, arquivo] of Object.entries(pecas)) {
  await gerar(`assets/${arquivo}.webp`, `pecas/${nome}`, nome === 'cavalaria' ? 160 : 64, 82);
}
// Tingimento nas mesmas regiões de telhado, velas e guias usadas pela arte herdada.
// Os pixels continuam em arquivos: a máscara contém somente caminhos vetoriais.
const aparencia = await readFile(resolve(raiz, 'packages/conteudo/src/aparencia.ts'), 'utf8');
const cores = aparencia.match(/#[A-Fa-f0-9]{6}/g);
if (!cores?.length) throw new Error('Cores de apresentação indisponíveis.');
for (const [nome, caminhos] of Object.entries(mascaras)) {
  const origem = resolve(raiz, `assets/${pecas[nome]}.webp`);
  const { width, height } = await sharp(origem).metadata();
  const mascara = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><path fill="white" d="${caminhos.join(' ')}"/></svg>`,
  );
  for (const [assento, cor] of cores.entries()) {
    const canais = [1, 3, 5].map((inicio) => parseInt(cor.slice(inicio, inicio + 2), 16));
    const ganho = nome === 'barco' ? 1.36 : 1.62;
    const matriz = canais.map((canal) =>
      [0.242, 0.652, 0.106].map((peso) => peso * (0.075 + (0.925 * canal) / 255) * ganho),
    );
    const tingido = await sharp(origem)
      .recomb(matriz)
      .linear(
        [1, 1, 1],
        canais.map((canal) => 0.052 * canal),
      )
      .composite([{ input: mascara, blend: 'dest-in' }])
      .png()
      .toBuffer();
    const peca = await sharp(origem)
      .composite([{ input: tingido }])
      .png()
      .toBuffer();
    await gerar(peca, `pecas/${nome}-${assento}`, 64, 82);
  }
}
for (const [nome, arquivo] of Object.entries(marcos)) {
  for (const variante of ['a', 'b']) {
    await gerar(`assets/marcos/${arquivo}-${variante}.webp`, `marcos/${nome}-${variante}`, 48);
  }
}
await gerar('assets/vale.jpg', 'vale', 480, 72);

// Glifos da chave visual publicada: formas preservadas, em arquivos independentes.
const recursos = {
  pedra: [
    '#B8CAD7',
    '<path d="M-10 3 -7-5 0-8 8-4 10 3 6 7-5 8Z"/><path d="M-7-5 -2-1 4-2 8-4M-2-1 -4 5M4-2 7 4" fill="none" stroke="#26352D" stroke-width="1.35"/>',
  ],
  barro: [
    '#F28B63',
    '<path d="M-4-10H4V-8L3-7V-5C6-4 8-1 7 3S3 7 3 8H-3C-3 7-7 6-7 2S-6-4-3-5V-7L-4-8Z"/><path d="M5-4C12-6 11 1 7 2M-5-4C-12-6-11 1-7 2" fill="none" stroke="currentColor" stroke-width="2.1"/><path d="M-3-7H3M-5-1Q0 2 5-1" fill="none" stroke="#26352D" stroke-width="1.35"/>',
  ],
  feno: [
    '#ECCD76',
    '<path d="M-5 9 3-7" stroke="currentColor" stroke-width="2.1" fill="none"/><path d="M3-10Q7-7 3-3Q0-5 3-10ZM0-3Q-5-3-5-8Q0-7 0-3ZM2 0Q3-5 9-5Q8 0 2 0ZM-2 2Q-7 3-8-4Q-3-2-2 2ZM0 5Q2 0 7 1Q5 6 0 5Z"/>',
  ],
  madeira: [
    '#78C698',
    '<path d="M0-11 6-3H3L8 2H5L10 7H2V10H-2V7H-10L-5 2H-8L-3-3H-6Z"/><path d="M-3 2 0 0M-2 6 1 3" fill="none" stroke="#26352D" stroke-width="1.35"/>',
  ],
  ovelha: [
    '#F6EFE1',
    '<path d="M-8 3C-11 3-11-1-9-2C-10-6-6-7-4-6C-3-9 1-9 3-6C5-7 7-5 7-3L10-2L10 1L8 3L5 2C4 5 1 6-3 5C-5 6-7 5-8 3Z"/><path d="M-6 3V8M2 4 3 8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M5-3 6 0M-7-1Q-7-3-5-3" fill="none" stroke="#26352D" stroke-width="1.35"/>',
  ],
  ouro: [
    '#FFAD24',
    '<path d="M-10-3-5-8H5L10-3 0 9Z"/><path d="M-10-3H10M-5-8-4-3 0 9 4-3 5-8M-4-3 0-8 4-3" fill="none" stroke="#26352D" stroke-width="1.35"/>',
  ],
};
await mkdir(resolve(destino, 'recursos'), { recursive: true });
for (const [recurso, [cor, glifo]] of Object.entries(recursos)) {
  const desenhoRecurso = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="-12 -12 24 24" color="${cor}" fill="currentColor">${glifo}</svg>`;
  await gravarTexto(`recursos/${recurso}.svg`, desenhoRecurso);
  await gerar(Buffer.from(desenhoRecurso), `recursos/${recurso}`, 24, 90);
}

// O selo é o mesmo desenho vetorial do cabeçalho publicado, sem imagem embutida.
const entrada = await readFile(resolve(raiz, 'index.html'), 'utf8');
const selo = entrada.match(/<symbol id="selo-real" viewBox="([^"]+)">([\s\S]*?)<\/symbol>/);
if (!selo) throw new Error('Selo real não encontrado na referência visual.');
const desenho = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${selo[1]}" color="#ecd29c">${selo[2]}</svg>`;
await gravarTexto('selo.svg', desenho);
for (const tamanho of [192, 512]) {
  const nome = `icone-${tamanho}.png`;
  if (await cache.ler(nome)) continue;
  const icone = `<svg xmlns="http://www.w3.org/2000/svg" width="${tamanho}" height="${tamanho}" viewBox="0 0 100 100"><rect width="100" height="100" rx="20" fill="#10211f"/><g transform="translate(29 25)" color="#ecd29c">${selo[2]}</g></svg>`;
  await sharp(Buffer.from(icone)).png().toFile(resolve(destino, nome));
  await cache.registrar(nome);
}

registros.sort((a, b) => a.arquivo.localeCompare(b.arquivo));
await gravarTexto('catalogo.json', `${JSON.stringify(registros, null, 2)}\n`);
await cache.concluir();
const bytes = registros.reduce((total, arquivo) => total + arquivo.bytes, 0);
console.log(
  `${geradas} imagens geradas (${registros.length} variantes disponíveis); ${Math.round(bytes / 1024)} KiB em todas as densidades e formatos.`,
);
