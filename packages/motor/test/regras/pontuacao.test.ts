import { describe, expect, it } from 'vitest';
import { criarPartida, visao } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { caminho, jogar, partida } from './base-cenarios.js';

describe('pontuação e títulos', () => {
  it('Maior Rede exige cinco ligações, preserva dono no empate e para na construção rival', () => {
    let estado = partida();
    estado.fase = 'acoes';
    estado.turno = 1;
    const a = caminho(estado, 5),
      b = caminho(estado, 5, new Set(a.vertices));
    for (const id of a.arestas) estado.ligacoes[id] = { dono: 0, peca: 'rota' };
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.modulos.pontuacao.donoRede).toBe(0);
    for (const id of b.arestas) estado.ligacoes[id] = { dono: 1, peca: 'rota' };
    estado.fase = 'acoes';
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.modulos.pontuacao.donoRede).toBe(0);
    const empatado = JSON.parse(JSON.stringify(estado)) as typeof estado;
    empatado.modulos.pontuacao.donoRede = null;
    empatado.fase = 'acoes';
    expect(jogar(empatado, 'encerrarTurno').modulos.pontuacao.donoRede).toBeNull();
    estado.construcoes[a.vertices[2]!] = { dono: 1, nivel: 1 };
    estado.fase = 'acoes';
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.modulos.pontuacao.donoRede).toBe(1);
    expect(visao(estado, null).jogadores[0]!.maiorRede).toBe(3);
  });
  it('Sentinela rival corta a Maior Rede mesmo inativa', () => {
    let estado = criarPartida(
      {
        regras: { id: 'classico', versao: 1, modulos: ['bando'] },
        mapa: { id: 'medio' },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 17, jogo: 29 },
    );
    estado.fase = 'acoes';
    estado.turno = 1;
    const trajeto = caminho(estado, 5);
    for (const id of trajeto.arestas) estado.ligacoes[id] = { dono: 0, peca: 'rota' };
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.modulos.pontuacao.donoRede).toBe(0);
    estado.modulos.bando!.sentinelas[trajeto.vertices[2]!] = {
      dono: 1,
      nivel: 1,
      ativa: false,
      turno: 0,
      promovida: 0,
    };
    estado.fase = 'acoes';
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.modulos.pontuacao.donoRede).toBeNull();
    expect(visao(estado, null).jogadores[0]!.maiorRede).toBe(3);
  });
  it('troca de Rota para Barco só conta na Maior Rede em construção própria', () => {
    let estado = partida();
    estado.fase = 'acoes';
    const caminhoCinco = caminho(estado, 5);
    caminhoCinco.arestas.forEach((id, i) => {
      estado.ligacoes[id] = { dono: 0, peca: i < 2 ? 'rota' : 'barco' };
    });
    expect(visao(estado, null).jogadores[0]!.maiorRede).toBe(3);
    estado.construcoes[caminhoCinco.vertices[2]!] = { dono: 0, nivel: 1 };
    estado = jogar(estado, 'encerrarTurno');
    expect(visao(estado, null).jogadores[0]!.maiorRede).toBe(5);
    expect(estado.modulos.pontuacao.donoRede).toBe(0);
  });
  it('Relíquias ficam ocultas e vitória só ocorre quando chega o próprio turno', () => {
    let estado = partida();
    estado.fase = 'acoes';
    estado.turno = 1;
    const vertices = Object.values(criarContexto(estado).geografia.vertices).filter(
      (v) => v.terrenos.length,
    );
    for (let i = 0; i < 3; i++) estado.construcoes[vertices[i]!.id] = { dono: 1, nivel: 2 };
    estado.construcoes[vertices[3]!.id] = { dono: 1, nivel: 1 };
    estado.jogadores[1]!.ilhasNatais = [
      ...new Set(criarContexto(estado).geografia.terrenos.map((t) => t.ilha)),
    ];
    estado.jogadores[1]!.tecnologias = ['engenharia', 'abrigos', 'mercado', 'batedores'];
    estado.jogadores[1]!.cartas = [{ tipo: 'reliquia', turno: 0 }];
    const antes = visao(estado, 0).jogadores[1]!;
    expect(antes.pontos).toBe(11);
    expect(antes).not.toHaveProperty('pontosTotais');
    expect(antes).not.toHaveProperty('cartas');
    expect(estado.fase).toBe('acoes');
    estado = jogar(estado, 'encerrarTurno');
    expect(estado.fase).toBe('fim');
    expect(estado.vencedor).toBe(1);
    expect(visao(estado, null).jogadores[1]!.pontosFinais).toBe(12);
  });
});
