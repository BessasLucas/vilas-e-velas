/**
 * O oráculo é carregado sem qualquer alteração nos arquivos publicados.
 * D4: novoJogo só fornece a geografia e o estado inicial. Reconstruímos o baralho
 * na ordem de CARTAS e o embaralhamos com a semente privada; substituímos rng e
 * regeneramos os contratos iniciais com a sequência privada já após o baralho.
 * D3: depois de proporTroca, respostas.fill(null) reproduz o servidor publicado.
 * D1/D2: a preparação sorteia os alvos novos; recusas divergentes têm testes próprios.
 * D5: frases/diário ficam fora do estado comparado; eventos por jogada são conferidos.
 * D6: contadores são projetados em modulos.estatisticas. D7: consultas novas são
 * congeladas nos testes de contrato. D8: comandos padrao nunca entram neste arnês.
 */
import { createRequire } from 'node:module';
import type { Comando, Estado } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { ordemPreparacao, pontuacao } from '../../src/modulos/base-consultas.js';
import type { EstiloMapa } from '@vivelas/conteudo';

export const estilosLegado: Record<EstiloMapa, string> = {
  marAberto: 'classico',
  terraFirme: 'continente',
  ilhasIrmas: 'irmas',
  cordilheira: 'cordilheira',
  passagem: 'passagem',
  sertao: 'sertao',
};

// Esta fronteira é deliberadamente não tipada: o oráculo CommonJS precede TypeScript.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Legado = Record<string, any>;
const carregar = createRequire(import.meta.url);
export const Regras = carregar('../../../../js/regras.js') as Legado;
export const Tabuleiro = carregar('../../../../js/tabuleiro.js') as Legado;
const nomes: Record<string, string> = {
  concreto: 'pedra',
  minerio: 'barro',
  cereal: 'feno',
  flora: 'madeira',
  comida: 'ovelha',
  propulsao: 'engenharia',
  escudos: 'abrigos',
  sondas: 'batedores',
  pulso: 'safraExtra',
  desvio: 'ventoForte',
  contrabando: 'pedagio',
  veio: 'pepita',
  fantasma: 'mutirao',
  nave: 'barco',
  enxame: 'bando',
  anomalia: 'cavalaria',
};
const antigos = Object.fromEntries(Object.entries(nomes).map(([a, b]) => [b, a]));
export function traduzir(valor: unknown, tabela = nomes): unknown {
  if (typeof valor === 'string') return tabela[valor] ?? valor;
  if (Array.isArray(valor)) return valor.map((v) => traduzir(v, tabela));
  if (valor && typeof valor === 'object')
    return Object.fromEntries(
      Object.entries(valor).map(([k, v]) => [tabela[k] ?? k, traduzir(v, tabela)]),
    );
  return valor;
}
function contratoInicial(jogo: Legado): Legado {
  const destino = jogo.entrepostos[Math.floor(jogo.rng() * jogo.entrepostos.length)];
  const outros = Tabuleiro.embaralhar(
    Regras.RECURSOS.filter((r: string) => r !== destino.recurso),
    jogo.rng,
  );
  const grande = jogo.rng() < 0.4;
  return {
    id: jogo.contratos.proximoId++,
    entreposto: destino.id,
    pedido: grande
      ? { [outros[0]]: 2, [outros[1]]: 2, [outros[2]]: 1 }
      : { [outros[0]]: 2, [outros[1]]: 1 },
    premio: grande ? { pontos: 1, ouro: 2 } : { pontos: 0, ouro: 4 },
    prazo: Regras.PRAZO_CONTRATO,
  };
}
export function criarOraculo(estado: Estado, sementeJogo: number): Legado {
  const jogo = Regras.novoJogo({
    jogadores: estado.jogadores.map((j) => ({ nome: String(j.id), bot: j.bot })),
    mapa: estado.mapa.id,
    estilo: estilosLegado[estado.geografia.estilo],
    semente: estado.sementeMapa,
    enxame: !!estado.modulos.bando,
    contratos: !!estado.modulos.contratos,
  });
  jogo.rng = Tabuleiro.criarRng(sementeJogo);
  jogo.baralho = Object.entries(Regras.CARTAS).flatMap(([tipo, definicao]) =>
    Array((definicao as { quantidade: number }).quantidade).fill(tipo),
  );
  Tabuleiro.embaralhar(jogo.baralho, jogo.rng);
  if (jogo.contratos) {
    jogo.contratos = { abertos: [], proximoId: 1, entregouNoTurno: false };
    while (jogo.contratos.abertos.length < 3) jogo.contratos.abertos.push(contratoInicial(jogo));
  }
  return jogo;
}
const comandos: Record<string, [string, string[]]> = {
  colocarCasaInicial: ['colocarPostoInicial', ['vertice']],
  colocarLigacaoInicial: ['colocarRotaInicial', ['aresta', 'peca']],
  rolar: ['rolar', []],
  descartar: ['descartar', ['recursos']],
  moverCavalaria: ['moverTempestade', ['terreno']],
  roubar: ['roubar', ['vitima']],
  escolherRecurso: ['escolherRecurso', ['recurso']],
  construirLigacao: ['construirLigacao', ['aresta', 'peca']],
  moverBarco: ['moverBarco', ['origem', 'destino']],
  construirCasa: ['construirPosto', ['vertice']],
  evoluir: ['evoluir', ['vertice']],
  pesquisar: ['pesquisar', ['tecnologia']],
  trocarBanco: ['trocarBanco', ['dar', 'receber']],
  proporTroca: ['proporTroca', ['oferta', 'pedido']],
  responderTroca: ['responderTroca', ['aceita']],
  fecharTroca: ['fecharTroca', ['parceiro']],
  cancelarTroca: ['cancelarTroca', []],
  comprarCarta: ['comprarCarta', []],
  jogarCarta: ['jogarCarta', ['carta']],
  ativarTerreno: ['ativarSetor', ['terreno']],
  recrutar: ['recrutar', ['vertice']],
  ativar: ['ativar', ['vertice']],
  promover: ['promover', ['vertice']],
  moverSentinela: ['moverSentinela', ['origem', 'destino']],
  expulsarCavalaria: ['expulsarTempestade', ['vertice']],
  fortificar: ['fortificar', ['vertice']],
  entregarContrato: ['entregarContrato', ['contrato']],
  encerrarTurno: ['encerrarTurno', []],
};
export function aplicarOraculo(jogo: Legado, comando: Comando): boolean {
  const entrada = comandos[comando.tipo];
  if (!entrada || comando.jogador < 0 || comando.jogador >= jogo.jogadores.length) return false;
  const pessoal = comando.tipo === 'descartar' || comando.tipo === 'responderTroca';
  if (!pessoal && jogo.atual !== comando.jogador) return false;
  const [tipo, campos] = entrada;
  const args = campos.map((c) => traduzir(comando[c], antigos));
  const aceito = pessoal
    ? Regras[tipo](jogo, comando.jogador, ...args)
    : Regras[tipo](jogo, ...args);
  if (aceito && tipo === 'proporTroca') jogo.proposta.respostas.fill(null);
  return !!aceito;
}
export function normalizarOraculo(jogo: Legado): Legado {
  const modulos: Legado = {
    preparacao: {
      etapa: jogo.etapa === 'posto' ? 'casa' : 'ligacao',
      ordem: jogo.ordemPreparacao,
      indice: jogo.indicePreparacao,
      ultimaCasa: jogo.ultimoPosto,
      // O legado não sorteia a ordem; a paridade fica presa à edição 2, em que o sorteio é null.
      sorteio: null,
    },
    producao: { dados: jogo.dados, ultimaProducao: jogo.ultimaProducao },
    cavalaria: {
      terreno: jogo.anomalia,
      descartes: jogo.descartes,
      alvosRoubo: jogo.alvosRoubo,
      ultimoRoubo: jogo.ultimoRoubo,
      semRoubo: jogo.semRoubo,
      escolhasPendentes: jogo.escolhasPendentes,
    },
    construcao: { barcoMovido: jogo.naveMovida, ligacoesGratis: jogo.rotasGratis },
    comercio: {
      proposta: jogo.proposta
        ? {
            ...jogo.proposta,
            respostas: Object.fromEntries(
              jogo.proposta.respostas.map((r: unknown, i: number) => [i, r]),
            ),
          }
        : null,
      propostasNoTurno: jogo.propostasNoTurno,
    },
    cartas: { baralho: jogo.baralho, cartaJogada: jogo.cartaJogada },
    pontuacao: { donoRede: jogo.donoRede },
    estatisticas: {
      rolagens: jogo.rolagens,
      historicoPontos: jogo.historicoPontos,
      jogadores: Object.fromEntries(
        jogo.jogadores.map((j: Legado) => [
          j.id,
          { produzido: j.produzido, gasto: j.gasto, despejado: j.despejado },
        ]),
      ),
    },
  };
  if (jogo.enxame)
    modulos.bando = {
      ...jogo.enxame,
      sentinelas: Object.fromEntries(
        Object.values(jogo.vertices)
          .filter((v) => (v as Legado).sentinela)
          .map((v) => [(v as Legado).id, (v as Legado).sentinela]),
      ),
      defesas: Object.fromEntries(jogo.jogadores.map((j: Legado) => [j.id, j.defesas])),
    };
  if (jogo.contratos)
    modulos.contratos = {
      ...jogo.contratos,
      jogadores: Object.fromEntries(
        jogo.jogadores.map((j: Legado) => [
          j.id,
          { entregas: j.entregas, pontos: j.pontosContratos },
        ]),
      ),
    };
  const construcoes = Object.fromEntries(
    Object.values(jogo.vertices)
      .filter((v) => (v as Legado).dono !== null)
      .map((v) => {
        const vertice = v as Legado;
        return [vertice.id, { dono: vertice.dono, nivel: vertice.nivel }];
      }),
  );
  const ligacoes = Object.fromEntries(
    Object.values(jogo.arestas)
      .filter((a) => (a as Legado).dono !== null || (a as Legado).turno != null)
      .map((a) => {
        const aresta = a as Legado;
        return [
          aresta.id,
          {
            dono: aresta.dono,
            peca: aresta.peca,
            ...(aresta.turno == null ? {} : { turno: aresta.turno }),
          },
        ];
      }),
  );
  return traduzir({
    fase: jogo.fase === 'pulso' ? 'safra' : jogo.fase,
    atual: jogo.atual,
    turno: jogo.turno,
    vencedor: jogo.vencedor,
    rng: { estado: jogo.rng.estado() },
    construcoes,
    ligacoes,
    modulos,
    jogadores: jogo.jogadores.map((j: Legado) => ({
      id: j.id,
      bot: j.bot,
      recursos: j.recursos,
      tecnologias: j.tecnologias,
      cartas: j.cartas,
      ilhasNatais: j.ilhasNatais,
      pontos: j.pontos,
      pontosTotais: j.pontosTotais,
      pioneiro: j.pioneiro,
      maiorRede: j.maiorRede,
    })),
  }) as Legado;
}
export function normalizarNovo(estado: Estado): Legado {
  const contexto = criarContexto(estado);
  const modulos = Object.fromEntries(
    Object.entries(estado.modulos).filter(([, v]) => v && Object.keys(v).length),
  );
  modulos.preparacao = { ...estado.modulos.preparacao, ordem: ordemPreparacao(contexto) };
  return {
    fase: estado.fase,
    atual: estado.atual,
    turno: estado.turno,
    vencedor: estado.vencedor,
    rng: estado.rng,
    construcoes: estado.construcoes,
    ligacoes: estado.ligacoes,
    modulos,
    jogadores: estado.jogadores.map((j) => ({ ...j, ...pontuacao(contexto, j.id) })),
  };
}
export function primeiraDiferenca(a: unknown, b: unknown, caminho = '$'): string | null {
  if (Object.is(a, b)) return null;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object')
    return `${caminho}: novo=${JSON.stringify(a)} legado=${JSON.stringify(b)}`;
  const x = a as Record<string, unknown>,
    y = b as Record<string, unknown>;
  for (const chave of new Set([...Object.keys(x), ...Object.keys(y)])) {
    if (!Object.hasOwn(x, chave) || !Object.hasOwn(y, chave))
      return `${caminho}.${chave}: campo ausente`;
    const diferenca = primeiraDiferenca(x[chave], y[chave], `${caminho}.${chave}`);
    if (diferenca) return diferenca;
  }
  return null;
}
