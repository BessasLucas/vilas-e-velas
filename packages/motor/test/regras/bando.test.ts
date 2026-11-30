import { describe, expect, it } from 'vitest';
import { classicoV1, resolverMapa } from '@vivelas/conteudo';
import type { FaceEvento } from '@vivelas/conteudo';
import { criarRng, sortear } from '../../src/aleatorio.js';
import { gerarGeografia } from '../../src/geografia.js';
import { aplicar, criarPartida, eventosVisiveis } from '../../src/index.js';
import { criarModuloBando } from '../../src/modulos/bando.js';
import type { Comando, Estado, Sentinela } from '../../src/tipos.js';

const geo = gerarGeografia(resolverMapa({ id: 'pequeno' }), 1);
const pontos = Object.values(geo.vertices).filter((v) => v.terrenos.length > 0);
const partida = (): Estado => {
  const estado = criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: ['bando'] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1 }],
    },
    { mapa: 1, jogo: 17 },
  );
  estado.fase = 'acoes';
  estado.turno = 3;
  return estado;
};
const sentinela = (dono = 0, nivel = 1): Sentinela => ({
  dono,
  nivel,
  ativa: true,
  turno: 1,
  promovida: 0,
});
function jogar(estado: Estado, comando: Omit<Comando, 'jogador'> & { jogador?: number }): Estado {
  const resultado = aplicar(estado, { jogador: estado.atual, ...comando } as Comando);
  expect(resultado, JSON.stringify(comando)).toMatchObject({ ok: true });
  if (!resultado.ok) throw new Error(resultado.erro.codigo);
  return resultado.estado;
}
function prepararDado(estado: Estado, face: FaceEvento, primeiro = 1): void {
  const faces = classicoV1.definicoes.bando.facesEvento;
  for (let semente = 0; semente < 10000; semente++) {
    const rng = criarRng(semente);
    const d1 = 1 + Math.floor(sortear(rng) * classicoV1.definicoes.base.dados.faces);
    sortear(rng);
    const sorteada = faces[Math.floor(sortear(rng) * faces.length)];
    if (sorteada === face && d1 === primeiro) {
      estado.rng = criarRng(semente);
      estado.fase = 'rolar';
      return;
    }
  }
  throw new Error('sementeDeTesteNaoEncontrada');
}

describe('Bando: dado de evento e ataque', () => {
  it('avança até atacar; sem Cabeçotes recua sem contar ataque nem desativar Sentinelas', () => {
    const estado = partida();
    estado.modulos.bando!.passo = classicoV1.definicoes.bando.passos - 2;
    estado.modulos.bando!.sentinelas[pontos[0]!.id] = sentinela();
    prepararDado(estado, 'bando');
    const avancou = jogar(estado, { tipo: 'rolar' });
    expect(avancou.modulos.bando!.passo).toBe(classicoV1.definicoes.bando.passos - 1);
    prepararDado(avancou, 'bando');
    const recuou = jogar(avancou, { tipo: 'rolar' });
    expect(recuou.modulos.bando).toMatchObject({ passo: 0, ataques: 0, ultimo: { forca: 0 } });
    expect(recuou.modulos.bando!.sentinelas[pontos[0]!.id]!.ativa).toBe(true);
  });

  it('premia o único maior defensor e desativa todas as Sentinelas após a vitória', () => {
    const estado = partida();
    estado.construcoes[pontos[0]!.id] = { dono: 0, nivel: 2 };
    estado.modulos.bando!.sentinelas[pontos[2]!.id] = sentinela(0, 2);
    estado.modulos.bando!.sentinelas[pontos[3]!.id] = sentinela(1, 1);
    estado.modulos.bando!.passo = classicoV1.definicoes.bando.passos - 1;
    prepararDado(estado, 'bando');
    const proximo = jogar(estado, { tipo: 'rolar' });
    expect(proximo.modulos.bando!.ultimo).toMatchObject({
      forca: 1,
      defesa: 3,
      venceu: true,
      defensor: 0,
    });
    expect(proximo.modulos.bando!.defesas[0]).toBe(1);
    expect(Object.values(proximo.modulos.bando!.sentinelas).every((s) => !s.ativa)).toBe(true);
  });

  it('empate na defesa dá uma carta a cada líder, com a identidade visível só ao dono', () => {
    const estado = partida();
    estado.construcoes[pontos[0]!.id] = { dono: 0, nivel: 2 };
    estado.modulos.bando!.sentinelas[pontos[2]!.id] = sentinela(0, 1);
    estado.modulos.bando!.sentinelas[pontos[3]!.id] = sentinela(1, 1);
    estado.modulos.cartas.baralho = ['pepita', 'reliquia'];
    estado.modulos.bando!.passo = classicoV1.definicoes.bando.passos - 1;
    prepararDado(estado, 'bando');
    const resultado = aplicar(estado, { jogador: 0, tipo: 'rolar' });
    expect(resultado.ok).toBe(true);
    if (!resultado.ok) return;
    expect(resultado.estado.jogadores.map((j) => j.cartas[0]!.tipo)).toEqual([
      'reliquia',
      'pepita',
    ]);
    expect(resultado.estado.modulos.bando!.ultimo!.premiados).toEqual([0, 1]);
    const eventos = resultado.eventos.filter((e) => e.tipo === 'cartaConcedida');
    expect(eventosVisiveis(eventos, null).every((e) => !Object.hasOwn(e.dados, 'carta'))).toBe(
      true,
    );
    expect(
      eventosVisiveis(eventos, 0).find((e) => e.tipo === 'cartaConcedida')!.dados,
    ).toMatchObject({ carta: 'reliquia' });
  });

  it('na derrota derruba o Cabeçote menos produtor mesmo com cinco Casas; Bastião é imune', () => {
    const estado = partida();
    for (const v of pontos.slice(0, 5)) estado.construcoes[v.id] = { dono: 0, nivel: 1 };
    const cabecote = pontos[8]!.id;
    const bastiao = pontos[12]!.id;
    estado.construcoes[cabecote] = { dono: 0, nivel: 2 };
    estado.construcoes[bastiao] = { dono: 1, nivel: 3 };
    estado.modulos.bando!.passo = classicoV1.definicoes.bando.passos - 1;
    prepararDado(estado, 'bando');
    const proximo = jogar(estado, { tipo: 'rolar' });
    expect(proximo.construcoes[cabecote]!.nivel).toBe(1);
    expect(
      Object.values(proximo.construcoes).filter((c) => c.dono === 0 && c.nivel === 1),
    ).toHaveLength(6);
    expect(proximo.construcoes[bastiao]!.nivel).toBe(3);
    expect(proximo.modulos.bando!.ultimo).toMatchObject({
      venceu: false,
      perdas: [{ jogador: 0, vertice: cabecote }],
    });
  });

  it.each(['comercio', 'ciencia', 'defesa'] as const)(
    'resolve Sinal de %s depois da produção',
    (face) => {
      const estado = partida();
      estado.jogadores[0]!.tecnologias.push(classicoV1.definicoes.bando.sinais[face].tecnologia);
      estado.modulos.cartas.baralho = ['pepita'];
      const v = pontos[0]!.id;
      estado.modulos.bando!.sentinelas[v] = { ...sentinela(), ativa: false };
      prepararDado(estado, face);
      const proximo = jogar(estado, { tipo: 'rolar' });
      if (face === 'comercio') expect(proximo.jogadores[0]!.recursos.ouro).toBe(1);
      if (face === 'ciencia')
        expect(proximo.jogadores[0]!.cartas).toEqual([{ tipo: 'pepita', turno: 3 }]);
      if (face === 'defesa')
        expect(proximo.modulos.bando!.sentinelas[v]).toMatchObject({ ativa: true, turno: 3 });
    },
  );
});

describe('Bando: Sentinelas e Bastiões', () => {
  it('recruta, ativa e promove; nível máximo exige Abrigos e só há uma promoção por turno', () => {
    let estado = partida();
    const v = pontos[0]!;
    estado.ligacoes[v.arestas[0]!] = { dono: 0, peca: 'rota' };
    estado.jogadores[0]!.recursos = { pedra: 5, ovelha: 5, feno: 1 };
    estado = jogar(estado, { tipo: 'recrutar', vertice: v.id });
    expect(estado.modulos.bando!.sentinelas[v.id]).toMatchObject({ nivel: 1, ativa: false });
    estado = jogar(estado, { tipo: 'ativar', vertice: v.id });
    expect(estado.modulos.bando!.sentinelas[v.id]).toMatchObject({ ativa: true, turno: 3 });
    estado = jogar(estado, { tipo: 'promover', vertice: v.id });
    expect(estado.modulos.bando!.sentinelas[v.id]!.nivel).toBe(2);
    expect(aplicar(estado, { jogador: 0, tipo: 'promover', vertice: v.id }).ok).toBe(false);
    estado.turno++;
    expect(aplicar(estado, { jogador: 0, tipo: 'promover', vertice: v.id }).ok).toBe(false);
    estado.jogadores[0]!.tecnologias.push('abrigos');
    estado = jogar(estado, { tipo: 'promover', vertice: v.id });
    expect(estado.modulos.bando!.sentinelas[v.id]!.nivel).toBe(3);
  });

  it('move uma Sentinela pronta sem cobrar recurso e faz a rival mais fraca recuar pela própria rede', () => {
    const estado = partida();
    const origem = pontos[0]!;
    const primeira = geo.arestas[origem.arestas[0]!]!;
    const destino = primeira.a === origem.id ? primeira.b : primeira.a;
    const segundaId = geo.vertices[destino]!.arestas.find((id) => id !== primeira.id)!;
    const segunda = geo.arestas[segundaId]!;
    const refugio = segunda.a === destino ? segunda.b : segunda.a;
    estado.ligacoes[primeira.id] = { dono: 0, peca: 'rota' };
    estado.ligacoes[segunda.id] = { dono: 1, peca: 'rota' };
    estado.modulos.bando!.sentinelas[origem.id] = sentinela(0, 2);
    estado.modulos.bando!.sentinelas[destino] = sentinela(1, 1);
    const proximo = jogar(estado, { tipo: 'moverSentinela', origem: origem.id, destino });
    expect(proximo.jogadores[0]!.recursos).toEqual(estado.jogadores[0]!.recursos);
    expect(proximo.modulos.bando!.sentinelas[origem.id]).toBeUndefined();
    expect(proximo.modulos.bando!.sentinelas[destino]).toMatchObject({ dono: 0, ativa: false });
    expect(proximo.modulos.bando!.sentinelas[refugio]).toMatchObject({ dono: 1, ativa: true });
    delete estado.ligacoes[segunda.id];
    const semRefugio = jogar(estado, { tipo: 'moverSentinela', origem: origem.id, destino });
    expect(Object.values(semRefugio.modulos.bando!.sentinelas).some((s) => s.dono === 1)).toBe(
      false,
    );
  });

  it('Sentinela recém-ativada espera outro turno para mover ou expulsar a cavalaria', () => {
    const estado = partida();
    const v = pontos[0]!;
    estado.modulos.bando!.sentinelas[v.id] = { ...sentinela(), turno: estado.turno };
    estado.modulos.cavalaria.terreno = v.terrenos[0]!;
    expect(aplicar(estado, { jogador: 0, tipo: 'expulsarCavalaria', vertice: v.id }).ok).toBe(
      false,
    );
    estado.turno++;
    const proximo = jogar(estado, { tipo: 'expulsarCavalaria', vertice: v.id });
    expect(proximo.fase).toBe('cavalaria');
    expect(proximo.modulos.cavalaria.semRoubo).toBe(false);
    expect(proximo.modulos.bando!.sentinelas[v.id]!.ativa).toBe(false);
  });

  it('fortifica um Cabeçote pagando Barro e Ovelha e respeita o limite de Bastiões', () => {
    let estado = partida();
    estado.jogadores[0]!.recursos = { barro: 6, ovelha: 6 };
    for (const v of pontos.slice(0, 3)) estado.construcoes[v.id] = { dono: 0, nivel: 2 };
    estado = jogar(estado, { tipo: 'fortificar', vertice: pontos[0]!.id });
    estado = jogar(estado, { tipo: 'fortificar', vertice: pontos[1]!.id });
    expect(estado.jogadores[0]!.recursos).toMatchObject({ barro: 2, ovelha: 2 });
    expect(aplicar(estado, { jogador: 0, tipo: 'fortificar', vertice: pontos[2]!.id }).ok).toBe(
      false,
    );
  });

  it('recusa definições de Bando incompletas antes de iniciar', () => {
    const modulo = criarModuloBando(classicoV1.definicoes);
    expect(
      modulo.validarDefinicoes({
        ...classicoV1.definicoes,
        bando: {},
      } as unknown as typeof classicoV1.definicoes),
    ).toBe(false);
  });
});
