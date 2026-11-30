import { resolverRegras } from '@vivelas/conteudo';
import type { Recursos } from '@vivelas/conteudo';
import { simularVisao } from '@vivelas/motor';
import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';
import type { ConfiguracaoEstrategia, OrcamentoSimulacao } from './configuracao.js';
import {
  decidir,
  expandir,
  falta,
  idDoObservador,
  producaoVertice,
  recursosDe,
  valorLigacao,
  valorVertice,
} from './estrategia.js';

function descartePlanejado(vista: Visao, acoes: AcaoLegal[]): Comando {
  const jogador = idDoObservador(vista);
  const mao = recursosDe(vista.jogadores.find((j) => j.id === jogador)!.recursos);
  const definicoes = resolverRegras(vista.regras).definicoes;
  const objetivos = [
    ...Object.values(definicoes.base.custos),
    ...Object.entries(definicoes.base.tecnologias)
      .filter(([nome]) => {
        const tecnologias = vista.jogadores.find((j) => j.id === jogador)!.tecnologias;
        return !Array.isArray(tecnologias) || !tecnologias.includes(nome);
      })
      .map(([, t]) => t.custo),
    ...(vista.regras.modulos.includes('bando') ? Object.values(definicoes.bando.custos) : []),
  ];
  const alvo =
    objetivos
      .filter((custo) => falta(custo, mao) > 0)
      .sort((a, b) => falta(a, mao) - falta(b, mao))[0] ?? {};
  const acao = acoes.find((a) => a.tipo === 'descartar')!;
  const recursos: Recursos = {};
  for (let i = 0; i < Number(acao.limites!.quantidade); i++) {
    const recurso = (Object.keys(mao) as (keyof Recursos)[])
      .filter((r) => (mao[r] ?? 0) > 0)
      .sort((a, b) => {
        const valor = (r: keyof Recursos) =>
          r === 'ouro' ? -1 : (mao[r] ?? 0) - 2 * Math.min(mao[r] ?? 0, alvo[r] ?? 0);
        return valor(b) - valor(a);
      })[0]!;
    mao[recurso]!--;
    recursos[recurso] = (recursos[recurso] ?? 0) + 1;
  }
  return { jogador, tipo: 'descartar', recursos };
}

function valorBloqueio(vista: Visao, terrenoId: number, jogador: number): number {
  const terreno = vista.geografia.terrenos[terrenoId]!;
  const forca = terreno.numero ? 6 - Math.abs(7 - terreno.numero) : 0;
  return terreno.vertices.reduce((soma, id) => {
    const construcao = vista.construcoes[id];
    if (!construcao) return soma;
    const dono = vista.jogadores.find((j) => j.id === construcao.dono)!;
    if (Array.isArray(dono.tecnologias) && dono.tecnologias.includes('abrigos')) return soma;
    const peso = Math.min(construcao.nivel, 2) * forca;
    return soma + peso * (construcao.dono === jogador ? -3 : 1 + (Number(dono.pontos) / 4) ** 2);
  }, 0);
}

/** Avalia só a visão do observador, inclusive quando o mundo é simulado. */
function avaliar(vista: Visao, jogador: number): number {
  if (vista.vencedor !== null) return vista.vencedor === jogador ? 1000 : -1000;
  const proprio = vista.jogadores.find((j) => j.id === jogador)!;
  const rival = Math.max(
    ...vista.jogadores.filter((j) => j.id !== jogador).map((j) => Number(j.pontos)),
  );
  const producao: Record<string, number> = {};
  for (const [id, construcao] of Object.entries(vista.construcoes)) {
    if (construcao.dono !== jogador) continue;
    for (const terrenoId of vista.geografia.vertices[id]!.terrenos) {
      const terreno = vista.geografia.terrenos[terrenoId]!;
      if (!terreno.numero) continue;
      producao[terreno.tipo] =
        (producao[terreno.tipo] ?? 0) +
        (6 - Math.abs(7 - terreno.numero)) * Math.min(construcao.nivel, 2);
    }
  }
  const rende = Object.values(producao).reduce((soma, valor) => soma + valor, 0);
  const variedade = Object.values(producao).reduce((soma, valor) => soma + Math.sqrt(valor), 0);
  const mao = Object.values(recursosDe(proprio.recursos)).reduce((a, b) => a + b, 0);
  return (
    Number(proprio.pontosTotais ?? proprio.pontos) -
    rival * 0.5 +
    0.06 * rende +
    0.07 * variedade +
    0.03 * Math.min(resolverRegras(vista.regras).definicoes.base.limiteMao, mao)
  );
}

const TIPOS_SIMULADOS = new Set([
  'colocarCasaInicial',
  'construirCasa',
  'colocarLigacaoInicial',
  'construirLigacao',
  'moverCavalaria',
  'evoluir',
  'fortificar',
  'entregarContrato',
  'pesquisar',
  'jogarCarta',
  'comprarCarta',
  'responderTroca',
  'trocarBanco',
  'encerrarTurno',
]);

function notaCandidato(vista: Visao, comando: Comando, config: ConfiguracaoEstrategia): number {
  const jogador = comando.jogador;
  if (['colocarCasaInicial', 'construirCasa'].includes(comando.tipo))
    return (
      90 +
      valorVertice(vista, String(comando.vertice), jogador, vista.fase === 'preparacao', config)
    );
  if (['colocarLigacaoInicial', 'construirLigacao'].includes(comando.tipo))
    return (
      20 +
      valorLigacao(
        vista,
        String(comando.aresta),
        String(comando.peca),
        jogador,
        vista.fase === 'preparacao',
        config,
      )
    );
  if (comando.tipo === 'moverCavalaria')
    return valorBloqueio(vista, Number(comando.terreno), jogador);
  if (['evoluir', 'fortificar'].includes(comando.tipo))
    return 100 + producaoVertice(vista, String(comando.vertice));
  const prioridades: Record<string, number> = {
    entregarContrato: 150,
    pesquisar: 70,
    jogarCarta: 60,
    comprarCarta: 35,
    responderTroca: 30,
    trocarBanco: 10,
    encerrarTurno: 0,
  };
  return prioridades[comando.tipo] ?? -100;
}

export function decidirDificil(
  vista: Visao,
  acoes: AcaoLegal[],
  sorteio: () => number,
  config: ConfiguracaoEstrategia,
  orcamento: OrcamentoSimulacao,
): Comando {
  const normal = decidir(vista, acoes, sorteio, config);
  if (normal.tipo === 'descartar') return descartePlanejado(vista, acoes);
  if (!['preparacao', 'acoes', 'cavalaria', 'troca'].includes(vista.fase)) return normal;
  if (normal.tipo === 'responderTroca') {
    const comercio = vista.modulos.comercio as { proposta?: { de: number } };
    const autor = vista.jogadores.find((j) => j.id === comercio.proposta?.de);
    const proprio = vista.jogadores.find((j) => j.id === normal.jogador)!;
    if (
      autor &&
      Number(autor.pontos) > Number(proprio.pontos) &&
      Number(autor.pontos) >= config.pontosVitoria / 2
    )
      return { jogador: normal.jogador, tipo: 'responderTroca', aceita: false };
  }
  const elegiveis = acoes
    .filter(
      (a) =>
        a.pagavel !== false &&
        !a.motivo &&
        a.tipo !== 'padrao' &&
        !a.limites?.parametros &&
        a.tipo !== 'proporTroca' &&
        TIPOS_SIMULADOS.has(a.tipo),
    )
    .flatMap((a) => expandir(normal.jogador, a).map((c) => c.comando))
    .map((comando) => ({ comando, nota: notaCandidato(vista, comando, config) }))
    .filter((c) => c.nota > -100)
    .sort((a, b) => b.nota - a.nota)
    .map((c) => c.comando);
  const chave = (comando: Comando) => JSON.stringify(comando);
  const vistos = new Set([chave(normal)]);
  const opcoes = [normal];
  for (const candidato of elegiveis) {
    if (opcoes.length >= orcamento.opcoes) break;
    if (vistos.has(chave(candidato))) continue;
    vistos.add(chave(candidato));
    opcoes.push(candidato);
    if (opcoes.length >= orcamento.opcoes) break;
  }
  if (opcoes.length <= 1) return normal;
  const sementes = Array.from({ length: orcamento.amostras }, () =>
    Math.floor(sorteio() * 0x100000000),
  );
  let melhor = normal;
  let maior = -Infinity;
  let horizonteIncompleto = false;
  const turnoLimite = vista.turno + orcamento.rodadas * vista.jogadores.length;
  for (const [indice, opcao] of opcoes.entries()) {
    let soma = 0;
    for (const semente of sementes) {
      const resultado = simularVisao(
        vista,
        opcao,
        {
          semente,
          rodadas: orcamento.rodadas,
          maximoPassos: orcamento.maximoPassos,
        },
        (v, a, rng) => decidir(v, a, rng, config),
      );
      if (resultado.visao.fase !== 'fim' && resultado.visao.turno < turnoLimite)
        horizonteIncompleto = true;
      soma += resultado.comandoAceito ? avaliar(resultado.visao, normal.jogador) : -Infinity;
    }
    const nota = soma / sementes.length - (indice === 0 ? 0 : orcamento.margem);
    if (nota > maior) {
      maior = nota;
      melhor = opcao;
    }
  }
  // Cortes em fases/turnos diferentes não são contrafactuais comparáveis: uma
  // alternativa ainda pode não ter sofrido a mesma oportunidade dos adversários.
  return horizonteIncompleto ? normal : melhor;
}
