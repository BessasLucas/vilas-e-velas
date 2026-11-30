import { describe, expect, it } from 'vitest';
import { acoesLegais, aplicar, eventosVisiveis } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { enriquecer, jogar, partida } from './base-cenarios.js';
import type { TipoCarta } from '@vivelas/conteudo';

function comCarta(tipo: TipoCarta) {
  const estado = partida();
  estado.fase = 'acoes';
  estado.turno = 2;
  estado.jogadores[0]!.cartas = [{ tipo, turno: 1 }];
  return estado;
}
describe('cartas de ação', () => {
  it('compra é secreta, não joga na compra e Relíquia nunca é jogável', () => {
    const estado = comCarta('reliquia');
    enriquecer(estado);
    expect(aplicar(estado, { jogador: 0, tipo: 'jogarCarta', carta: 0 }).ok).toBe(false);
    const resultado = aplicar(estado, { jogador: 0, tipo: 'comprarCarta' });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(
        eventosVisiveis(resultado.eventos, 1).find((e) => e.tipo === 'cartaComprada')!.dados,
      ).not.toHaveProperty('carta');
      expect(
        eventosVisiveis(resultado.eventos, 0).find((e) => e.tipo === 'cartaComprada')!.dados,
      ).toHaveProperty('carta');
      expect(aplicar(resultado.estado, { jogador: 0, tipo: 'jogarCarta', carta: 1 }).ok).toBe(
        false,
      );
    }
  });
  it('Safra Extra produz terreno escolhido e permite continuar o turno', () => {
    let estado = comCarta('safraExtra');
    const t = criarContexto(estado).geografia.terrenos.find((t) => t.tipo !== 'deserto')!;
    estado.construcoes[t.vertices[0]!] = { dono: 0, nivel: 1 };
    estado.modulos.cavalaria.terreno = -1;
    estado = jogar(estado, 'jogarCarta', { carta: 0 });
    expect(estado.fase).toBe('safra');
    estado = jogar(estado, 'ativarTerreno', { terreno: t.id });
    expect(estado.fase).toBe('acoes');
    expect(Object.values(estado.jogadores[0]!.recursos).reduce((a, b) => a + b!, 0)).toBe(1);
    estado.jogadores[0]!.cartas.push({ tipo: 'pepita', turno: 1 });
    expect(aplicar(estado, { jogador: 0, tipo: 'jogarCarta', carta: 0 }).ok).toBe(false);
  });
  it('Vento Forte move cavalaria e não rouba mesmo com alvo', () => {
    let estado = comCarta('ventoForte');
    const t = criarContexto(estado).geografia.terrenos.find(
      (t) => t.id !== estado.modulos.cavalaria.terreno,
    )!;
    estado.construcoes[t.vertices[0]!] = { dono: 1, nivel: 1 };
    estado.jogadores[1]!.recursos.pedra = 3;
    estado = jogar(estado, 'jogarCarta', { carta: 0 });
    expect(estado.fase).toBe('cavalaria');
    estado = jogar(estado, 'moverCavalaria', { terreno: t.id });
    expect(estado.jogadores[1]!.recursos.pedra).toBe(3);
    expect(estado.fase).toBe('acoes');
  });
  it('Pedágio retira uma carta por rival desprotegido e revela cada recurso só aos envolvidos', () => {
    const estado = comCarta('pedagio');
    estado.jogadores[1]!.recursos.pedra = 1;
    estado.jogadores[2]!.recursos.madeira = 1;
    const resultado = aplicar(estado, { jogador: 0, tipo: 'jogarCarta', carta: 0 });
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.estado.jogadores[0]!.recursos).toMatchObject({ pedra: 1, madeira: 1 });
      expect(
        eventosVisiveis(resultado.eventos, 1).find(
          (e) => e.tipo === 'pedagioCobrado' && e.dados.de === 2,
        )!.dados,
      ).not.toHaveProperty('recurso');
      expect(
        eventosVisiveis(resultado.eventos, 2).find(
          (e) => e.tipo === 'pedagioCobrado' && e.dados.de === 1,
        )!.dados,
      ).not.toHaveProperty('recurso');
    }
    estado.jogadores[1]!.tecnologias = ['abrigos'];
    const protegido = jogar(estado, 'jogarCarta', { carta: 0 });
    expect(protegido.jogadores[1]!.recursos.pedra).toBe(1);
  });
  it('Pepita recebe quatro Ouro e Mutirão concede uma ligação gratuita', () => {
    let estado = jogar(comCarta('pepita'), 'jogarCarta', { carta: 0 });
    expect(estado.jogadores[0]!.recursos.ouro).toBe(4);
    estado = comCarta('mutirao');
    const geo = criarContexto(estado).geografia,
      v = Object.values(geo.vertices).find((v) => v.terrenos.length)!;
    estado.construcoes[v.id] = { dono: 0, nivel: 1 };
    estado = jogar(estado, 'jogarCarta', { carta: 0 });
    expect(estado.modulos.construcao.ligacoesGratis).toBe(1);
    const acao = acoesLegais(estado, 0).find((a) => a.tipo === 'construirLigacao')!;
    expect(acao.custo).toEqual({});
    expect(acao.pagavel).toBe(true);
    estado = jogar(estado, 'construirLigacao', {
      aresta: acao.alvos!.aresta![0],
      peca: acao.alvos!.peca![0],
    });
    expect(estado.modulos.construcao.ligacoesGratis).toBe(0);
    expect(Object.values(estado.jogadores[0]!.recursos).every((n) => n === 0)).toBe(true);
  });
});
