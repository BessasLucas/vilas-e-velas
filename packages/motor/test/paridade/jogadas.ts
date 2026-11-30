import { recursos, recursosBasicos } from '@vivelas/conteudo';
import type { Recurso } from '@vivelas/conteudo';
import { acoesLegais, pendencias } from '../../src/index.js';
import type { AcaoLegal, Comando, Estado, Json } from '../../src/index.js';
import { criarContexto } from '../../src/nucleo.js';
import { verticesIniciais, verticeLivre } from '../../src/modulos/base-consultas.js';

export function concretizar(
  estado: Estado,
  jogador: number,
  acao: AcaoLegal,
  sorteio: () => number,
): Comando | null {
  if (acao.pagavel === false || acao.motivo || acao.tipo === 'padrao') return null;
  const comando: Comando = { jogador, tipo: acao.tipo };
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {})) {
    if (!valores.length) return null;
    comando[parametro] = valores[Math.floor(sorteio() * valores.length)]!;
  }
  if (acao.tipo === 'descartar') {
    const mao = { ...estado.jogadores.find((j) => j.id === jogador)!.recursos };
    const descartados: Partial<Record<Recurso, number>> = {};
    const quantidade = estado.modulos.cavalaria.descartes[jogador]!;
    for (let i = 0; i < quantidade; i++) {
      const tipos = recursos.filter((r) => (mao[r] ?? 0) > 0);
      const recurso = tipos[Math.floor(sorteio() * tipos.length)]!;
      mao[recurso]!--;
      descartados[recurso] = (descartados[recurso] ?? 0) + 1;
    }
    comando.recursos = descartados;
  }
  if (acao.tipo === 'proporTroca') {
    const mao = estado.jogadores.find((j) => j.id === jogador)!.recursos;
    const tipos = recursos.filter((r) => (mao[r] ?? 0) > 0);
    if (!tipos.length) return null;
    const dar = tipos[Math.floor(sorteio() * tipos.length)]!;
    const outros = recursos.filter((r) => r !== dar);
    const receber = outros[Math.floor(sorteio() * outros.length)]!;
    comando.oferta = { [dar]: 1 };
    comando.pedido = { [receber]: 1 };
  }
  return comando;
}
const pesos: Record<string, number> = {
  evoluir: 20,
  construirCasa: 18,
  pesquisar: 14,
  comprarCarta: 10,
  fortificar: 10,
  entregarContrato: 12,
  jogarCarta: 8,
  construirLigacao: 2,
  encerrarTurno: 0.3,
  trocarBanco: 1,
  proporTroca: 0.15,
  cancelarTroca: 1,
  fecharTroca: 10,
  recrutar: 1,
  ativar: 1,
  promover: 1,
  moverSentinela: 0.2,
  moverBarco: 0.1,
  expulsarCavalaria: 0.1,
};
export function sortearJogada(estado: Estado, sorteio: () => number): Comando {
  const pendentes = pendencias(estado);
  const id = pendentes[Math.floor(sorteio() * pendentes.length)]!.jogador;
  const todas = acoesLegais(estado, id);
  let acoes = todas.filter((a) => a.pagavel !== false && !a.motivo && a.tipo !== 'padrao');
  if (estado.fase === 'troca') {
    // D3: cada rival resolve sua resposta antes de o autor fechar ou cancelar.
    const proposta = estado.modulos.comercio.proposta!;
    const esperando = estado.jogadores.filter(
      (j) => j.id !== proposta.de && proposta.respostas[j.id] === null,
    );
    if (esperando.length) {
      const rival = esperando[Math.floor(sorteio() * esperando.length)]!.id;
      const responder = acoesLegais(estado, rival).find((a) => a.tipo === 'responderTroca')!;
      return concretizar(estado, rival, responder, sorteio)!;
    }
  }
  if (estado.fase === 'preparacao' && estado.modulos.preparacao.etapa === 'casa') {
    const ctx = criarContexto(estado);
    const vertices = verticesIniciais(ctx);
    // Todos os pontos continuam sorteáveis; pontos produtivos são mais prováveis.
    const cobertos = new Set(
      Object.entries(estado.construcoes)
        .filter(([, c]) => c.dono === id)
        .flatMap(([v]) =>
          ctx.geografia.vertices[v]!.terrenos.map((t) => ctx.geografia.terrenos[t]!.tipo),
        ),
    );
    const valores = vertices.map(
      (v) =>
        v.terrenos.reduce((s, t) => {
          const terreno = ctx.geografia.terrenos[t]!;
          return (
            s +
            (terreno.numero
              ? 6 - Math.abs(7 - terreno.numero) + (cobertos.has(terreno.tipo) ? 0 : 2)
              : 0)
          );
        }, 0) +
        sorteio() * 3,
    );
    const indice = valores.indexOf(Math.max(...valores));
    return { jogador: id, tipo: 'colocarCasaInicial', vertice: vertices[indice]!.id };
  }
  if (estado.fase === 'acoes') {
    const mao = estado.jogadores.find((j) => j.id === id)!.recursos;
    const metas = todas.filter((a) => a.custo && a.tipo !== 'trocarBanco').map((a) => a.custo!);
    acoes = acoes.flatMap((a) => {
      if (a.tipo !== 'trocarBanco') return [a];
      const dar = a.alvos!.dar![0] as Recurso,
        taxa = Number(a.limites!.taxa);
      const receber = a.alvos!.receber!.filter((r) =>
        metas.some(
          (custo) =>
            (custo[r as Recurso] ?? 0) > (mao[r as Recurso] ?? 0) &&
            (mao[dar] ?? 0) - taxa >= (custo[dar] ?? 0),
        ),
      );
      return receber.length ? [{ ...a, alvos: { dar: [dar], receber } }] : [];
    });
  }
  if (estado.modulos.comercio.propostasNoTurno > 0)
    acoes = acoes.filter((a) => a.tipo !== 'proporTroca');
  // Sorteia primeiro o tipo, depois os alvos; muitos alvos de ligações não devem
  // tornar construir uma ligação mais provável do que obter pontos.
  const tipos = [...new Set(acoes.map((a) => a.tipo))];
  const valores = tipos.map((t) => pesos[t] ?? 1);
  let escolha = sorteio() * valores.reduce((a, b) => a + b, 0);
  let indice = 0;
  while (indice < valores.length - 1 && (escolha -= valores[indice]!) > 0) indice++;
  const candidatas = acoes.filter((a) => a.tipo === tipos[indice]);
  const acao = candidatas[Math.floor(sorteio() * candidatas.length)]!;
  const comando = concretizar(estado, id, acao, sorteio);
  if (!comando) throw new Error(`acaoSemConcretizacao:${JSON.stringify(acao)}`);
  if (comando.tipo === 'construirLigacao' || comando.tipo === 'colocarLigacaoInicial') {
    const ctx = criarContexto(estado);
    const opcoes = candidatas.flatMap((a) => expandirAlvos(a, id));
    const valor = (c: Comando): number => {
      const aresta = ctx.geografia.arestas[c.aresta as string]!;
      let melhor = 0;
      const vistos = new Set([aresta.a, aresta.b]);
      let fila = [aresta.a, aresta.b].filter((v) => !estado.construcoes[v]);
      for (let passo = 0; passo < 5 && fila.length; passo++) {
        const proximos: string[] = [];
        for (const vid of fila) {
          const v = ctx.geografia.vertices[vid]!;
          const alcancado = v.arestas.some((a) => estado.ligacoes[a]?.dono === id);
          if (verticeLivre(ctx, v) && !alcancado) {
            const producao = v.terrenos.reduce(
              (s, t) =>
                s +
                (ctx.geografia.terrenos[t]!.numero
                  ? 6 - Math.abs(7 - ctx.geografia.terrenos[t]!.numero!)
                  : 0),
              0,
            );
            melhor = Math.max(melhor, (3 + producao) * Math.pow(0.6, passo));
          }
          for (const aid of v.arestas) {
            const a = ctx.geografia.arestas[aid]!,
              outro = a.a === vid ? a.b : a.a;
            if (
              vistos.has(outro) ||
              estado.construcoes[outro] ||
              estado.ligacoes[aid]?.dono != null ||
              !(c.peca === 'barco' ? a.agua : a.terra)
            )
              continue;
            vistos.add(outro);
            proximos.push(outro);
          }
        }
        fila = proximos;
      }
      return melhor + sorteio() * 2;
    };
    const notas = opcoes.map(valor);
    return opcoes[notas.indexOf(Math.max(...notas))]!;
  }
  if (comando.tipo === 'escolherRecurso') {
    const mao = estado.jogadores.find((j) => j.id === id)!.recursos;
    comando.recurso = [...recursosBasicos].sort((a, b) => (mao[a] ?? 0) - (mao[b] ?? 0))[0]!;
  }
  return comando;
}
export function expandirAlvos(acao: AcaoLegal, jogador: number): Comando[] {
  let comandos: Comando[] = [{ jogador, tipo: acao.tipo }];
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {})) {
    comandos = comandos.flatMap((c) => valores.map((v: Json) => ({ ...c, [parametro]: v })));
  }
  return comandos;
}
