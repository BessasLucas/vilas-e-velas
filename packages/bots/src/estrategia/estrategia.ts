import type { AcaoLegal, Comando, Recursos, Visao } from '@vivelas/motor';

import type { ConfiguracaoEstrategia } from './configuracao.js';

const RECURSOS = ['pedra', 'barro', 'feno', 'madeira', 'ovelha', 'ouro'] as const;
const RECURSOS_BASICOS = RECURSOS.slice(0, -1);
type Recurso = (typeof RECURSOS)[number];
type Registro = Record<string, unknown>;
type Candidato = { acao: AcaoLegal; comando: Comando };

const objeto = (valor: unknown): valor is Registro =>
  valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const numero = (valor: unknown, padrao = 0): number =>
  typeof valor === 'number' && Number.isFinite(valor) ? valor : padrao;
const texto = (valor: unknown): string => (typeof valor === 'string' ? valor : '');
const lista = (valor: unknown): unknown[] => (Array.isArray(valor) ? valor : []);
const modulo = (visao: Visao, id: string): Registro =>
  objeto(visao.modulos[id]) ? visao.modulos[id] : {};
const jogadorPorId = (visao: Visao, id: number): Registro | undefined =>
  visao.jogadores.find((jogador) => jogador.id === id);

export function idDoObservador(visao: Visao): number {
  const proprio = visao.jogadores.find(
    (jogador) => objeto(jogador.recursos) || Array.isArray(jogador.cartas),
  );
  if (!proprio || typeof proprio.id !== 'number') throw new Error('visaoSemObservador');
  return proprio.id;
}

export function recursosDe(valor: unknown): Recursos {
  if (!objeto(valor)) return {};
  return Object.fromEntries(
    RECURSOS.flatMap((recurso) => {
      const quantidade = numero(valor[recurso]);
      return quantidade > 0 ? [[recurso, quantidade]] : [];
    }),
  );
}

const quantidade = (mao: Recursos, recurso: Recurso): number => mao[recurso] ?? 0;
const totalRecursos = (mao: Recursos): number =>
  RECURSOS.reduce((soma, recurso) => soma + quantidade(mao, recurso), 0);
const somaMao = (mao: Recursos): number => Object.values(mao).reduce((a, b) => a + b, 0);

function acoesDisponiveis(acoes: AcaoLegal[]): AcaoLegal[] {
  return acoes.filter((acao) => acao.pagavel !== false && !acao.motivo && acao.tipo !== 'padrao');
}

export function expandir(jogador: number, acao: AcaoLegal): Candidato[] {
  let comandos: Comando[] = [{ jogador, tipo: acao.tipo }];
  for (const [parametro, valores] of Object.entries(acao.alvos ?? {})) {
    comandos = comandos.flatMap((comando) =>
      valores.map((valor) => ({ ...comando, [parametro]: valor })),
    );
  }
  return comandos.map((comando) => ({ acao, comando }));
}

function candidatos(jogador: number, acoes: AcaoLegal[], tipo: string): Candidato[] {
  return acoes
    .filter((acao) => acao.tipo === tipo && acao.pagavel !== false && !acao.motivo)
    .flatMap((acao) => expandir(jogador, acao));
}

function melhor<T>(
  itens: readonly T[],
  valor: (item: T) => number,
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): T | null {
  let escolhido: T | null = null;
  let maior = -Infinity;
  for (const item of itens) {
    const nota = valor(item) + sorteio() * configuracao.desempateAleatorio;
    if (nota > maior) {
      maior = nota;
      escolhido = item;
    }
  }
  return escolhido;
}

const forca = (valor: unknown): number => {
  const n = numero(valor);
  return n ? 6 - Math.abs(7 - n) : 0;
};

function construcao(visao: Visao, vertice: string): { dono: number; nivel: number } | null {
  const valor = visao.construcoes[vertice];
  return valor ? { dono: valor.dono, nivel: valor.nivel } : null;
}

function sentinelas(visao: Visao): Registro {
  const valor = modulo(visao, 'bando').sentinelas;
  return objeto(valor) ? valor : {};
}

function verticeOcupado(visao: Visao, id: string): boolean {
  return !!visao.construcoes[id] || Object.hasOwn(sentinelas(visao), id);
}

function verticeLivre(visao: Visao, id: string): boolean {
  const vertice = visao.geografia.vertices[id];
  return (
    !!vertice &&
    vertice.terrenos.length > 0 &&
    !verticeOcupado(visao, id) &&
    vertice.vizinhos.every((vizinho) => !visao.construcoes[vizinho])
  );
}

function temLigacao(visao: Visao, id: string, jogador: number, peca?: string): boolean {
  return visao.geografia.vertices[id]!.arestas.some((aresta) => {
    const ligacao = visao.ligacoes[aresta];
    return ligacao?.dono === jogador && (!peca || ligacao.peca === peca);
  });
}

function situacao(visao: Visao, jogador: number) {
  const tipos = new Set<string>();
  const ilhas = new Set<number>();
  let temCosta = false;
  for (const [id, construcaoAtual] of Object.entries(visao.construcoes)) {
    if (construcaoAtual.dono !== jogador) continue;
    const vertice = visao.geografia.vertices[id]!;
    for (const terrenoId of vertice.terrenos) {
      const terreno = visao.geografia.terrenos[terrenoId]!;
      tipos.add(terreno.tipo);
      ilhas.add(terreno.ilha);
    }
    if (vertice.arestas.some((aresta) => visao.geografia.arestas[aresta]!.agua)) temCosta = true;
  }
  const proprio = jogadorPorId(visao, jogador);
  for (const ilha of lista(proprio?.ilhasNatais)) if (typeof ilha === 'number') ilhas.add(ilha);
  return { tipos, ilhas, temCosta };
}

export function valorVertice(
  visao: Visao,
  id: string,
  jogador: number,
  preparacao: boolean,
  configuracao: ConfiguracaoEstrategia,
): number {
  const vertice = visao.geografia.vertices[id];
  if (!vertice) return -Infinity;
  const atual = situacao(visao, jogador);
  const novos = new Set<string>();
  let valor = 0;
  for (const terrenoId of vertice.terrenos) {
    const terreno = visao.geografia.terrenos[terrenoId]!;
    if (terreno.tipo === 'deserto') continue;
    valor += forca(terreno.numero) * (terreno.tipo === 'garimpo' ? configuracao.pesoOuro : 1);
    if (!atual.tipos.has(terreno.tipo)) novos.add(terreno.tipo);
  }
  valor += novos.size * configuracao.bonusRecursoNovo;
  if (vertice.entreposto)
    valor += visao.regras.modulos.includes('contratos')
      ? configuracao.bonusEntrepostoComContratos
      : configuracao.bonusEntreposto;
  if (!atual.temCosta && vertice.arestas.some((aresta) => visao.geografia.arestas[aresta]!.agua))
    valor += configuracao.bonusPrimeiraCosta;
  const primeiroTerreno = visao.geografia.terrenos[vertice.terrenos[0]!];
  if (!preparacao && primeiroTerreno && !atual.ilhas.has(primeiroTerreno.ilha))
    valor += configuracao.bonusIlhaNova;
  return valor;
}

function aceita(visao: Visao, aresta: string, peca: string): boolean {
  const alvo = visao.geografia.arestas[aresta];
  return !!alvo && (peca === 'barco' ? alvo.agua : alvo.terra);
}

export function valorLigacao(
  visao: Visao,
  arestaId: string,
  peca: string,
  jogador: number,
  preparacao: boolean,
  configuracao: ConfiguracaoEstrategia,
): number {
  const aresta = visao.geografia.arestas[arestaId];
  if (!aresta) return -Infinity;
  let valor = 0;
  for (const ponta of [aresta.a, aresta.b]) {
    if (verticeOcupado(visao, ponta)) continue;
    if (!preparacao && temLigacao(visao, ponta, jogador, peca)) continue;
    const vistos = new Set([aresta.a, aresta.b]);
    let fronteira = [ponta];
    for (let passo = 0; passo <= configuracao.alcance && fronteira.length; passo++) {
      const proxima: string[] = [];
      for (const id of fronteira) {
        if (verticeLivre(visao, id) && !temLigacao(visao, id, jogador)) {
          const nota =
            (passo === 0 ? configuracao.bonusPontaLigacao : 0) +
            valorVertice(visao, id, jogador, preparacao, configuracao) *
              configuracao.descontoDistancia ** passo;
          valor = Math.max(valor, nota);
        }
        for (const adjacente of visao.geografia.vertices[id]!.arestas) {
          const a = visao.geografia.arestas[adjacente]!;
          const outro = a.a === id ? a.b : a.a;
          if (
            vistos.has(outro) ||
            verticeOcupado(visao, outro) ||
            visao.ligacoes[adjacente]?.dono != null ||
            !aceita(visao, adjacente, peca)
          )
            continue;
          vistos.add(outro);
          proxima.push(outro);
        }
      }
      fronteira = proxima;
    }
  }
  return valor;
}

function distanciaPorLigacao(
  visao: Visao,
  arestaInicial: string,
  peca: string,
  alcance: number,
  alvo: (vertice: string) => boolean,
): number | null {
  const aresta = visao.geografia.arestas[arestaInicial];
  if (!aresta) return null;
  const vistos = new Set([aresta.a, aresta.b]);
  let fronteira = [aresta.a, aresta.b];
  for (let passos = 0; passos <= alcance && fronteira.length; passos++) {
    const proxima: string[] = [];
    for (const id of fronteira) {
      if (!verticeOcupado(visao, id) && alvo(id)) return passos;
      for (const adjacente of visao.geografia.vertices[id]!.arestas) {
        const a = visao.geografia.arestas[adjacente]!;
        const outro = a.a === id ? a.b : a.a;
        if (
          vistos.has(outro) ||
          verticeOcupado(visao, outro) ||
          visao.ligacoes[adjacente]?.dono != null ||
          !aceita(visao, adjacente, peca)
        )
          continue;
        vistos.add(outro);
        proxima.push(outro);
      }
    }
    fronteira = proxima;
  }
  return null;
}

export function producaoVertice(visao: Visao, vertice: string): number {
  return visao.geografia.vertices[vertice]!.terrenos.reduce(
    (soma, id) => soma + forca(visao.geografia.terrenos[id]!.numero),
    0,
  );
}

function valorPontoSentinela(
  visao: Visao,
  vertice: string,
  jogador: number,
  configuracao: ConfiguracaoEstrategia,
): number {
  let valor = verticeLivre(visao, vertice)
    ? -valorVertice(visao, vertice, jogador, false, configuracao)
    : 0;
  for (const terrenoId of visao.geografia.vertices[vertice]!.terrenos) {
    const terreno = visao.geografia.terrenos[terrenoId]!;
    if (terreno.vertices.some((id) => visao.construcoes[id]?.dono === jogador))
      valor += forca(terreno.numero) * 0.3;
  }
  return valor;
}

function valorCavalaria(
  visao: Visao,
  terrenoId: number,
  jogador: number,
  configuracao: ConfiguracaoEstrategia,
): number {
  const terreno = visao.geografia.terrenos[terrenoId];
  if (!terreno || terreno.tipo === 'deserto') return -1;
  let valor = 0;
  for (const id of terreno.vertices) {
    const ocupante = construcao(visao, id);
    if (!ocupante) continue;
    const dono = jogadorPorId(visao, ocupante.dono);
    if (lista(dono?.tecnologias).includes('abrigos')) continue;
    const peso = Math.min(ocupante.nivel, 2) * forca(terreno.numero);
    valor +=
      ocupante.dono === jogador
        ? -configuracao.penalidadePropriaCavalaria * peso
        : peso * (1 + numero(dono?.pontos) * configuracao.pesoPontoRivalCavalaria);
  }
  return valor;
}

function valorSafra(
  visao: Visao,
  terrenoId: number,
  jogador: number,
  configuracao: ConfiguracaoEstrategia,
): number {
  const terreno = visao.geografia.terrenos[terrenoId];
  if (!terreno || terreno.tipo === 'deserto') return -99;
  let valor = 0;
  for (const id of terreno.vertices) {
    const ocupante = construcao(visao, id);
    if (!ocupante) continue;
    const rende = Math.min(ocupante.nivel, 2);
    valor += ocupante.dono === jogador ? rende : -configuracao.pesoRivalSafra * rende;
  }
  return valor;
}

function custosObjetivos(acoes: AcaoLegal[], configuracao: ConfiguracaoEstrategia): Recursos[] {
  const ordem = [
    'entregarContrato',
    'fortificar',
    'evoluir',
    'construirCasa',
    ...configuracao.ordemTecnologias.map((tecnologia) => `pesquisar:${tecnologia}`),
    'comprarCarta',
    'construirLigacao',
    'ativar',
    'promover',
    'recrutar',
  ];
  const comChave = acoes.flatMap((acao) => {
    if (!acao.custo) return [];
    const tecnologia = acao.tipo === 'pesquisar' ? texto(acao.alvos?.tecnologia?.[0]) : '';
    return [{ acao, chave: tecnologia ? `${acao.tipo}:${tecnologia}` : acao.tipo }];
  });
  return comChave
    .sort((a, b) => ordem.indexOf(a.chave) - ordem.indexOf(b.chave))
    .map(({ acao }) => acao.custo!);
}

export function falta(custo: Recursos, mao: Recursos): number {
  return RECURSOS_BASICOS.reduce(
    (soma, recurso) => soma + Math.max(0, quantidade(custo, recurso) - quantidade(mao, recurso)),
    0,
  );
}

function recursoMaisUtil(
  acoes: AcaoLegal[],
  mao: Recursos,
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): Recurso {
  let menor = Infinity;
  let escolhido: Recurso | null = null;
  for (const custo of custosObjetivos(acoes, configuracao)) {
    const total = falta(custo, mao);
    const faltantes = RECURSOS_BASICOS.filter(
      (recurso) => quantidade(mao, recurso) < quantidade(custo, recurso),
    );
    if (total > 0 && total < menor && faltantes[0]) {
      menor = total;
      escolhido = faltantes[0];
    }
  }
  return (
    escolhido ??
    melhor(RECURSOS_BASICOS, (recurso) => -quantidade(mao, recurso), sorteio, configuracao)!
  );
}

function descartar(
  jogador: number,
  acao: AcaoLegal,
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): Comando {
  const limites = objeto(acao.limites) ? acao.limites : {};
  const resto = recursosDe(limites.maximos);
  const recursos: Recursos = {};
  for (let i = 0; i < numero(limites.quantidade); i++) {
    const disponiveis = RECURSOS.filter((recurso) => quantidade(resto, recurso) > 0);
    const recurso = melhor(
      disponiveis,
      (item) => (item === 'ouro' ? -1 : quantidade(resto, item)),
      sorteio,
      configuracao,
    );
    if (!recurso) break;
    resto[recurso] = quantidade(resto, recurso) - 1;
    recursos[recurso] = quantidade(recursos, recurso) + 1;
  }
  return { jogador, tipo: 'descartar', recursos };
}

function proximidade(objetivos: Recursos[], mao: Recursos): number {
  return objetivos.reduce(
    (soma, custo) =>
      soma + 1 / (1 + Math.max(0, falta(custo, mao) - Math.floor(quantidade(mao, 'ouro') / 2))),
    0,
  );
}

function responderTroca(
  visao: Visao,
  jogador: number,
  acoes: AcaoLegal[],
  configuracao: ConfiguracaoEstrategia,
): Comando {
  const acao = acoes.find((item) => item.tipo === 'responderTroca')!;
  const permitidas = acao.alvos?.aceita ?? [];
  if (!permitidas.includes(true)) return { jogador, tipo: 'responderTroca', aceita: false };
  const proposta = modulo(visao, 'comercio').proposta;
  if (!objeto(proposta)) return { jogador, tipo: 'responderTroca', aceita: false };
  const autor = jogadorPorId(visao, numero(proposta.de));
  if (numero(autor?.pontos) >= configuracao.pontosVitoria - configuracao.margemLiderTroca)
    return { jogador, tipo: 'responderTroca', aceita: false };
  const proprio = jogadorPorId(visao, jogador)!;
  const antes = recursosDe(proprio.recursos);
  const oferta = recursosDe(proposta.oferta);
  const pedido = recursosDe(proposta.pedido);
  const depois = { ...antes };
  for (const recurso of RECURSOS)
    depois[recurso] =
      quantidade(antes, recurso) + quantidade(oferta, recurso) - quantidade(pedido, recurso);
  const objetivos = custosObjetivos(acoes, configuracao);
  const ganho = proximidade(objetivos, depois) - proximidade(objetivos, antes);
  const recebe = somaMao(oferta);
  const entrega = somaMao(pedido);
  const equilibrioAntes = RECURSOS_BASICOS.reduce(
    (soma, recurso) => soma - quantidade(antes, recurso) ** 2,
    0,
  );
  const equilibrioDepois = RECURSOS_BASICOS.reduce(
    (soma, recurso) => soma - quantidade(depois, recurso) ** 2,
    0,
  );
  return {
    jogador,
    tipo: 'responderTroca',
    aceita:
      ganho > 0.001 ||
      (Math.abs(ganho) <= 0.001 &&
        (recebe > entrega || (recebe === entrega && equilibrioDepois > equilibrioAntes))),
  };
}

function planejarProposta(
  jogador: number,
  acao: AcaoLegal,
  objetivos: Recursos[],
  mao: Recursos,
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): Comando | null {
  const limites = objeto(acao.limites) ? acao.limites : {};
  const permitidos = lista(limites.recursos).filter((r): r is Recurso =>
    RECURSOS.includes(r as Recurso),
  );
  for (const custo of objetivos) {
    if (falta(custo, mao) - Math.floor(quantidade(mao, 'ouro') / 2) !== 1) continue;
    const quero = permitidos.find(
      (recurso) => recurso !== 'ouro' && quantidade(mao, recurso) < quantidade(custo, recurso),
    );
    if (!quero) continue;
    const opcoes = permitidos.filter(
      (recurso) => recurso !== quero && quantidade(mao, recurso) - quantidade(custo, recurso) >= 1,
    );
    const dou = melhor(
      opcoes,
      (recurso) => quantidade(mao, recurso) - quantidade(custo, recurso),
      sorteio,
      configuracao,
    );
    if (dou) return { jogador, tipo: 'proporTroca', oferta: { [dou]: 1 }, pedido: { [quero]: 1 } };
  }
  return null;
}

function planejarBanco(
  jogador: number,
  acoes: AcaoLegal[],
  objetivos: Recursos[],
  mao: Recursos,
): Comando | null {
  for (const custo of objetivos) {
    if (falta(custo, mao) <= Math.floor(quantidade(mao, 'ouro') / 2)) continue;
    let receber: Recurso | null = null;
    let dar: Recurso | null = null;
    let melhorSobra = 0;
    for (const acao of acoes.filter(
      (item) => item.tipo === 'trocarBanco' && item.pagavel !== false && !item.motivo,
    )) {
      const recursoDar = acao.alvos?.dar?.[0];
      if (typeof recursoDar !== 'string' || !RECURSOS.includes(recursoDar as Recurso)) continue;
      const taxa = numero(acao.limites?.taxa, somaMao(acao.custo ?? {}));
      const sobra =
        (quantidade(mao, recursoDar as Recurso) - quantidade(custo, recursoDar as Recurso)) / taxa;
      if (sobra >= 1 && sobra > melhorSobra) {
        const alvo = (acao.alvos?.receber ?? []).find(
          (recurso) =>
            typeof recurso === 'string' &&
            RECURSOS.includes(recurso as Recurso) &&
            quantidade(mao, recurso as Recurso) < quantidade(custo, recurso as Recurso),
        );
        if (typeof alvo === 'string') {
          dar = recursoDar as Recurso;
          receber = alvo as Recurso;
          melhorSobra = sobra;
        }
      }
    }
    if (dar && receber) return { jogador, tipo: 'trocarBanco', dar, receber };
  }
  return null;
}

function escolherCarta(
  visao: Visao,
  jogador: number,
  opcoes: Candidato[],
  configuracao: ConfiguracaoEstrategia,
): Candidato | null {
  const cartas = lista(jogadorPorId(visao, jogador)?.cartas);
  for (const opcao of opcoes) {
    const indice = numero(opcao.comando.carta, -1);
    const carta = cartas[indice];
    const tipo = objeto(carta) ? texto(carta.tipo) : '';
    if (['pepita', 'pedagio', 'mutirao'].includes(tipo)) return opcao;
    if (
      tipo === 'safraExtra' &&
      visao.geografia.terrenos.some(
        (terreno) => valorSafra(visao, terreno.id, jogador, configuracao) > 0,
      )
    )
      return opcao;
    if (tipo === 'ventoForte') {
      const atual = numero(modulo(visao, 'cavalaria').terreno, -1);
      const meTrava =
        atual >= 0 &&
        visao.geografia.terrenos[atual]!.vertices.some(
          (id) => visao.construcoes[id]?.dono === jogador,
        );
      const alvo = Math.max(
        ...visao.geografia.terrenos.map((terreno) =>
          valorCavalaria(visao, terreno.id, jogador, configuracao),
        ),
      );
      if (meTrava || alvo >= configuracao.limiarVentoForte) return opcao;
    }
  }
  return null;
}

function decidirAcoes(
  visao: Visao,
  jogador: number,
  acoes: AcaoLegal[],
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): Comando | null {
  const disponiveis = acoesDisponiveis(acoes);
  const proprio = jogadorPorId(visao, jogador)!;
  const mao = recursosDe(proprio.recursos);
  const escolherCandidato = (tipo: string, valor: (c: Candidato) => number) =>
    melhor(candidatos(jogador, disponiveis, tipo), valor, sorteio, configuracao)?.comando ?? null;
  const ligacoesGratis = numero(modulo(visao, 'construcao').ligacoesGratis);
  const valorDeLigacao = (c: Candidato) =>
    valorLigacao(
      visao,
      texto(c.comando.aresta),
      texto(c.comando.peca),
      jogador,
      false,
      configuracao,
    );
  if (ligacoesGratis > 0) {
    const ligacao = escolherCandidato('construirLigacao', valorDeLigacao);
    if (ligacao) return ligacao;
  }
  const carta = escolherCarta(
    visao,
    jogador,
    candidatos(jogador, disponiveis, 'jogarCarta'),
    configuracao,
  );
  if (carta) return carta.comando;

  const contratos = objeto(modulo(visao, 'contratos')) ? modulo(visao, 'contratos') : {};
  const abertos = lista(contratos.abertos).filter(objeto);
  const entregar = escolherCandidato('entregarContrato', (c) => {
    const contrato = abertos.find((item) => item.id === c.comando.contrato);
    const premio = contrato && objeto(contrato.premio) ? contrato.premio : {};
    return numero(premio.pontos) * 10 + numero(premio.ouro);
  });
  if (entregar) return entregar;

  const bando = modulo(visao, 'bando');
  const passo = numero(bando.passo);
  const cabecoteExposto = Object.values(visao.construcoes).some(
    (c) => c.dono === jogador && c.nivel === 2,
  );
  const urgente = cabecoteExposto && configuracao.passosBando - passo <= 2;
  const fortificar = escolherCandidato('fortificar', (c) =>
    producaoVertice(visao, texto(c.comando.vertice)),
  );
  if (fortificar) return fortificar;
  const evoluir = escolherCandidato('evoluir', (c) =>
    producaoVertice(visao, texto(c.comando.vertice)),
  );
  if (evoluir) return evoluir;
  const construirCasa = escolherCandidato('construirCasa', (c) =>
    valorVertice(visao, texto(c.comando.vertice), jogador, false, configuracao),
  );
  if (construirCasa) return construirCasa;

  const ilhasAtuais = situacao(visao, jogador).ilhas;
  const casasEmIlhaNova = acoes
    .filter((acao) => acao.tipo === 'construirCasa')
    .flatMap((acao) => acao.alvos?.vertice ?? [])
    .some((id) => {
      if (typeof id !== 'string') return false;
      const terreno = visao.geografia.terrenos[visao.geografia.vertices[id]!.terrenos[0]!];
      return !!terreno && !ilhasAtuais.has(terreno.ilha);
    });
  const casasDisponiveis = Object.values(visao.construcoes).filter(
    (construcaoAtual) => construcaoAtual.dono === jogador && construcaoAtual.nivel === 1,
  ).length;
  if (!casasEmIlhaNova && casasDisponiveis < configuracao.maximoCasasEmJogo) {
    const expedicao = melhor(
      candidatos(jogador, disponiveis, 'construirLigacao'),
      (c) => {
        const distancia = distanciaPorLigacao(
          visao,
          texto(c.comando.aresta),
          texto(c.comando.peca),
          configuracao.alcanceExpedicao,
          (id) => {
            if (!verticeLivre(visao, id)) return false;
            const terreno = visao.geografia.terrenos[visao.geografia.vertices[id]!.terrenos[0]!];
            return !!terreno && !ilhasAtuais.has(terreno.ilha);
          },
        );
        return distancia === null ? -Infinity : configuracao.alcanceExpedicao - distancia;
      },
      sorteio,
      configuracao,
    );
    if (expedicao) {
      const distancia = distanciaPorLigacao(
        visao,
        texto(expedicao.comando.aresta),
        texto(expedicao.comando.peca),
        configuracao.alcanceExpedicao,
        (id) => {
          if (!verticeLivre(visao, id)) return false;
          const terreno = visao.geografia.terrenos[visao.geografia.vertices[id]!.terrenos[0]!];
          return !!terreno && !ilhasAtuais.has(terreno.ilha);
        },
      );
      if (distancia !== null) return expedicao.comando;
    }
  }

  const terrenoCavalaria = numero(modulo(visao, 'cavalaria').terreno, -1);
  const cavalariaMeTrava =
    terrenoCavalaria >= 0 &&
    visao.geografia.terrenos[terrenoCavalaria]!.vertices.some(
      (id) => visao.construcoes[id]?.dono === jogador,
    );
  if (cavalariaMeTrava && !urgente) {
    const expulsar = melhor(
      candidatos(jogador, disponiveis, 'expulsarCavalaria'),
      (c) => {
        const sentinela = sentinelas(visao)[texto(c.comando.vertice)];
        return objeto(sentinela) ? -numero(sentinela.nivel) : 0;
      },
      sorteio,
      configuracao,
    );
    if (expulsar) return expulsar.comando;
  }

  const sentinelasProprias = Object.values(sentinelas(visao)).filter(
    (valor) => objeto(valor) && valor.dono === jogador,
  );
  const forcaBando = Object.values(visao.construcoes).filter(
    (construcaoAtual) => construcaoAtual.nivel >= 2,
  ).length;
  const metaDefesa = forcaBando
    ? Math.max(1, cabecoteExposto ? Math.ceil(forcaBando / visao.jogadores.length) : 1) +
      (totalRecursos(mao) >= configuracao.recursosDefesaExtra ? 1 : 0)
    : 0;
  const potencialDefesa = sentinelasProprias.reduce<number>(
    (soma, valor) => soma + numero((valor as Registro).nivel),
    0,
  );
  const ativar = escolherCandidato('ativar', (c) => {
    const sentinela = sentinelas(visao)[texto(c.comando.vertice)];
    return objeto(sentinela) ? numero(sentinela.nivel) : 0;
  });
  if (urgente && metaDefesa && ativar) return ativar;
  const promover = escolherCandidato('promover', (c) => {
    const sentinela = sentinelas(visao)[texto(c.comando.vertice)];
    return objeto(sentinela) ? -numero(sentinela.nivel) : 0;
  });
  if (urgente && potencialDefesa < metaDefesa && promover) return promover;
  const recrutar = escolherCandidato(
    'recrutar',
    (c) => -valorVertice(visao, texto(c.comando.vertice), jogador, false, configuracao),
  );
  if (urgente && potencialDefesa < metaDefesa && recrutar) return recrutar;

  for (const tecnologia of configuracao.ordemTecnologias) {
    const pesquisa = candidatos(jogador, disponiveis, 'pesquisar').find(
      (c) => c.comando.tecnologia === tecnologia,
    );
    if (pesquisa) return pesquisa.comando;
  }

  const destinosComerciais = new Set<string>();
  for (const contrato of abertos) {
    const entrepostoId = numero(contrato.entreposto, -1);
    const entreposto = visao.geografia.entrepostos[entrepostoId];
    if (!entreposto) continue;
    const alcancado = entreposto.vertices.some(
      (id) => visao.construcoes[id]?.dono === jogador || temLigacao(visao, id, jogador),
    );
    if (!alcancado) for (const id of entreposto.vertices) destinosComerciais.add(id);
  }
  if (destinosComerciais.size) {
    const comercial = melhor(
      candidatos(jogador, disponiveis, 'construirLigacao'),
      (c) => {
        const distancia = distanciaPorLigacao(
          visao,
          texto(c.comando.aresta),
          texto(c.comando.peca),
          configuracao.alcanceComercial,
          (id) => destinosComerciais.has(id),
        );
        return distancia === null ? -Infinity : configuracao.alcanceComercial - distancia;
      },
      sorteio,
      configuracao,
    );
    if (comercial) return comercial.comando;
  }
  if (metaDefesa && ativar) return ativar;
  if (potencialDefesa < metaDefesa && promover) return promover;
  if (potencialDefesa < metaDefesa && recrutar) return recrutar;

  const moverSentinela = melhor(
    candidatos(jogador, disponiveis, 'moverSentinela'),
    (c) => {
      const destino = texto(c.comando.destino);
      const ocupante = sentinelas(visao)[destino];
      const bonusExpulsao =
        objeto(ocupante) && ocupante.dono !== jogador ? numero(ocupante.nivel) * 10 : 0;
      return bonusExpulsao + valorPontoSentinela(visao, destino, jogador, configuracao);
    },
    sorteio,
    configuracao,
  );
  if (moverSentinela) return moverSentinela.comando;

  const moverBarco = melhor(
    candidatos(jogador, disponiveis, 'moverBarco'),
    (c) => {
      const destino = valorLigacao(
        visao,
        texto(c.comando.destino),
        'barco',
        jogador,
        false,
        configuracao,
      );
      const origem = valorLigacao(
        visao,
        texto(c.comando.origem),
        'barco',
        jogador,
        false,
        configuracao,
      );
      return destino - origem;
    },
    sorteio,
    configuracao,
  );
  if (moverBarco) {
    const destino = valorLigacao(
      visao,
      texto(moverBarco.comando.destino),
      'barco',
      jogador,
      false,
      configuracao,
    );
    const origem = valorLigacao(
      visao,
      texto(moverBarco.comando.origem),
      'barco',
      jogador,
      false,
      configuracao,
    );
    if (destino > origem) return moverBarco.comando;
  }

  const ligacoes = candidatos(jogador, disponiveis, 'construirLigacao');
  const precisaExpandir = !acoes.some((acao) => acao.tipo === 'construirCasa');
  if (precisaExpandir || totalRecursos(mao) >= configuracao.recursosSobrando) {
    const ligacao = melhor(ligacoes, valorDeLigacao, sorteio, configuracao);
    if (
      ligacao &&
      (totalRecursos(mao) >= configuracao.recursosSobrando || valorDeLigacao(ligacao) > 0)
    )
      return ligacao.comando;
  }
  const comprar = candidatos(jogador, disponiveis, 'comprarCarta')[0];
  if (comprar) return comprar.comando;

  const objetivos = custosObjetivos(acoes, configuracao);
  const proposta = acoes.find((acao) => acao.tipo === 'proporTroca');
  if (proposta && numero(modulo(visao, 'comercio').propostasNoTurno) < 1) {
    const planejada = planejarProposta(jogador, proposta, objetivos, mao, sorteio, configuracao);
    if (planejada) return planejada;
  }
  const banco = planejarBanco(jogador, acoes, objetivos, mao);
  if (banco) return banco;
  return candidatos(jogador, disponiveis, 'encerrarTurno')[0]?.comando ?? null;
}

export function decidir(
  visao: Visao,
  acoes: AcaoLegal[],
  sorteio: () => number,
  configuracao: ConfiguracaoEstrategia,
): Comando {
  const jogador = idDoObservador(visao);
  const disponiveis = acoesDisponiveis(acoes);
  const proprio = jogadorPorId(visao, jogador)!;
  const mao = recursosDe(proprio.recursos);
  const porTipo = (tipo: string) => candidatos(jogador, disponiveis, tipo);
  let comando: Comando | null = null;
  if (visao.fase === 'preparacao') {
    const casas = porTipo('colocarCasaInicial');
    comando = casas.length
      ? melhor(
          casas,
          (c) => valorVertice(visao, texto(c.comando.vertice), jogador, true, configuracao),
          sorteio,
          configuracao,
        )!.comando
      : (melhor(
          porTipo('colocarLigacaoInicial'),
          (c) =>
            valorLigacao(
              visao,
              texto(c.comando.aresta),
              texto(c.comando.peca),
              jogador,
              true,
              configuracao,
            ) + (c.comando.peca === 'rota' ? 0.5 : 0),
          sorteio,
          configuracao,
        )?.comando ?? null);
  } else if (visao.fase === 'rolar') comando = porTipo('rolar')[0]?.comando ?? null;
  else if (visao.fase === 'descartar') {
    const acao = disponiveis.find((item) => item.tipo === 'descartar');
    comando = acao ? descartar(jogador, acao, sorteio, configuracao) : null;
  } else if (visao.fase === 'cavalaria') {
    comando =
      melhor(
        porTipo('moverCavalaria'),
        (c) => valorCavalaria(visao, numero(c.comando.terreno), jogador, configuracao),
        sorteio,
        configuracao,
      )?.comando ?? null;
  } else if (visao.fase === 'roubar') {
    comando =
      melhor(
        porTipo('roubar'),
        (c) => {
          const rival = jogadorPorId(visao, numero(c.comando.vitima));
          return numero(rival?.pontos) * 10 + numero(rival?.totalRecursos);
        },
        sorteio,
        configuracao,
      )?.comando ?? null;
  } else if (visao.fase === 'escolher') {
    const recurso = recursoMaisUtil(acoes, mao, sorteio, configuracao);
    comando =
      porTipo('escolherRecurso').find((c) => c.comando.recurso === recurso)?.comando ?? null;
  } else if (visao.fase === 'safra') {
    comando =
      melhor(
        porTipo('ativarTerreno'),
        (c) => valorSafra(visao, numero(c.comando.terreno), jogador, configuracao),
        sorteio,
        configuracao,
      )?.comando ?? null;
  } else if (visao.fase === 'troca') {
    if (disponiveis.some((acao) => acao.tipo === 'responderTroca'))
      comando = responderTroca(visao, jogador, acoes, configuracao);
    else {
      const fechar = melhor(
        porTipo('fecharTroca'),
        (c) => -numero(jogadorPorId(visao, numero(c.comando.parceiro))?.pontos),
        sorteio,
        configuracao,
      );
      comando = fechar?.comando ?? porTipo('cancelarTroca')[0]?.comando ?? null;
    }
  } else if (visao.fase === 'acoes')
    comando = decidirAcoes(visao, jogador, acoes, sorteio, configuracao);

  if (comando) return comando;
  const padrao = acoes.find((acao) => acao.tipo === 'padrao');
  if (padrao) return { jogador, tipo: 'padrao' };
  const primeira = disponiveis[0];
  if (primeira) return expandir(jogador, primeira)[0]!.comando;
  throw new Error('semAcaoLegal');
}
