import { describe, expect, it } from 'vitest';
import { recursoPorTerreno } from '@vivelas/conteudo';
import { aplicar, eventosVisiveis } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { jogar, partida, sementeDados } from './base-cenarios.js';

describe('produção e cavalaria', () => {
  it('Casa produz 1, Cabeçote e Bastião 2; cavalaria bloqueia exceto quem tem Abrigos', () => {
    const estado = partida();
    estado.fase = 'safra';
    estado.turno = 1;
    const terreno = criarContexto(estado).geografia.terrenos.find((t) => t.tipo !== 'deserto')!;
    const recurso = recursoPorTerreno[terreno.tipo]!;
    for (let i = 0; i < 3; i++)
      estado.construcoes[terreno.vertices[i]!] = { dono: i, nivel: i + 1 };
    estado.modulos.cavalaria.terreno = -1;
    const produzido = jogar(estado, 'ativarTerreno', { terreno: terreno.id });
    expect(produzido.jogadores.map((j) => j.recursos[recurso])).toEqual([1, 2, 2]);
    estado.modulos.cavalaria.terreno = terreno.id;
    estado.jogadores[1]!.tecnologias = ['abrigos'];
    const bloqueado = jogar(estado, 'ativarTerreno', { terreno: terreno.id });
    expect(bloqueado.jogadores.map((j) => j.recursos[recurso])).toEqual([0, 2, 0]);
    expect(bloqueado.modulos.estatisticas.jogadores[1]!.produzido[recurso]).toBe(2);
  });
  it('sete exige descarte de vários jogadores e não ativa Batedores', () => {
    let estado = partida();
    estado.fase = 'rolar';
    estado.turno = 1;
    estado.rng.estado = sementeDados(7);
    estado.jogadores[0]!.tecnologias = ['batedores'];
    estado.jogadores[0]!.recursos.madeira = 9;
    estado.jogadores[1]!.recursos.ouro = 8;
    estado = jogar(estado, 'rolar');
    expect(estado.modulos.cavalaria.descartes).toEqual({ 0: 4, 1: 4 });
    expect(estado.fase).toBe('descartar');
    expect(estado.modulos.cavalaria.escolhasPendentes).toBe(0);
    estado = jogar(estado, 'descartar', { recursos: { ouro: 4 } }, 1);
    expect(estado.fase).toBe('descartar');
    const resultado = aplicar(estado, { jogador: 0, tipo: 'descartar', recursos: { madeira: 4 } });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.estado.fase).toBe('cavalaria');
      expect(eventosVisiveis(resultado.eventos, 1)[0]!.dados).toEqual({
        jogador: 0,
        quantidade: 4,
      });
      expect(
        eventosVisiveis(resultado.eventos, 0).find((e) => e.tipo === 'recursosDescartados')!.dados,
      ).toMatchObject({ recursos: { madeira: 4 } });
    }
  });
  it.each([0, 1, 2])('cavalaria resolve roubo com %i alvos', (quantidade) => {
    let estado = partida();
    estado.fase = 'cavalaria';
    estado.turno = 1;
    const terreno = criarContexto(estado).geografia.terrenos.find(
      (t) => t.id !== estado.modulos.cavalaria.terreno,
    )!;
    for (let i = 1; i <= quantidade; i++) {
      estado.construcoes[terreno.vertices[i]!] = { dono: i, nivel: 1 };
      estado.jogadores[i]!.recursos.pedra = 2;
    }
    estado = jogar(estado, 'moverCavalaria', { terreno: terreno.id });
    expect(estado.fase).toBe(quantidade === 2 ? 'roubar' : 'acoes');
    if (quantidade === 2) estado = jogar(estado, 'roubar', { vitima: 2 });
    expect(estado.jogadores[0]!.recursos.pedra).toBe(quantidade ? 1 : 0);
    expect(estado.modulos.cavalaria.alvosRoubo).toEqual([]);
  });
  it('Abrigos também protege contra roubo e Batedores escolhe após produção vazia', () => {
    let estado = partida();
    estado.fase = 'rolar';
    estado.turno = 1;
    estado.rng.estado = sementeDados(6);
    estado.jogadores[0]!.tecnologias = ['batedores'];
    estado = jogar(estado, 'rolar');
    expect(estado.fase).toBe('escolher');
    estado = jogar(estado, 'escolherRecurso', { recurso: 'ovelha' });
    expect(estado.jogadores[0]!.recursos.ovelha).toBe(1);
    const terreno = criarContexto(estado).geografia.terrenos.find(
      (t) => t.id !== estado.modulos.cavalaria.terreno,
    )!;
    estado.construcoes[terreno.vertices[0]!] = { dono: 1, nivel: 1 };
    estado.jogadores[1]!.tecnologias = ['abrigos'];
    estado.jogadores[1]!.recursos.pedra = 4;
    estado.fase = 'cavalaria';
    estado = jogar(estado, 'moverCavalaria', { terreno: terreno.id });
    expect(estado.jogadores[1]!.recursos.pedra).toBe(4);
    expect(estado.fase).toBe('acoes');
  });
});
