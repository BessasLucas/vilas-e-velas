import { describe, expect, it } from 'vitest';
import { classicoV1, resolverMapa } from '@vivelas/conteudo';
import { gerarGeografia } from '../../src/geografia.js';
import { aplicar, acoesLegais, criarPartida } from '../../src/index.js';
import { criarModuloContratos } from '../../src/modulos/contratos.js';
import type { Comando, Estado } from '../../src/tipos.js';

const geo = gerarGeografia(resolverMapa({ id: 'pequeno' }), 1);
const partida = (): Estado => {
  const estado = criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: ['contratos'] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: 1, jogo: 17 },
  );
  estado.fase = 'acoes';
  estado.turno = 1;
  return estado;
};
function jogar(estado: Estado, comando: Omit<Comando, 'jogador'> & { jogador?: number }): Estado {
  const resultado = aplicar(estado, { jogador: estado.atual, ...comando } as Comando);
  expect(resultado, JSON.stringify(comando)).toMatchObject({ ok: true });
  if (!resultado.ok) throw new Error(resultado.erro.codigo);
  return resultado.estado;
}

describe('Contratos: geração e entrega', () => {
  it('exibe três contratos já na preparação, com prazos e cargas que não pedem o recurso do entreposto', () => {
    const estado = partida();
    expect(estado.modulos.contratos!.abertos).toHaveLength(classicoV1.definicoes.contratos.abertos);
    for (const c of estado.modulos.contratos!.abertos) {
      expect(c.prazo).toBe(classicoV1.definicoes.contratos.prazo);
      expect(c.pedido[geo.entrepostos[c.entreposto]!.recurso]).toBeUndefined();
      expect([3, 5]).toContain(Object.values(c.pedido).reduce((a, b) => a + b, 0));
    }
  });

  it.each(['construcao', 'ligacao'] as const)(
    'alcança por %s, entrega a carga, recebe o prêmio e repõe o contrato',
    (alcance) => {
      const estado = partida();
      const c = estado.modulos.contratos!.abertos[0]!;
      const v = geo.vertices[geo.entrepostos[c.entreposto]!.vertices[0]!]!;
      if (alcance === 'construcao') estado.construcoes[v.id] = { dono: 0, nivel: 1 };
      else estado.ligacoes[v.arestas[0]!] = { dono: 0, peca: 'rota' };
      estado.jogadores[0]!.recursos = { ...c.pedido };
      expect(acoesLegais(estado, 0)).toContainEqual(
        expect.objectContaining({
          tipo: 'entregarContrato',
          pagavel: true,
          alvos: { contrato: [c.id] },
        }),
      );
      const proximo = jogar(estado, { tipo: 'entregarContrato', contrato: c.id });
      expect(proximo.jogadores[0]!.recursos.ouro).toBe(c.premio.ouro);
      expect(proximo.modulos.contratos!.jogadores[0]).toEqual({
        entregas: 1,
        pontos: c.premio.pontos,
      });
      expect(proximo.modulos.contratos!.abertos).toHaveLength(3);
      expect(proximo.modulos.contratos!.abertos.some((n) => n.id === c.id)).toBe(false);
      expect(proximo.modulos.contratos!.abertos[0]!.prazo).toBe(5);
    },
  );

  it('permite Ouro como coringa no pagamento e limita a uma entrega por turno', () => {
    let estado = partida();
    for (const e of geo.entrepostos) estado.construcoes[e.vertices[0]!] = { dono: 0, nivel: 1 };
    const c = estado.modulos.contratos!.abertos[0]!;
    const custoOuro =
      Object.values(c.pedido).reduce((a, b) => a + b, 0) * classicoV1.definicoes.base.taxas.ouro;
    estado.jogadores[0]!.recursos = { ouro: 30 };
    estado = jogar(estado, { tipo: 'entregarContrato', contrato: c.id });
    expect(estado.jogadores[0]!.recursos.ouro).toBe(30 - custoOuro + c.premio.ouro);
    expect(acoesLegais(estado, 0).some((a) => a.tipo === 'entregarContrato')).toBe(false);
    expect(
      aplicar(estado, {
        jogador: 0,
        tipo: 'entregarContrato',
        contrato: estado.modulos.contratos!.abertos[0]!.id,
      }).ok,
    ).toBe(false);
    estado = jogar(estado, { tipo: 'encerrarTurno' });
    expect(estado.modulos.contratos!.entregouNoTurno).toBe(false);
  });

  it('recusa entrega sem alcance e informa o custo quando falta recurso', () => {
    const estado = partida();
    const c = estado.modulos.contratos!.abertos[0]!;
    expect(aplicar(estado, { jogador: 0, tipo: 'entregarContrato', contrato: c.id }).ok).toBe(
      false,
    );
    const e = geo.entrepostos[c.entreposto]!;
    estado.construcoes[e.vertices[0]!] = { dono: 0, nivel: 1 };
    const acao = acoesLegais(estado, 0).find(
      (a) => a.tipo === 'entregarContrato' && a.alvos!.contrato![0] === c.id,
    );
    expect(acao).toMatchObject({ custo: c.pedido, pagavel: false });
    expect(aplicar(estado, { jogador: 0, tipo: 'entregarContrato', contrato: c.id })).toMatchObject(
      { ok: false },
    );
  });
});

describe('Contratos: passagem das rodadas', () => {
  it('reduz o prazo só ao fechar a rodada e substitui os vencidos', () => {
    let estado = partida();
    const ids = estado.modulos.contratos!.abertos.map((c) => c.id);
    estado = jogar(estado, { tipo: 'encerrarTurno' });
    expect(estado.modulos.contratos!.abertos.map((c) => c.prazo)).toEqual([5, 5, 5]);
    estado.fase = 'acoes';
    estado = jogar(estado, { tipo: 'encerrarTurno' });
    expect(estado.modulos.contratos!.abertos.map((c) => c.prazo)).toEqual([4, 4, 4]);
    for (const c of estado.modulos.contratos!.abertos) c.prazo = 1;
    estado.atual = 1;
    estado.fase = 'acoes';
    const resultado = aplicar(estado, { jogador: 1, tipo: 'encerrarTurno' });
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(
      resultado.estado.modulos.contratos!.abertos.every(
        (c) => !ids.includes(c.id) && c.prazo === 5,
      ),
    ).toBe(true);
    expect(resultado.eventos.some((e) => e.tipo === 'contratosVencidos')).toBe(true);
  });

  it('recusa definições incompatíveis com o contador de uma entrega desta versão', () => {
    const modulo = criarModuloContratos(classicoV1.definicoes);
    expect(
      modulo.validarDefinicoes({
        ...classicoV1.definicoes,
        contratos: { ...classicoV1.definicoes.contratos, entregasPorTurno: 2 },
      }),
    ).toBe(false);
    expect(
      modulo.validarDefinicoes({
        ...classicoV1.definicoes,
        contratos: {},
      } as unknown as typeof classicoV1.definicoes),
    ).toBe(false);
  });
});
