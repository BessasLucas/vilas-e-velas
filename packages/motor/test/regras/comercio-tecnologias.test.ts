import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { enriquecer, jogar, partida } from './base-cenarios.js';
import type { Tecnologia } from '@vivelas/conteudo';

describe('comércio, Ouro e tecnologias', () => {
  it('banco 4:1, Mercado 3:1 e entreposto 2:1 aplicam a melhor taxa', () => {
    const estado = partida();
    estado.fase = 'acoes';
    enriquecer(estado);
    const banco = jogar(estado, 'trocarBanco', { dar: 'madeira', receber: 'pedra' });
    expect(banco.jogadores[0]!.recursos.madeira).toBe(26);
    estado.jogadores[0]!.tecnologias.push('mercado');
    const mercado = jogar(estado, 'trocarBanco', { dar: 'madeira', receber: 'pedra' });
    expect(mercado.jogadores[0]!.recursos.madeira).toBe(27);
    const entreposto = criarContexto(estado).geografia.entrepostos[0]!;
    estado.construcoes[entreposto.vertices[0]!] = { dono: 0, nivel: 1 };
    const receber = entreposto.recurso === 'pedra' ? 'barro' : 'pedra';
    const porto = jogar(estado, 'trocarBanco', { dar: entreposto.recurso, receber });
    expect(porto.jogadores[0]!.recursos[entreposto.recurso]).toBe(28);
    expect(porto.modulos.estatisticas.jogadores[0]!.despejado[entreposto.recurso]).toBe(2);
  });
  it('Ouro cobre o recurso ausente nos custos a 2:1 sem substituir o banco', () => {
    const estado = partida();
    estado.fase = 'acoes';
    estado.jogadores[0]!.recursos = { pedra: 1, feno: 1, ouro: 2 };
    const resultado = jogar(estado, 'comprarCarta');
    expect(resultado.jogadores[0]!.recursos.ouro).toBe(0);
    expect(resultado.jogadores[0]!.cartas).toHaveLength(1);
    expect(resultado.modulos.estatisticas.jogadores[0]!.gasto).toMatchObject({
      pedra: 1,
      feno: 1,
      ouro: 2,
    });
    expect(
      aplicar(estado, { jogador: 0, tipo: 'trocarBanco', dar: 'ouro', receber: 'pedra' }).ok,
    ).toBe(false);
  });
  it.each<Tecnologia>(['engenharia', 'abrigos', 'mercado', 'batedores'])(
    'pesquisa %s pagando seu custo e recusa duplicação',
    (tecnologia) => {
      let estado = partida();
      estado.fase = 'acoes';
      enriquecer(estado);
      const custo = criarContexto(estado).definicoes.base.tecnologias[tecnologia].custo;
      estado = jogar(estado, 'pesquisar', { tecnologia });
      expect(estado.jogadores[0]!.tecnologias).toEqual([tecnologia]);
      for (const [r, n] of Object.entries(custo))
        expect(estado.jogadores[0]!.recursos[r as keyof typeof custo]).toBe(30 - n!);
      expect(aplicar(estado, { jogador: 0, tipo: 'pesquisar', tecnologia }).ok).toBe(false);
    },
  );
  it('Engenharia reduz Rota para Barro e Barco para Madeira', () => {
    const estado = partida();
    estado.fase = 'acoes';
    estado.jogadores[0]!.tecnologias = ['engenharia'];
    const geo = criarContexto(estado).geografia;
    const costa = Object.values(geo.vertices).find(
      (v) =>
        v.arestas.some((id) => geo.arestas[id]!.terra) &&
        v.arestas.some((id) => geo.arestas[id]!.agua),
    )!;
    estado.construcoes[costa.id] = { dono: 0, nivel: 1 };
    enriquecer(estado);
    const acoes = acoesLegais(estado, 0).filter((a) => a.tipo === 'construirLigacao');
    expect(acoes.find((a) => a.alvos!.peca!.includes('rota'))!.custo).toEqual({ barro: 1 });
    expect(acoes.find((a) => a.alvos!.peca!.includes('barco'))!.custo).toEqual({ madeira: 1 });
  });
  it('preserva a possibilidade herdada de revisar a resposta antes do fechamento', () => {
    let estado = partida();
    estado.fase = 'acoes';
    estado.jogadores[0]!.recursos.madeira = 1;
    estado.jogadores[1]!.recursos.pedra = 1;
    estado = jogar(estado, 'proporTroca', { oferta: { madeira: 1 }, pedido: { pedra: 1 } });
    estado = jogar(estado, 'responderTroca', { aceita: true }, 1);
    estado = jogar(estado, 'responderTroca', { aceita: false }, 1);
    expect(estado.modulos.comercio.proposta!.respostas[1]).toBe(false);
    estado = jogar(estado, 'responderTroca', { aceita: true }, 1);
    expect(estado.modulos.comercio.proposta!.respostas[1]).toBe(true);
  });
  it('troca completa começa pendente, exige recursos para aceitar, fecha e cancela', () => {
    let estado = partida();
    estado.fase = 'acoes';
    estado.jogadores[0]!.recursos.madeira = 2;
    estado.jogadores[1]!.recursos.pedra = 1;
    estado = jogar(estado, 'proporTroca', { oferta: { madeira: 2 }, pedido: { pedra: 1 } });
    expect(estado.modulos.comercio.proposta!.respostas).toEqual({ 0: null, 1: null, 2: null });
    expect(aplicar(estado, { jogador: 2, tipo: 'responderTroca', aceita: true }).ok).toBe(false);
    estado = jogar(estado, 'responderTroca', { aceita: false }, 2);
    estado = jogar(estado, 'responderTroca', { aceita: true }, 1);
    estado = jogar(estado, 'fecharTroca', { parceiro: 1 });
    expect(estado.jogadores[0]!.recursos).toMatchObject({ madeira: 0, pedra: 1 });
    expect(estado.jogadores[1]!.recursos).toMatchObject({ madeira: 2, pedra: 0 });
    estado = jogar(estado, 'proporTroca', { oferta: { pedra: 1 }, pedido: { madeira: 1 } });
    estado = jogar(estado, 'cancelarTroca');
    expect(estado.fase).toBe('acoes');
    expect(estado.modulos.comercio.proposta).toBeNull();
    expect(estado.modulos.comercio.propostasNoTurno).toBe(2);
  });
});
