// Jogadores relataram um Cabeçote que sumia e Ouro que aparecia sem origem. O motor estava certo:
// os dois vinham do ataque do Bando e de Pepita, Sinal de Comércio e contratos. Este teste joga
// partidas inteiras e exige, a cada comando, o evento que explica cada Cabeçote perdido e cada Ouro.
import { expect, it } from 'vitest';

import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import type { Estado, Evento } from '@vivelas/motor';

import { resolverRegrasAtuais } from '@vivelas/conteudo';

import { criarBot } from '../src/estrategia/index.js';

function criarSorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let v = s;
    v = Math.imul(v ^ (v >>> 15), v | 1);
    v ^= v + Math.imul(v ^ (v >>> 7), v | 61);
    return ((v ^ (v >>> 14)) >>> 0) / 4294967296;
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type D = Record<string, any>;
const ouroDe = (e: D | undefined) => Number(e?.ouro ?? 0);

/** Quanto Ouro cada evento deveria ter movido, por jogador. */
function ouroExplicado(eventos: Evento[], ids: number[]): Map<number, number> {
  const m = new Map(ids.map((id) => [id, 0]));
  const add = (id: number, n: number) => m.set(id, (m.get(id) ?? 0) + n);
  for (const ev of eventos) {
    const d = ev.dados as D;
    switch (ev.tipo) {
      case 'recursosProduzidos':
      case 'safraRealizada':
        d.ganhos.forEach((g: D, i: number) => add(ids[i]!, ouroDe(g)));
        break;
      case 'casaFundada':
        if (d.preparacao) add(d.jogador, ouroDe(d.ganhos));
        else add(d.jogador, -d.ouro);
        break;
      case 'ligacaoConstruida':
        if (!d.preparacao) add(d.jogador, -d.ouro);
        break;
      case 'cabecoteErguido':
      case 'cartaComprada':
      case 'tecnologiaPesquisada':
      case 'sentinelaRecrutada':
      case 'sentinelaAtivada':
      case 'sentinelaPromovida':
      case 'bastiaoErguido':
        add(d.jogador, -d.ouro);
        break;
      case 'contratoEntregue':
        add(d.jogador, -d.ouro + d.contrato.premio.ouro);
        break;
      case 'ouroRecebido':
        add(d.jogador, d.quantidade);
        break;
      case 'sinalResolvido':
        if (d.face === 'comercio') for (const p of d.premiados) add(p, d.premio);
        break;
      case 'recursosDescartados':
        add(d.jogador, -ouroDe(d.recursos));
        break;
      case 'recursoRoubado':
      case 'pedagioCobrado':
        if (d.recurso === 'ouro') {
          add(d.de, -1);
          add(d.para, 1);
        }
        break;
      case 'trocaConcluida':
        add(d.jogador, ouroDe(d.pedido) - ouroDe(d.oferta));
        add(d.parceiro, ouroDe(d.oferta) - ouroDe(d.pedido));
        break;
    }
  }
  return m;
}

const cabecotes = (e: Estado) =>
  new Map(
    Object.entries(e.construcoes)
      .filter(([, c]) => c.nivel === 2)
      .map(([v, c]) => [v, c.dono]),
  );

it('todo Cabeçote perdido e todo Ouro ganho ou gasto têm um evento que explica', () => {
  const achados: string[] = [];
  const contagem: Record<string, number> = {};
  const conta = (k: string) => (contagem[k] = (contagem[k] ?? 0) + 1);
  let partidas = 0;
  const N = Number(process.env.AUDITORIA_PARTIDAS ?? 12);
  for (let i = 0; i < N; i++) {
    const mapa = ['pequeno', 'medio', 'grande'][i % 3]!;
    const modulos = [[], ['bando'], ['contratos'], ['bando', 'contratos']][(i >> 1) % 4]!;
    const qtd = 2 + (i % 3);
    let estado = criarPartida(
      {
        regras: { id: 'classico', versao: resolverRegrasAtuais('classico').versao, modulos },
        mapa: { id: mapa },
        jogadores: Array.from({ length: qtd }, (_, id) => ({ id })),
      },
      { mapa: 700 + i, jogo: (0x51ed27 + i * 7919) >>> 0 },
    );
    const ids = estado.jogadores.map((j) => j.id);
    const niveis = ['facil', 'normal'] as const;
    const bots = new Map(ids.map((id) => [id, criarBot({ nivel: niveis[(i + id) % 2]! })]));
    const sorteios = new Map(ids.map((id) => [id, criarSorteio(9000 + i * 10 + id)]));
    const terrenos = visao(estado, ids[0]!).geografia.terrenos;
    const rotulo = `${mapa}/${qtd}j/${modulos.join('+') || 'base'}/#${i}`;
    for (let passo = 0; passo < 20_000 && estado.fase !== 'fim' && estado.turno < 400; passo++) {
      const lista = pendencias(estado);
      const pend =
        lista.find((p) =>
          acoesLegais(estado, p.jogador).some((a) => a.tipo === 'responderTroca'),
        ) ?? lista[0];
      if (!pend) {
        achados.push(`${rotulo} t${estado.turno}: sem pendência na fase ${estado.fase}`);
        break;
      }
      const cmd = bots
        .get(pend.jogador)!
        .decidir(
          visao(estado, pend.jogador),
          acoesLegais(estado, pend.jogador),
          sorteios.get(pend.jogador)!,
        );
      const antes = estado;
      const r = aplicar(estado, cmd);
      if (!r.ok) {
        achados.push(
          `${rotulo} t${estado.turno}: comando recusado ${JSON.stringify(cmd)} ${JSON.stringify(r.erro)}`,
        );
        break;
      }
      estado = r.estado;
      const eventos = r.eventos as Evento[];
      for (const ev of eventos) conta(ev.tipo);

      // 1. Cabeçote que deixa de existir só pode cair num ataque do Bando.
      const depois = cabecotes(estado);
      const perdas = eventos
        .filter((e) => e.tipo === 'bandoAtacou')
        .flatMap((e) => (e.dados as D).resultado.perdas.map((p: D) => p.vertice));
      for (const [v, dono] of cabecotes(antes)) {
        const agora = estado.construcoes[v];
        if (depois.get(v) === dono || (agora?.dono === dono && agora.nivel === 3)) continue;
        if (perdas.includes(v)) {
          conta('cabecotePerdidoNoBando');
          continue;
        }
        achados.push(
          `${rotulo} t${estado.turno}: Cabeçote ${v} de ${dono} sumiu sem ataque (${cmd.tipo}) -> ${JSON.stringify(agora)}`,
        );
      }

      // 2. Todo Ouro ganho ou gasto tem evento que explica.
      const esperado = ouroExplicado(eventos, ids);
      for (const j of estado.jogadores) {
        const delta =
          (j.recursos.ouro ?? 0) - (antes.jogadores.find((a) => a.id === j.id)!.recursos.ouro ?? 0);
        if (delta !== esperado.get(j.id)) {
          achados.push(
            `${rotulo} t${estado.turno}: Ouro de ${j.id} mudou ${delta}, eventos explicam ${esperado.get(j.id)} (${cmd.tipo}: ${eventos.map((e) => e.tipo).join(',')})`,
          );
        }
      }

      // 3. A produção de cada terreno vai só para quem tem construção nele.
      for (const ev of eventos) {
        if (ev.tipo !== 'recursosProduzidos' && ev.tipo !== 'safraRealizada') continue;
        const d = ev.dados as D;
        const lista2: number[] = d.terrenos ?? [d.terreno];
        d.ganhos.forEach((g: D, idx: number) => {
          const id = ids[idx]!;
          for (const [rec, n] of Object.entries(g)) {
            if (!n) continue;
            const ok = lista2.some((tid) => {
              const t = terrenos[tid]! as D;
              return t.vertices.some((v: string) => antes.construcoes[v]?.dono === id);
            });
            if (!ok)
              achados.push(
                `${rotulo} t${estado.turno}: ${id} recebeu ${n} ${rec} sem construção nos terrenos ${lista2}`,
              );
          }
        });
      }
    }
    if (estado.fase !== 'fim')
      achados.push(`${rotulo}: partida não terminou (turno ${estado.turno}, fase ${estado.fase})`);
    partidas++;
  }
  expect(achados).toEqual([]);
  expect(partidas).toBe(N);
  expect(contagem.bandoAtacou ?? 0).toBeGreaterThan(0);
  expect(contagem.cabecoteErguido ?? 0).toBeGreaterThan(0);
}, 600_000);
