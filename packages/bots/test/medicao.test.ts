import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import type { Estado } from '@vivelas/motor';
import { criarBot, ORCAMENTO_LOCAL, ORCAMENTO_SERVIDOR } from '../src/index.js';
import type { NivelBot } from '../src/index.js';

function sorteio(semente: number) {
  let atual = semente >>> 0;
  return () => {
    atual = (atual + 0x6d2b79f5) >>> 0;
    let t = Math.imul(atual ^ (atual >>> 15), atual | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function criar(indice: number, jogadores = 2): Estado {
  return criarPartida(
    {
      regras: {
        id: 'classico',
        versao: 2,
        modulos: [[], ['bando'], ['contratos'], ['bando', 'contratos']][
          Math.floor(indice / 2) % 4
        ]!,
      },
      mapa: { id: ['pequeno', 'medio', 'grande'][Math.floor(indice / 8) % 3]! },
      jogadores: Array.from({ length: jogadores }, (_, id) => ({ id })),
    },
    {
      mapa: 700_001 + indice,
      jogo: (0x45d9f3b + indice * 97_409) >>> 0,
    },
  );
}
function pendente(estado: Estado): number {
  const lista = pendencias(estado),
    proposta = estado.modulos.comercio.proposta;
  return (lista.find((p) => proposta && p.jogador !== proposta.de) ?? lista[0])!.jogador;
}
const executar = (estado: Estado, comando: Parameters<typeof aplicar>[1]): Estado => {
  const resultado = aplicar(estado, comando);
  if (!resultado.ok) throw new Error(JSON.stringify({ comando, erro: resultado.erro }));
  return resultado.estado;
};
function intervaloWilson(vitorias: number, total: number): [number, number] {
  const z = 1.96,
    p = vitorias / total,
    denominador = 1 + (z * z) / total;
  const centro = (p + (z * z) / (2 * total)) / denominador;
  const margem =
    (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) / denominador;
  return [centro - margem, centro + margem];
}
const orcamento = process.env.ORCAMENTO_BOTS === 'local' ? ORCAMENTO_LOCAL : ORCAMENTO_SERVIDOR;

describe('medição reproduzível dos níveis', () => {
  it.skipIf(process.env.MEDIR_BOTS !== 'cpu')(
    'CPU por decisão, no mesmo corpus público',
    () => {
      const corpus: Estado[] = [];
      const normal = criarBot(),
        rng = sorteio(888);
      for (const indice of [0, 16]) {
        let estado = criar(indice, 4);
        for (let i = 0; i < 200 && estado.fase !== 'fim'; i++) {
          if (i < 16 || i % 20 === 0) corpus.push(estado);
          const id = pendente(estado);
          estado = executar(
            estado,
            normal.decidir(visao(estado, id), acoesLegais(estado, id), rng),
          );
        }
      }
      for (const nivel of ['facil', 'normal', 'dificil'] as const) {
        const bot = criarBot({ nivel, simulacao: orcamento }),
          medidas: number[] = [];
        let cpu = 0;
        const temposCpu: number[] = [];
        for (const [i, estado] of corpus.entries()) {
          const id = pendente(estado),
            vista = visao(estado, id),
            acoes = acoesLegais(estado, id);
          const antes = process.cpuUsage(),
            inicio = performance.now();
          const comando = bot.decidir(vista, acoes, sorteio(100 + i));
          medidas.push(performance.now() - inicio);
          const uso = process.cpuUsage(antes);
          cpu += (uso.user + uso.system) / 1000;
          temposCpu.push((uso.user + uso.system) / 1000);
          executar(estado, comando);
        }
        medidas.sort((a, b) => a - b);
        temposCpu.sort((a, b) => a - b);
        process.stdout.write(
          JSON.stringify({
            nivel,
            orcamento,
            decisoes: medidas.length,
            cpuMediaMs: cpu / medidas.length,
            cpuP95Ms: temposCpu[Math.floor(temposCpu.length * 0.95)],
            cpuMaximoMs: temposCpu.at(-1),
            paredeMediaMs: medidas.reduce((a, b) => a + b, 0) / medidas.length,
            p95Ms: medidas[Math.floor(medidas.length * 0.95)],
            maximoMs: medidas.at(-1),
          }) + '\n',
        );
      }
    },
    600_000,
  );

  it.skipIf(process.env.MEDIR_BOTS !== 'forca')(
    'ordem de força com assentos alternados e IC 95%',
    () => {
      const partidas = Number(process.env.PARTIDAS_BOTS ?? 128);
      const deslocamento = Number(process.env.INICIO_BOTS ?? 0);
      const confrontos: [NivelBot, NivelBot][] = [
        ['normal', 'facil'],
        ['dificil', 'normal'],
      ];
      for (const [forte, fraco] of confrontos) {
        if (process.env.CONFRONTO_BOTS && process.env.CONFRONTO_BOTS !== forte) continue;
        let vitorias = 0,
          encerradas = 0,
          turnos = 0;
        for (let i = deslocamento; i < deslocamento + partidas; i++) {
          let estado = criar(i);
          const bots = [
            criarBot({ nivel: forte, simulacao: orcamento }),
            criarBot({ nivel: fraco, simulacao: orcamento }),
          ];
          const rng = [sorteio(1_000 + i), sorteio(2_000 + i)];
          for (
            let passo = 0;
            passo < 12_000 &&
            estado.turno < Number(process.env.LIMITE_TURNOS_BOTS ?? 2000) &&
            estado.fase !== 'fim';
            passo++
          ) {
            const id = pendente(estado),
              papel = (id + i) % 2;
            estado = executar(
              estado,
              bots[papel]!.decidir(visao(estado, id), acoesLegais(estado, id), rng[id]!),
            );
          }
          if (estado.fase === 'fim') encerradas++;
          else
            process.stdout.write(
              JSON.stringify({
                incompleta: i,
                mapa: estado.mapa,
                construcoes: estado.construcoes,
                jogadores: estado.jogadores,
                confronto: [forte, fraco],
                fase: estado.fase,
                turno: estado.turno,
                pontos: visao(estado, null).jogadores.map((j) => ({ id: j.id, pontos: j.pontos })),
              }) + '\n',
            );
          if (estado.vencedor === i % 2) vitorias++;
          turnos += estado.turno;
          if ((i - deslocamento + 1) % 8 === 0)
            process.stdout.write(
              JSON.stringify({
                parcial: [forte, fraco],
                partidas: i - deslocamento + 1,
                vitorias,
              }) + '\n',
            );
        }
        const intervalo95 = intervaloWilson(vitorias, partidas);
        process.stdout.write(
          JSON.stringify({
            confronto: [forte, fraco],
            orcamento,
            inicio: deslocamento,
            partidas,
            encerradas,
            vitorias,
            taxa: vitorias / partidas,
            intervalo95,
            mediaTurnos: turnos / partidas,
          }) + '\n',
        );
        expect.soft(encerradas).toBe(partidas);
        expect.soft(intervalo95[0]).toBeGreaterThan(0.5);
      }
    },
    3_600_000,
  );
});
