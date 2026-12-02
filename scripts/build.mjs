import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = new URL('../', import.meta.url);
const client = new URL('dist/client/', root);
const arquivosPublicos = [
  'index.html', 'atlas.html', 'prancha-baralho.html', 'assets', 'css', 'js', 'expedicao',
  'ambiente.js', 'fronteiras.js', 'camera.js', 'camera.css', 'model.js',
  'paisagem.js', 'jogo.js', 'estilo.css'
];
await mkdir(client, {recursive:true});
await Promise.all(arquivosPublicos.map(file => cp(new URL(file,root),new URL(file,client),{recursive:true})));
await build({
  entryPoints:[fileURLToPath(new URL('online/worker.mjs',root))],
  outfile:fileURLToPath(new URL('dist/server/index.js',root)),
  bundle:true, format:'esm', platform:'browser', target:'es2022', legalComments:'none'
});
