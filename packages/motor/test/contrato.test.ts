import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import { recursos } from '@vivelas/conteudo';
import type { Recursos } from '@vivelas/conteudo';
import {
  acaoPadrao,
  acoesLegais,
  aplicar,
  criarPartida,
  eventosVisiveis,
  pendencias,
  visao,
} from '../src/index.js';
import type {
  AcaoLegal,
  Comando,
  ConfigPartida,
  Estado,
  Evento,
  Json,
  Resultado,
} from '../src/index.js';
import { criarRng, sortear } from '../src/aleatorio.js';

const configuracao = (modulos: string[] = [], mapa = 'pequeno', jogadores = 3): ConfigPartida => ({
  regras: { id: 'classico', versao: 1, modulos },
  mapa: { id: mapa },
  jogadores: Array.from({ length: jogadores }, (_, id) => ({ id })),
});
const copiar = <T>(valor: T): T => JSON.parse(JSON.stringify(valor)) as T;
function congelar<T>(valor: T): T {
  if (valor !== null && typeof valor === 'object' && !Object.isFrozen(valor)) {
    for (const filho of Object.values(valor)) congelar(filho);
    Object.freeze(valor);
  }
  return valor;
}
function sucesso(resultado: Resultado): Extract<Resultado, { ok: true }> {
  if (!resultado.ok) throw new Error(`Comando listado foi recusado: ${resultado.erro.codigo}`);
  return resultado;
}
function listarChaves(valor: unknown): string[] {
  if (!valor || typeof valor !== 'object') return [];
  return Object.entries(valor).flatMap(([chave, filho]) => [chave, ...listarChaves(filho)]);
}
function concreto(estado: Estado, jogador: number, acao: AcaoLegal): Comando[] {
  if (acao.pagavel === false || acao.motivo) return [];
  if (acao.tipo === 'descartar') {
    let falta = Number(acao.limites?.quantidade);
    const mao: Recursos = {};
    const maximos = acao.limites?.maximos as Recursos;
    for (const r of recursos) {
      const n = Math.min(falta, maximos[r] ?? 0);
      if (n > 0) mao[r] = n;
      falta -= n;
    }
    expect(falta).toBe(0);
    return [{ tipo: acao.tipo, jogador, recursos: mao }];
  }
  if (acao.tipo === 'proporTroca') {
    const mao = estado.jogadores.find((j) => j.id === jogador)!.recursos;
    const oferta = recursos.find((r) => (mao[r] ?? 0) > 0);
    if (!oferta) return [];
    return recursos
      .filter((r) => r !== oferta)
      .map((r) => ({ tipo: acao.tipo, jogador, oferta: { [oferta]: 1 }, pedido: { [r]: 1 } }));
  }
  let comandos: Comando[] = [{ tipo: acao.tipo, jogador }];
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {})) {
    comandos = comandos.flatMap((comando) =>
      valores.map((valor) => ({ ...comando, [parametro]: valor })),
    );
  }
  return comandos;
}
function escolherComando(
  estado: Estado,
  rng: ReturnType<typeof criarRng>,
  somentePadrao = false,
): Comando {
  const pendentes = pendencias(estado);
  expect(pendentes.length, `sem pendência na fase ${estado.fase}`).toBeGreaterThan(0);
  const jogador = pendentes[Math.floor(sortear(rng) * pendentes.length)]!.jogador;
  const padrao = acaoPadrao(estado, jogador);
  expect(padrao).not.toBeNull();
  if (somentePadrao) return padrao!;
  const acoes = acoesLegais(estado, jogador);
  const comandos = acoes.flatMap((acao) => concreto(estado, jogador, acao));
  expect(comandos.length, `sem ação legal na fase ${estado.fase}`).toBeGreaterThan(0);
  return comandos[Math.floor(sortear(rng) * comandos.length)]!;
}

function cobertoPor(acao: AcaoLegal, comando: Comando): boolean {
  if (acao.tipo !== comando.tipo || acao.pagavel === false || acao.motivo) return false;
  const dinamicos = (acao.limites?.parametros ?? []) as string[];
  const parametros = [...Object.keys(acao.alvos ?? {}), ...dinamicos];
  if (
    Object.keys(comando).some((k) => k !== 'jogador' && k !== 'tipo' && !parametros.includes(k)) ||
    parametros.some((k) => !Object.hasOwn(comando, k))
  )
    return false;
  if (
    Object.entries(acao.alvos ?? {}).some(
      ([chave, valores]) =>
        !valores.some((v) => JSON.stringify(v) === JSON.stringify(comando[chave])),
    )
  )
    return false;
  if (!dinamicos.length) return true;
  const maoValida = (valor: unknown): valor is Recursos =>
    valor !== null &&
    typeof valor === 'object' &&
    !Array.isArray(valor) &&
    Object.entries(valor).every(
      ([r, n]) =>
        recursos.includes(r as (typeof recursos)[number]) &&
        Number.isSafeInteger(n) &&
        Number(n) >= 0,
    );
  const total = (mao: Recursos) => Object.values(mao).reduce((s, n) => s + n, 0);
  const limitadaPor = (mao: Recursos, maximos: Recursos) =>
    recursos.every((r) => (mao[r] ?? 0) <= (maximos[r] ?? 0));
  if (Object.hasOwn(acao.limites!, 'quantidade')) {
    const mao = comando.recursos;
    return (
      maoValida(mao) &&
      total(mao) === acao.limites!.quantidade &&
      limitadaPor(mao, acao.limites!.maximos as Recursos)
    );
  }
  if (Object.hasOwn(acao.limites!, 'ofertaMaxima')) {
    const oferta = comando.oferta,
      pedido = comando.pedido;
    return (
      maoValida(oferta) &&
      maoValida(pedido) &&
      total(oferta) >= Number(acao.limites!.minimoPorMao) &&
      total(pedido) >= Number(acao.limites!.minimoPorMao) &&
      limitadaPor(oferta, acao.limites!.ofertaMaxima as Recursos) &&
      Object.values(pedido).every((n) => n <= Number(acao.limites!.pedidoMaximo)) &&
      (!acao.limites!.semSobreposicao || recursos.every((r) => !(oferta[r] && pedido[r])))
    );
  }
  throw new Error(`Limites sem interpretação no teste: ${JSON.stringify(acao)}`);
}

const combinacoes = [[], ['bando'], ['contratos'], ['bando', 'contratos']];

describe('promessas do contrato', () => {
  it('valida configuração e aceita IDs sem vínculo com índices ou quantidade fixa de assentos', () => {
    const config = configuracao(['bando', 'contratos']);
    const invalidas: unknown[] = [
      { ...config, jogadores: [] },
      { ...config, jogadores: [{ id: 0 }] },
      { ...config, jogadores: Array.from({ length: 5 }, (_, id) => ({ id })) },
      { ...config, jogadores: [{ id: 0 }, { id: 0 }] },
      { ...config, jogadores: [null, { id: 1 }] },
      { ...config, jogadores: [{ id: 0, bot: 'sim' }, { id: 1 }] },
      { ...config, regras: { ...config.regras, versao: '1' } },
      { ...config, mapa: { id: 'pequeno', opcoes: [] } },
    ];
    for (const invalida of invalidas)
      expect(() => criarPartida(invalida as ConfigPartida, { mapa: 1, jogo: 2 })).toThrow();
    for (const sementes of [
      { mapa: -1, jogo: 1 },
      { mapa: 1.2, jogo: 1 },
      { mapa: 1, jogo: 0x100000000 },
    ])
      expect(() => criarPartida(config, sementes)).toThrow('sementesInvalidas');
    let estado = criarPartida(
      { ...config, jogadores: [{ id: 9 }, { id: 73 }, { id: 205 }] },
      { mapa: 19, jogo: 62 },
    );
    const gerador = criarRng(239);
    for (let i = 0; i < 80; i++)
      estado = sucesso(aplicar(estado, escolherComando(estado, gerador, true))).estado;
    expect(estado.jogadores.map((j) => j.id)).toEqual([9, 73, 205]);
    expect(listarChaves(estado)).not.toContain('nome');
    expect(listarChaves(estado)).not.toContain('cor');
  });

  it('normaliza zero negativo sem alterar a entrada e mantém equivalência JSON', () => {
    const config = configuracao();
    config.jogadores[0]!.id = -0;
    config.mapa.opcoes = { numero: -0 };
    config.regras.opcoes = { numero: -0 };
    const estado = criarPartida(config, { mapa: -0, jogo: -0 });
    expect(Object.is(config.jogadores[0]!.id, -0)).toBe(true);
    expect(estado).toEqual(copiar(estado));
    expect(Object.is(estado.sementeMapa, -0)).toBe(false);
    expect(Object.is(estado.jogadores[0]!.id, -0)).toBe(false);
    expect(Object.is(estado.atual, -0)).toBe(false);
  });

  it('separa sorteios secretos da geografia pública', () => {
    const a = criarPartida(configuracao(['contratos']), { mapa: 46, jogo: 1 });
    const b = criarPartida(configuracao(['contratos']), { mapa: 46, jogo: 2 });
    expect(a.geografia).toEqual(b.geografia);
    expect(a.rng).not.toEqual(b.rng);
    expect(a.modulos.cartas.baralho).not.toEqual(b.modulos.cartas.baralho);
  });

  it('toda combinação de alvos enumerados é aceita em estados alcançados, inclusive fora da vez', () => {
    const gerador = criarRng(0xb74);
    let avaliados = 0;
    for (const modulos of combinacoes) {
      let estado = criarPartida(configuracao(modulos), { mapa: 46, jogo: 81 });
      for (let passo = 0; passo < 120 && estado.fase !== 'fim'; passo++) {
        if (passo % 7 === 0 || estado.fase === 'descartar' || estado.fase === 'troca') {
          congelar(estado);
          const antes = JSON.stringify(estado);
          for (const jogador of estado.jogadores) {
            for (const acao of acoesLegais(estado, jogador.id)) {
              for (const comando of concreto(estado, jogador.id, acao)) {
                sucesso(aplicar(estado, congelar(comando)));
                avaliados++;
              }
            }
          }
          expect(JSON.stringify(estado)).toBe(antes);
        }
        estado = sucesso(aplicar(estado, escolherComando(estado, gerador))).estado;
      }
    }
    expect(avaliados).toBeGreaterThan(500);
  }, 180_000);

  it('rejeita entradas arbitrárias não JSON e comandos fora da lista sem lançar ou alterar o estado', () => {
    const estado = congelar(criarPartida(configuracao(), { mapa: 31, jogo: 51 }));
    const ciclico: Record<string, unknown> = { tipo: 'rolar', jogador: 0 };
    ciclico.proprio = ciclico;
    let leituras = 0;
    const instavel = {
      jogador: 0,
      get tipo() {
        leituras++;
        if (leituras > 2) throw new Error('acessorInstavel');
        return 'rolar';
      },
    };
    const entradas: unknown[] = [
      instavel,
      null,
      undefined,
      true,
      false,
      0,
      1,
      -1,
      NaN,
      Infinity,
      '',
      [],
      {},
      Symbol('comando'),
      1n,
      () => 1,
      new Map(),
      new Set(),
      new Uint8Array(2),
      ciclico,
      { tipo: 'rolar', jogador: 0, recurso: NaN },
      { tipo: 'rolar', jogador: 0, recurso: undefined },
      Object.create({ tipo: 'rolar', jogador: 0 }),
      { tipo: 'constructor', jogador: 0 },
      { tipo: '__proto__', jogador: 0 },
      { tipo: 'rolar', jogador: -1 },
      { tipo: 'rolar', jogador: 99 },
      { tipo: 'rolar', jogador: '0' },
      { tipo: 'construirLigacao', jogador: 0, aresta: {}, peca: [] },
      { tipo: 'colocarCasaInicial', jogador: 0, vertice: 'inexistente' },
      { tipo: 'moverCavalaria', jogador: 0, terreno: 999 },
      { tipo: 'jogarCarta', jogador: 0, carta: 999 },
      { tipo: 'pesquisar', jogador: 0, tecnologia: 'inexistente' },
      { tipo: 'descartar', jogador: 0, recursos: { pedra: -1 } },
      Object.defineProperty({}, 'tipo', {
        enumerable: true,
        get() {
          throw new Error('entradaHostil');
        },
      }),
    ];
    const gerador = criarRng(14829);
    for (let i = 0; i < 250; i++) {
      entradas.push({
        jogador: Math.floor(sortear(gerador) * 8),
        tipo: `inexistente${Math.floor(sortear(gerador) * 100)}`,
        valor: sortear(gerador),
      });
    }
    const antes = JSON.stringify(estado);
    for (const entrada of entradas) {
      let resultado: Resultado | null = null;
      expect(() => {
        resultado = aplicar(estado, entrada as Comando);
      }).not.toThrow();
      expect(resultado).toMatchObject({ ok: false, erro: { codigo: expect.any(String) } });
    }
    expect(JSON.stringify(estado)).toBe(antes);
  });

  it('comandos conhecidos sorteados são aceitos exatamente quando cobertos por alvos e limites publicados', () => {
    const gerador = criarRng(80021);
    const escolher = <T>(lista: readonly T[]): T =>
      lista[Math.floor(sortear(gerador) * lista.length)]!;
    const schemas: Record<string, Record<string, string>> = {
      colocarCasaInicial: { vertice: 'vertice' },
      colocarLigacaoInicial: { aresta: 'aresta', peca: 'peca' },
      rolar: {},
      descartar: { recursos: 'mao' },
      moverCavalaria: { terreno: 'terreno' },
      roubar: { vitima: 'jogador' },
      escolherRecurso: { recurso: 'recurso' },
      construirLigacao: { aresta: 'aresta', peca: 'peca' },
      moverBarco: { origem: 'aresta', destino: 'aresta' },
      construirCasa: { vertice: 'vertice' },
      evoluir: { vertice: 'vertice' },
      pesquisar: { tecnologia: 'tecnologia' },
      trocarBanco: { dar: 'recurso', receber: 'recurso' },
      proporTroca: { oferta: 'mao', pedido: 'mao' },
      responderTroca: { aceita: 'booleano' },
      fecharTroca: { parceiro: 'jogador' },
      cancelarTroca: {},
      comprarCarta: {},
      jogarCarta: { carta: 'indice' },
      ativarTerreno: { terreno: 'terreno' },
      recrutar: { vertice: 'vertice' },
      ativar: { vertice: 'vertice' },
      promover: { vertice: 'vertice' },
      moverSentinela: { origem: 'vertice', destino: 'vertice' },
      expulsarCavalaria: { vertice: 'vertice' },
      fortificar: { vertice: 'vertice' },
      entregarContrato: { contrato: 'indice' },
      encerrarTurno: {},
      padrao: {},
    };
    let aceitos = 0,
      recusados = 0;
    for (const modulos of combinacoes) {
      let estado = criarPartida(configuracao(modulos), { mapa: 8, jogo: 71 });
      for (let passo = 0; passo < 100 && estado.fase !== 'fim'; passo++) {
        if (passo % 5 === 0) {
          const geo = visao(estado, null).geografia;
          const publicadas = Object.fromEntries(
            estado.jogadores.map((j) => [j.id, acoesLegais(estado, j.id)]),
          );
          const valor = (formato: string): Json => {
            if (formato === 'vertice')
              return escolher([...Object.keys(geo.vertices), 'ausente', 0, null]);
            if (formato === 'aresta')
              return escolher([...Object.keys(geo.arestas), 'ausente', 0, null]);
            if (formato === 'jogador')
              return escolher([...estado.jogadores.map((j) => j.id), -1, 99, null]);
            if (formato === 'peca') return escolher(['rota', 'barco', 'inválida', 0]);
            if (formato === 'terreno')
              return Math.floor(sortear(gerador) * (geo.terrenos.length + 2)) - 1;
            if (formato === 'indice') return Math.floor(sortear(gerador) * 10) - 1;
            if (formato === 'recurso') return escolher([...recursos, 'inexistente']);
            if (formato === 'tecnologia')
              return escolher(['engenharia', 'abrigos', 'mercado', 'batedores', 'inexistente']);
            if (formato === 'booleano') return escolher([true, false, 0, 'sim']);
            return Object.fromEntries(
              recursos
                .filter(() => sortear(gerador) < 0.5)
                .map((r) => [r, Math.floor(sortear(gerador) * 7) - 1]),
            );
          };
          const candidatos: Comando[] = [];
          for (const [tipo, campos] of Object.entries(schemas)) {
            const comando: Comando = { tipo, jogador: escolher(estado.jogadores).id };
            for (const [chave, formato] of Object.entries(campos)) comando[chave] = valor(formato);
            candidatos.push(comando);
          }
          for (const j of estado.jogadores) {
            const concretas = publicadas[j.id]!.flatMap((a) => concreto(estado, j.id, a));
            if (!concretas.length) continue;
            for (let i = 0; i < 3; i++) {
              const legal = escolher(concretas);
              candidatos.push(legal, { ...legal, parametroExtra: true });
              const semParametro = { ...legal };
              const nomes = Object.keys(legal).filter((k) => k !== 'tipo' && k !== 'jogador');
              if (nomes.length) {
                delete semParametro[escolher(nomes)];
                candidatos.push(semParametro);
              }
              const alterado = { ...legal };
              if (nomes.length) {
                const parametro = escolher(nomes);
                alterado[parametro] = valor(schemas[legal.tipo]?.[parametro] ?? 'indice');
                candidatos.push(alterado);
              }
            }
          }
          congelar(estado);
          const antes = JSON.stringify(estado);
          for (const comando of candidatos) {
            const coberto = publicadas[comando.jogador]!.some((a) => cobertoPor(a, comando));
            const resultado = aplicar(estado, comando);
            expect(
              resultado.ok,
              `fase=${estado.fase}; comando=${JSON.stringify(comando)}; coberto=${coberto}`,
            ).toBe(coberto);
            if (resultado.ok) aceitos++;
            else {
              recusados++;
              expect(resultado.erro.codigo).toEqual(expect.any(String));
            }
          }
          expect(JSON.stringify(estado)).toBe(antes);
        }
        estado = sucesso(aplicar(estado, escolherComando(estado, gerador))).estado;
      }
    }
    expect(aceitos).toBeGreaterThan(100);
    expect(recusados).toBeGreaterThan(1000);
  }, 180_000);

  it('repete estado e eventos, mesmo após serializar a partida a cada comando', () => {
    const gerador = criarRng(539);
    for (const modulos of combinacoes) {
      const config = configuracao(modulos);
      const sementes = { mapa: 97, jogo: 28 };
      let original = criarPartida(config, sementes);
      let repeticao = criarPartida(copiar(config), copiar(sementes));
      let serializada = copiar(original);
      let anteriorEvento = -1;
      for (let passo = 0; passo < 180 && original.fase !== 'fim'; passo++) {
        const comando = congelar(escolherComando(original, gerador));
        const a = sucesso(aplicar(congelar(original), comando));
        const b = sucesso(aplicar(congelar(repeticao), comando));
        const c = sucesso(aplicar(congelar(serializada), copiar(comando)));
        expect(a).toEqual(b);
        expect(a).toEqual(c);
        expect(copiar(a)).toEqual(a);
        for (const evento of a.eventos) {
          expect(evento.n).toBe(anteriorEvento + 1);
          anteriorEvento = evento.n;
        }
        original = a.estado;
        repeticao = b.estado;
        serializada = copiar(c.estado);
      }
    }
  }, 180_000);

  it('todas as consultas aceitam argumentos congelados e devolvem dados independentes', () => {
    let estado = criarPartida(configuracao(['bando', 'contratos']), { mapa: 0, jogo: 0 });
    const gerador = criarRng(720);
    for (let i = 0; i < 50; i++)
      estado = sucesso(aplicar(estado, escolherComando(estado, gerador))).estado;
    congelar(estado);
    const antes = JSON.stringify(estado);
    for (const observador of [null, ...estado.jogadores.map((j) => j.id)]) {
      const vista = visao(estado, observador);
      expect(copiar(vista)).toEqual(vista);
      vista.jogadores.length = 0;
      vista.modulos = {};
      if (observador !== null) {
        const acoes = acoesLegais(estado, observador);
        acoes.length = 0;
        const padrao = acaoPadrao(estado, observador);
        if (padrao) padrao.tipo = 'alteradoFora';
      }
    }
    const pendentes = pendencias(estado);
    pendentes.length = 0;
    expect(JSON.stringify(estado)).toBe(antes);
  });

  it('visões removem segredos do gerador, baralho, mãos, Relíquias e estatísticas de rivais', () => {
    let estado = criarPartida(configuracao(['bando', 'contratos']), { mapa: 14, jogo: 17 });
    const gerador = criarRng(982);
    for (let i = 0; i < 30; i++)
      estado = sucesso(aplicar(estado, escolherComando(estado, gerador))).estado;
    for (const observador of [null, ...estado.jogadores.map((j) => j.id)]) {
      const vista = visao(congelar(estado), observador);
      const chaves = listarChaves(vista);
      for (const proibida of ['rng', 'baralho', 'sementeJogo'])
        expect(chaves).not.toContain(proibida);
      for (const j of vista.jogadores) {
        if (j.id === observador) continue;
        for (const campo of [
          'recursos',
          'cartas',
          'produzido',
          'gasto',
          'despejado',
          'pontosTotais',
        ])
          expect(Object.hasOwn(j, campo)).toBe(false);
      }
      const alterado = copiar(estado);
      alterado.rng.estado = 934234;
      alterado.modulos.cartas.baralho.reverse();
      for (const jogador of alterado.jogadores) {
        if (jogador.id === observador) continue;
        const total = recursos.reduce((s, r) => s + (jogador.recursos[r] ?? 0), 0);
        jogador.recursos = { ouro: total };
        const contadores = alterado.modulos.estatisticas.jogadores[jogador.id]!;
        contadores.produzido = { ouro: 813 };
        contadores.gasto = { pedra: 837 };
        contadores.despejado = { barro: 132 };
      }
      expect(visao(alterado, observador)).toEqual(vista);
    }
  });

  it('filtra eventos privados por destinatário e projeta somente a parte pública', () => {
    const eventos: Evento[] = [
      {
        n: 0,
        tipo: 'dadosRolados',
        turno: 1,
        autor: 0,
        dados: { jogador: 0, dados: [3, 4], soma: 7 },
        visivel: 'todos',
      },
      {
        n: 1,
        tipo: 'recursoRoubado',
        turno: 1,
        autor: 0,
        dados: { de: 1, para: 0, recurso: 'ouro' },
        visivel: [0, 1],
        publico: { de: 1, para: 0 },
      },
      {
        n: 2,
        tipo: 'cartaComprada',
        turno: 1,
        autor: 0,
        dados: { jogador: 0, carta: 'reliquia', ouro: 0 },
        visivel: [0],
      },
    ];
    congelar(eventos);
    const publico = eventosVisiveis(eventos, null);
    expect(publico).toHaveLength(2);
    expect(publico[1]!.dados).toEqual({ de: 1, para: 0 });
    expect(eventosVisiveis(eventos, 2)).toEqual(publico);
    expect(eventosVisiveis(eventos, 1)[1]!.dados).toEqual({ de: 1, para: 0, recurso: 'ouro' });
    expect(eventosVisiveis(eventos, 0)).toHaveLength(3);
    publico.find((e) => e.tipo === 'dadosRolados')!.dados.dados = [];
    expect(eventos.find((e) => e.tipo === 'dadosRolados')!.dados.dados).toEqual([3, 4]);
    expect(listarChaves(publico)).not.toContain('visivel');
    expect(listarChaves(publico)).not.toContain('publico');
  });

  it('chega a um limite alto de turnos usando só ações padrão ou alternando escolhas legais', () => {
    const gerador = criarRng(837);
    for (let modo = 0; modo < 2; modo++) {
      for (let i = 0; i < combinacoes.length; i++) {
        let estado = criarPartida(
          configuracao(combinacoes[i], ['pequeno', 'medio', 'grande'][i % 3]),
          { mapa: 46 + i, jogo: 45 + i },
        );
        for (
          let passo = 0;
          passo < 20000 && estado.fase !== 'fim' && estado.turno < 1000;
          passo++
        ) {
          for (const pendente of pendencias(estado)) {
            expect(
              acoesLegais(estado, pendente.jogador).some((a) => a.pagavel !== false && !a.motivo),
            ).toBe(true);
          }
          estado = sucesso(
            aplicar(estado, escolherComando(estado, gerador, modo === 0 || sortear(gerador) < 0.5)),
          ).estado;
        }
        expect(
          estado.fase === 'fim' || estado.turno >= 1000,
          `travou: modo=${modo} módulos=${combinacoes[i]?.join(',')} fase=${estado.fase} turno=${estado.turno}`,
        ).toBe(true);
      }
    }
  }, 180_000);

  it('mantém o estado compacto e aplicar abaixo de 2 ms em média no mapa grande com quatro jogadores', () => {
    let estado = criarPartida(configuracao(['bando', 'contratos'], 'grande', 4), {
      mapa: 8,
      jogo: 92,
    });
    let tempo = 0;
    let medidos = 0;
    const gerador = criarRng(72);
    for (let i = 0; i < 1120; i++) {
      const comando = escolherComando(estado, gerador, true);
      const inicio = performance.now();
      const resultado = aplicar(estado, comando);
      const duracao = performance.now() - inicio;
      estado = sucesso(resultado).estado;
      if (i >= 120) {
        tempo += duracao;
        medidos++;
      }
    }
    const media = tempo / medidos;
    const bytes = Buffer.byteLength(JSON.stringify(estado));
    console.info(
      `Desempenho aplicar: ${medidos} comandos, ${tempo.toFixed(1)} ms, média ${media.toFixed(3)} ms; estado ${bytes} bytes.`,
    );
    expect(media).toBeLessThan(2);
    expect(bytes).toBeLessThan(12_000);
    expect(listarChaves(estado)).not.toContain('registro');
    expect(listarChaves(estado)).not.toContain('diario');
  }, 180_000);
});
