/** Execute apenas com o motor de cde6551, antes de evoluir seu esquema/regras. */
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { aplicar, criarPartida } from '../../src/index.js';
import type { Comando, ConfigPartida } from '../../src/index.js';
import { sortearJogada } from '../paridade/jogadas.js';

function ordenar(valor: unknown): unknown {
  if (Array.isArray(valor)) return valor.map(ordenar);
  if (valor && typeof valor === 'object')
    return Object.fromEntries(
      Object.entries(valor)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([chave, item]) => [chave, ordenar(item)]),
    );
  return valor;
}
function criarSorteio(semente: number): () => number {
  let estado = semente >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let valor = estado;
    valor = Math.imul(valor ^ (valor >>> 15), valor | 1);
    valor ^= valor + Math.imul(valor ^ (valor >>> 7), valor | 61);
    return ((valor ^ (valor >>> 14)) >>> 0) / 4294967296;
  };
}
let indice = 0;
for (const formato of ['pequeno', 'medio', 'grande']) {
  for (const modulos of [[], ['bando'], ['contratos'], ['bando', 'contratos']]) {
    const config: ConfigPartida = {
      regras: { id: 'classico', versao: 1, modulos },
      mapa: { id: formato },
      jogadores: Array.from({ length: 2 + (indice % 3) }, (_, id) => ({ id })),
    };
    const sementes = { mapa: 101 + indice, jogo: (0x9e3779b9 + indice * 65537) >>> 0 };
    const sorteio = criarSorteio(0x12345678 + indice * 997);
    let estado = criarPartida(config, sementes);
    if (estado.versaoEsquema !== 1)
      throw new Error('Gravação exige o motor original de esquema 1.');
    const comandos: Comando[] = [];
    while (estado.fase !== 'fim' && comandos.length < 20_000) {
      const comando = sortearJogada(estado, sorteio);
      const resultado = aplicar(estado, comando);
      if (!resultado.ok) throw new Error(JSON.stringify(resultado.erro));
      comandos.push(comando);
      estado = resultado.estado;
    }
    if (estado.fase !== 'fim') throw new Error(`Partida incompleta: ${indice}`);
    const sha256 = createHash('sha256')
      .update(JSON.stringify(ordenar(estado)))
      .digest('hex');
    const caso = {
      origemMotor: 'cde6551',
      config,
      sementes,
      comandos,
      final: { turno: estado.turno, vencedor: estado.vencedor, sha256 },
    };
    writeFileSync(
      `packages/motor/test/reproducao-v1/${formato}-${modulos.join('-') || 'base'}.json`,
      JSON.stringify(caso) + '\n',
    );
    console.log(JSON.stringify({ formato, modulos, comandos: comandos.length, final: caso.final }));
    indice++;
  }
}
