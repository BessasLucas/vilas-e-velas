import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, criarPartida } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { caminho, enriquecer, jogar, partida } from './base-cenarios.js';

describe('construções e ligações', () => {
  it('regra de distância recusa vizinho ocupado mesmo com ligação própria', () => {
    const estado = partida();
    estado.fase = 'acoes';
    enriquecer(estado);
    const trajeto = caminho(estado, 3),
      geo = criarContexto(estado).geografia;
    estado.construcoes[trajeto.vertices[0]!] = { dono: 1, nivel: 1 };
    estado.ligacoes[trajeto.arestas[1]!] = { dono: 0, peca: 'rota' };
    const proibido = trajeto.vertices[1]!;
    expect(geo.vertices[proibido]!.terrenos.length).toBeGreaterThan(0);
    expect(aplicar(estado, { jogador: 0, tipo: 'construirCasa', vertice: proibido }).ok).toBe(
      false,
    );
    expect(
      acoesLegais(estado, 0)
        .filter((a) => a.tipo === 'construirCasa')
        .flatMap((a) => a.alvos!.vertice!),
    ).not.toContain(proibido);
    const permitido = trajeto.vertices[2]!;
    const construido = jogar(estado, 'construirCasa', { vertice: permitido });
    expect(construido.construcoes[permitido]).toEqual({ dono: 0, nivel: 1 });
  });
  it('Rota emenda Barco somente na construção própria e cada peça respeita terra/água', () => {
    const estado = partida();
    estado.fase = 'acoes';
    enriquecer(estado);
    const geo = criarContexto(estado).geografia;
    const jun = Object.values(geo.vertices).find(
      (v) =>
        v.arestas.some((id) => geo.arestas[id]!.terra) &&
        v.arestas.some(
          (id) =>
            geo.arestas[id]!.agua &&
            v.arestas.some((outro) => outro !== id && geo.arestas[outro]!.terra),
        ),
    )!;
    const barco = jun.arestas.find(
      (id) =>
        geo.arestas[id]!.agua &&
        jun.arestas.some((outro) => outro !== id && geo.arestas[outro]!.terra),
    )!;
    const rota = jun.arestas.find((id) => id !== barco && geo.arestas[id]!.terra)!;
    estado.ligacoes[rota] = { dono: 0, peca: 'rota' };
    expect(
      aplicar(estado, { jogador: 0, tipo: 'construirLigacao', aresta: barco, peca: 'barco' }).ok,
    ).toBe(false);
    estado.construcoes[jun.id] = { dono: 0, nivel: 1 };
    const construido = jogar(estado, 'construirLigacao', { aresta: barco, peca: 'barco' });
    expect(construido.ligacoes[barco]!.peca).toBe('barco');
    const interior = Object.values(geo.arestas).find((a) => !a.agua)!;
    estado.construcoes[interior.a] = { dono: 0, nivel: 1 };
    expect(
      aplicar(estado, { jogador: 0, tipo: 'construirLigacao', aresta: interior.id, peca: 'barco' })
        .ok,
    ).toBe(false);
    const mar = Object.values(geo.arestas).find((a) => !a.terra)!;
    estado.construcoes[mar.a] = { dono: 0, nivel: 1 };
    expect(
      aplicar(estado, { jogador: 0, tipo: 'construirLigacao', aresta: mar.id, peca: 'rota' }).ok,
    ).toBe(false);
  });
  it('move Barco aberto uma vez por turno, sem alterar a consulta; barco novo não se move', () => {
    const estado = partida();
    estado.fase = 'acoes';
    estado.turno = 2;
    const geo = criarContexto(estado).geografia;
    const ponto = Object.values(geo.vertices).find(
      (v) => v.arestas.filter((id) => geo.arestas[id]!.agua).length >= 2,
    )!;
    const [origem, destino] = ponto.arestas.filter((id) => geo.arestas[id]!.agua);
    estado.construcoes[ponto.id] = { dono: 0, nivel: 1 };
    estado.ligacoes[origem!] = { dono: 0, peca: 'barco' };
    const antes = JSON.stringify(estado),
      acoes = acoesLegais(estado, 0);
    expect(JSON.stringify(estado)).toBe(antes);
    expect(acoes.some((a) => a.tipo === 'moverBarco' && a.alvos!.destino!.includes(destino!))).toBe(
      true,
    );
    const movido = jogar(estado, 'moverBarco', { origem, destino });
    expect(movido.ligacoes[origem!]).toBeUndefined();
    expect(movido.ligacoes[destino!]!.turno).toBe(2);
    expect(
      aplicar(movido, { jogador: 0, tipo: 'moverBarco', origem: destino!, destino: origem! }).ok,
    ).toBe(false);
    estado.ligacoes[origem!]!.turno = 2;
    expect(
      aplicar(estado, { jogador: 0, tipo: 'moverBarco', origem: origem!, destino: destino! }).ok,
    ).toBe(false);
  });
  it('não move Barco quando a retirada isolaria uma Sentinela própria', () => {
    const estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: ['bando'] },
        mapa: { id: 'medio' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 17, jogo: 29 },
    );
    estado.fase = 'acoes';
    estado.turno = 2;
    const geo = criarContexto(estado).geografia;
    const ponto = Object.values(geo.vertices).find(
      (v) => v.arestas.filter((id) => geo.arestas[id]!.agua).length >= 2,
    )!;
    const [origem, destino] = ponto.arestas.filter((id) => geo.arestas[id]!.agua);
    const barco = geo.arestas[origem!]!,
      ponta = barco.a === ponto.id ? barco.b : barco.a;
    estado.construcoes[ponto.id] = { dono: 0, nivel: 1 };
    estado.ligacoes[origem!] = { dono: 0, peca: 'barco' };
    expect(
      aplicar(estado, { jogador: 0, tipo: 'moverBarco', origem: origem!, destino: destino! }).ok,
    ).toBe(true);
    estado.modulos.bando!.sentinelas[ponta] = {
      dono: 0,
      nivel: 1,
      ativa: false,
      turno: 0,
      promovida: 0,
    };
    expect(
      aplicar(estado, { jogador: 0, tipo: 'moverBarco', origem: origem!, destino: destino! }).ok,
    ).toBe(false);
    expect(
      acoesLegais(estado, 0).some(
        (a) => a.tipo === 'moverBarco' && a.alvos!.origem!.includes(origem!),
      ),
    ).toBe(false);
  });
  it('limite de cinco Casas impede uma nova fundação que seria legal pela geografia', () => {
    const estado = partida();
    estado.fase = 'acoes';
    enriquecer(estado);
    const geo = criarContexto(estado).geografia;
    const ponto = Object.values(geo.vertices).find((v) => v.terrenos.length)!;
    estado.ligacoes[ponto.arestas[0]!] = { dono: 0, peca: 'rota' };
    expect(aplicar(estado, { jogador: 0, tipo: 'construirCasa', vertice: ponto.id }).ok).toBe(true);
    const distantes = Object.values(geo.vertices).filter(
      (v) => v.terrenos.length && v.id !== ponto.id && !ponto.vizinhos.includes(v.id),
    );
    for (const v of distantes.slice(0, 5)) estado.construcoes[v.id] = { dono: 0, nivel: 1 };
    expect(aplicar(estado, { jogador: 0, tipo: 'construirCasa', vertice: ponto.id }).ok).toBe(
      false,
    );
    expect(acoesLegais(estado, 0).some((a) => a.tipo === 'construirCasa')).toBe(false);
  });
  it('Pioneiro conta uma vez por ilha nova e respeita limite de Cabeçotes', () => {
    let estado = partida();
    estado.fase = 'acoes';
    enriquecer(estado);
    const geo = criarContexto(estado).geografia;
    const ponto = Object.values(geo.vertices).find((v) => v.terrenos.length)!;
    const ilha = geo.terrenos[ponto.terrenos[0]!]!.ilha;
    estado.jogadores[0]!.ilhasNatais = [ilha + 100];
    estado.ligacoes[ponto.arestas[0]!] = { dono: 0, peca: 'rota' };
    estado = jogar(estado, 'construirCasa', { vertice: ponto.id });
    const ctx = criarContexto(estado),
      pontos = ctx.consultar('visaoJogador', { jogador: 0, observador: 0 });
    expect(
      pontos.some((p) => p && typeof p === 'object' && !Array.isArray(p) && p.pioneiro === 1),
    ).toBe(true);
    estado = jogar(estado, 'evoluir', { vertice: ponto.id });
    expect(estado.construcoes[ponto.id]!.nivel).toBe(2);
    for (const v of Object.values(geo.vertices)
      .filter((v) => v.id !== ponto.id && v.terrenos.length)
      .slice(0, 3))
      estado.construcoes[v.id] = { dono: 0, nivel: 2 };
    const casa = Object.values(geo.vertices).find(
      (v) => v.terrenos.length && !estado.construcoes[v.id],
    )!;
    estado.construcoes[casa.id] = { dono: 0, nivel: 1 };
    expect(aplicar(estado, { jogador: 0, tipo: 'evoluir', vertice: casa.id }).ok).toBe(false);
  });
});
