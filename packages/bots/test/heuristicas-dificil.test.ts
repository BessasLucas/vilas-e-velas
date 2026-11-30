import { describe, expect, it } from 'vitest';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { acoesLegais, aplicar, criarPartida, visao } from '@vivelas/motor';
import type { Comando, Estado } from '@vivelas/motor';
import { criarBot } from '../src/index.js';

function partida(): Estado {
  const regras = resolverRegrasAtuais('classico');
  return criarPartida(
    {
      regras: { id: regras.id, versao: regras.versao, modulos: ['contratos'] },
      mapa: { id: 'medio', opcoes: { estilo: 'terraFirme' } },
      jogadores: [{ id: 0 }, { id: 1 }, { id: 2 }],
    },
    { mapa: 419, jogo: 129 },
  );
}

function executar(estado: Estado, comando: Comando): Estado {
  const resultado = aplicar(estado, comando);
  expect(resultado.ok, JSON.stringify(comando)).toBe(true);
  if (!resultado.ok) throw new Error(resultado.erro.codigo);
  return resultado.estado;
}

/** Duas Casas isoladas, em terrenos igualmente produtivos: só a posição na partida muda. */
function cenarioBloqueio(lider: 1 | 2 = 1) {
  const estado = partida();
  const geografia = visao(estado, 0).geografia;
  const costas = Object.values(geografia.vertices).filter(
    (vertice) =>
      vertice.terrenos.length === 1 && geografia.terrenos[vertice.terrenos[0]!]!.numero !== null,
  );
  for (const primeira of costas) {
    const terrenoPrimeiro = geografia.terrenos[primeira.terrenos[0]!]!;
    const segunda = costas.find((vertice) => {
      const terreno = geografia.terrenos[vertice.terrenos[0]!]!;
      return (
        terreno.id !== terrenoPrimeiro.id &&
        !terrenoPrimeiro.vizinhos.includes(terreno.id) &&
        terreno.numero === terrenoPrimeiro.numero
      );
    });
    if (!segunda) continue;
    estado.fase = 'cavalaria';
    estado.turno = 10;
    // Vento Forte isola a escolha de bloqueio: não há ganho imediato por roubo.
    estado.modulos.cavalaria.semRoubo = true;
    estado.construcoes[primeira.id] = { dono: 1, nivel: 1 };
    estado.construcoes[segunda.id] = { dono: 2, nivel: 1 };
    estado.modulos.contratos!.jogadores[lider]!.pontos = 2;
    return {
      estado,
      terrenos: { 1: terrenoPrimeiro.id, 2: segunda.terrenos[0]! },
      primeira,
      geografia,
    };
  }
  throw new Error('cenarioSemTerrenosEquivalentes');
}

function decidirBloqueio(estado: Estado): Comando {
  return criarBot({
    nivel: 'dificil',
    simulacao: { amostras: 1, rodadas: 1, opcoes: 3, maximoPassos: 1 },
  }).decidir(visao(estado, 0), acoesLegais(estado, 0), () => 0.5);
}

describe('heurísticas do bot difícil em decisões concretas', () => {
  it('descarta excedentes e conserva a compra de um Cabeçote a uma Pedra de distância', () => {
    let estado = partida();
    const vertice = visao(estado, 0).geografia.terrenos[0]!.vertices[0]!;
    estado.construcoes[vertice] = { dono: 0, nivel: 1 };
    estado.fase = 'descartar';
    estado.turno = 10;
    estado.modulos.cavalaria.descartes = { 0: 4 };
    estado.jogadores[0]!.recursos = { pedra: 2, feno: 2, madeira: 1, barro: 1, ovelha: 2 };

    const comando = criarBot({ nivel: 'dificil', simulacao: { opcoes: 1 } }).decidir(
      visao(estado, 0),
      acoesLegais(estado, 0),
      () => 0.5,
    );
    expect(comando.tipo).toBe('descartar');
    estado = executar(estado, comando);
    expect(estado.jogadores[0]!.recursos).toMatchObject({ pedra: 2, feno: 2 });
    expect(Object.values(estado.jogadores[0]!.recursos).reduce((a, b) => a + b, 0)).toBe(4);

    // Uma escolha de recurso futura completa o objetivo preservado pelo descarte.
    estado.fase = 'escolher';
    estado.modulos.cavalaria.escolhasPendentes = 1;
    estado = executar(estado, { jogador: 0, tipo: 'escolherRecurso', recurso: 'pedra' });
    estado = executar(estado, { jogador: 0, tipo: 'evoluir', vertice });
    expect(estado.construcoes[vertice]).toEqual({ dono: 0, nivel: 2 });
  });

  it.each([1, 2] as const)(
    'bloqueia o líder no assento %i quando os rivais têm a mesma produção',
    (lider) => {
      const { estado, terrenos } = cenarioBloqueio(lider);
      const vista = visao(estado, 0);
      const outro = lider === 1 ? 2 : 1;
      expect(Number(vista.jogadores[lider]!.pontos)).toBeGreaterThan(
        Number(vista.jogadores[outro]!.pontos),
      );
      const comando = decidirBloqueio(estado);
      expect(comando).toEqual({ jogador: 0, tipo: 'moverCavalaria', terreno: terrenos[lider] });
      expect(executar(estado, comando).modulos.cavalaria.terreno).toBe(terrenos[lider]);
    },
  );

  it('escolhe o rival vulnerável quando Abrigos protege a produção do líder', () => {
    const { estado, terrenos } = cenarioBloqueio();
    estado.jogadores[1]!.tecnologias = ['abrigos'];
    const comando = decidirBloqueio(estado);
    expect(comando).toEqual({ jogador: 0, tipo: 'moverCavalaria', terreno: terrenos[2] });
    executar(estado, comando);
  });

  it('evita prejudicar a própria Casa quando ela compartilha o terreno do líder', () => {
    const { estado, terrenos, primeira, geografia } = cenarioBloqueio();
    const terreno = geografia.terrenos[terrenos[1]]!;
    const oposto = terreno.vertices[(terreno.vertices.indexOf(primeira.id) + 3) % 6]!;
    estado.construcoes[oposto] = { dono: 0, nivel: 1 };
    const comando = decidirBloqueio(estado);
    expect(comando).toEqual({ jogador: 0, tipo: 'moverCavalaria', terreno: terrenos[2] });
    executar(estado, comando);
  });
});
