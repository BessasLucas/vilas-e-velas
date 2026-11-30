import type { AcaoLegal, Comando, Json, Recursos, Visao } from '@vivelas/motor';

export type VisaoParaEscolha = Omit<Visao, 'sementeMapa'>;

/** Heurística de fumaça: escolhe somente comandos oferecidos pela mesa. */
export function escolherJogada(
  visao: VisaoParaEscolha,
  jogador: number,
  todas: AcaoLegal[],
  sorteio: () => number,
): Comando {
  const escolher = <T>(lista: T[]): T => lista[Math.floor(sorteio() * lista.length)]!;
  const proprio = visao.jogadores.find((j) => j.id === jogador)!;
  const mao = (proprio.recursos ?? {}) as Recursos;
  let acoes = todas.filter(
    (a) => a.pagavel !== false && !a.motivo && !['padrao', 'proporTroca'].includes(a.tipo),
  );
  if (!acoes.length) return { jogador, tipo: 'padrao' };

  // Uma troca de banco só recebe recursos que ajudam a pagar alguma ação publicada.
  const metas = todas.filter((a) => a.custo && a.tipo !== 'trocarBanco').map((a) => a.custo!);
  acoes = acoes.flatMap((a) => {
    if (a.tipo !== 'trocarBanco') return [a];
    const dar = a.alvos!.dar![0] as keyof Recursos;
    const taxa = Number(a.limites!.taxa);
    const receber = a.alvos!.receber!.filter((r) =>
      metas.some(
        (custo) =>
          (custo[r as keyof Recursos] ?? 0) > (mao[r as keyof Recursos] ?? 0) &&
          (mao[dar] ?? 0) - taxa >= (custo[dar] ?? 0),
      ),
    );
    return receber.length ? [{ ...a, alvos: { dar: [dar], receber } }] : [];
  });
  const pesos: Record<string, number> = {
    evoluir: 24,
    construirCasa: 22,
    pesquisar: 10,
    comprarCarta: 12,
    entregarContrato: 16,
    jogarCarta: 10,
    construirLigacao: 2,
    encerrarTurno: 0.2,
    trocarBanco: 1,
    moverBarco: 0.1,
    moverSentinela: 0.1,
  };
  const tipos = [...new Set(acoes.map((a) => a.tipo))];
  let restante = sorteio() * tipos.reduce((s, t) => s + (pesos[t] ?? 1), 0);
  const tipo = tipos.find((t) => (restante -= pesos[t] ?? 1) <= 0) ?? tipos.at(-1)!;
  const candidatas = acoes.filter((a) => a.tipo === tipo);
  const acao = escolher(candidatas);
  const comando: Comando = { jogador, tipo };
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {}))
    comando[parametro] = escolher(valores);

  if (tipo === 'descartar') {
    const maximos = { ...(acao.limites!.maximos as Record<string, number>) };
    const recursos: Record<string, number> = {};
    for (let i = 0; i < Number(acao.limites!.quantidade); i++) {
      const recurso = escolher(Object.keys(maximos).filter((r) => maximos[r]! > 0));
      maximos[recurso]!--;
      recursos[recurso] = (recursos[recurso] ?? 0) + 1;
    }
    comando.recursos = recursos;
  }
  if (tipo === 'escolherRecurso') {
    const opcoes = [...acao.alvos!.recurso!] as (keyof Recursos)[];
    comando.recurso = opcoes.sort((a, b) => (mao[a] ?? 0) - (mao[b] ?? 0))[0]!;
  }
  if (tipo === 'colocarCasaInicial') {
    const cobertos = new Set(
      Object.entries(visao.construcoes)
        .filter(([, c]) => c.dono === jogador)
        .flatMap(([v]) =>
          visao.geografia.vertices[v]!.terrenos.map((t) => visao.geografia.terrenos[t]!.tipo),
        ),
    );
    const opcoes = acao.alvos!.vertice! as string[];
    const notas = opcoes.map(
      (v) =>
        visao.geografia.vertices[v]!.terrenos.reduce((s, t) => {
          const terreno = visao.geografia.terrenos[t]!;
          return (
            s +
            (terreno.numero ? 6 - Math.abs(7 - terreno.numero) : 0) +
            (cobertos.has(terreno.tipo) ? 0 : 2)
          );
        }, 0) +
        sorteio() * 3,
    );
    comando.vertice = opcoes[notas.indexOf(Math.max(...notas))]!;
  }
  if (tipo === 'construirLigacao' || tipo === 'colocarLigacaoInicial') {
    const opcoes = candidatas.flatMap((a) => {
      let comandos: Comando[] = [{ jogador, tipo }];
      for (const [parametro, valores] of Object.entries(a.alvos ?? {}))
        comandos = comandos.flatMap((c) => valores.map((v: Json) => ({ ...c, [parametro]: v })));
      return comandos;
    });
    const notas = opcoes.map((c) => {
      const aresta = visao.geografia.arestas[c.aresta as string]!;
      let melhor = 0;
      const vistos = new Set([aresta.a, aresta.b]);
      let fila = [aresta.a, aresta.b].filter((v) => !visao.construcoes[v]);
      for (let passo = 0; passo < 5 && fila.length; passo++) {
        const proximos: string[] = [];
        for (const id of fila) {
          const v = visao.geografia.vertices[id]!;
          const alcancado = v.arestas.some((a) => visao.ligacoes[a]?.dono === jogador);
          if (!alcancado && v.vizinhos.every((vizinho) => !visao.construcoes[vizinho])) {
            const producao = v.terrenos.reduce((s, t) => {
              const numero = visao.geografia.terrenos[t]!.numero;
              return s + (numero ? 6 - Math.abs(7 - numero) : 0);
            }, 0);
            if (producao) melhor = Math.max(melhor, (3 + producao) * Math.pow(0.6, passo));
          }
          for (const aid of v.arestas) {
            const a = visao.geografia.arestas[aid]!;
            const outro = a.a === id ? a.b : a.a;
            if (
              vistos.has(outro) ||
              visao.construcoes[outro] ||
              visao.ligacoes[aid]?.dono != null ||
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
    });
    return opcoes[notas.indexOf(Math.max(...notas))]!;
  }
  return comando;
}

export function sorteador(semente = 0x51f15e): () => number {
  let estado = semente;
  return () => {
    estado = (Math.imul(1664525, estado) + 1013904223) >>> 0;
    return estado / 4294967296;
  };
}
