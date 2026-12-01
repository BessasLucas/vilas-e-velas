/**
 * Valida integralmente o esquema persistido, suas peças e as fatias dos módulos.
 * Não migra nem corrige dados; qualquer incoerência encerra a leitura do estado.
 */
import { recursos, resolverRegras, estilosMapaV1 } from '@vivelas/conteudo';
import type { ConjuntoRegras, DefinicoesClassico } from '@vivelas/conteudo';
import type { Geografia } from './geografia.js';
import { validarGeografia } from './migracoes-geografia.js';
import {
  booleano,
  conhecido,
  exigir,
  inteiro,
  lista,
  mao,
  objeto,
  porJogador,
  positivo,
  registro,
  texto,
  uint32,
  unico,
} from './migracoes-validadores.js';
import type { Registro, Validador } from './migracoes-validadores.js';

interface ValidadoresFatias {
  jogador: (valor: unknown) => valor is number;
  jogadorOuNulo: Validador;
  vertice: (valor: unknown) => valor is string;
  terreno: Validador;
  carta: Validador;
}

function validarProducao(fatias: Registro, ids: Set<number>, definicoes: DefinicoesClassico): void {
  const producao = registro(fatias.producao);
  exigir(
    producao.dados === null ||
      (lista(producao.dados, (v) => positivo(v) && v <= definicoes.base.dados.faces) &&
        producao.dados.length === definicoes.base.dados.quantidade),
  );
  if (producao.ultimaProducao !== null) {
    const ultima = registro(producao.ultimaProducao);
    exigir(inteiro(ultima.turno) && lista(ultima.ganhos, mao) && ultima.ganhos.length === ids.size);
  }
}

function validarFatiasBase(
  fatias: Registro,
  ids: Set<number>,
  definicoes: DefinicoesClassico,
  validadores: ValidadoresFatias,
): { preparacao: Registro; cavalaria: Registro; comercio: Registro } {
  const { jogador, jogadorOuNulo, vertice, terreno, carta } = validadores;
  const preparacao = registro(fatias.preparacao);
  exigir(
    conhecido(preparacao.etapa, ['casa', 'ligacao']) &&
      inteiro(preparacao.indice) &&
      preparacao.indice <= ids.size * definicoes.base.preparacao.casas &&
      (preparacao.ultimaCasa === null || vertice(preparacao.ultimaCasa)),
  );
  validarProducao(fatias, ids, definicoes);
  const cavalaria = registro(fatias.cavalaria);
  exigir(
    terreno(cavalaria.terreno) &&
      porJogador(cavalaria.descartes, ids, positivo, false) &&
      lista(cavalaria.alvosRoubo, jogador) &&
      unico(cavalaria.alvosRoubo) &&
      booleano(cavalaria.semRoubo) &&
      inteiro(cavalaria.escolhasPendentes),
  );
  if (cavalaria.ultimoRoubo !== null) {
    const roubo = registro(cavalaria.ultimoRoubo);
    exigir(jogador(roubo.de) && jogador(roubo.para) && conhecido(roubo.recurso, recursos));
  }
  const construcao = registro(fatias.construcao);
  exigir(booleano(construcao.barcoMovido) && inteiro(construcao.ligacoesGratis));
  const comercio = registro(fatias.comercio);
  exigir(inteiro(comercio.propostasNoTurno));
  if (comercio.proposta !== null) {
    const proposta = registro(comercio.proposta);
    exigir(
      jogador(proposta.de) &&
        mao(proposta.oferta) &&
        mao(proposta.pedido) &&
        porJogador(proposta.respostas, ids, (v) => v === null || booleano(v)),
    );
  }
  const cartas = registro(fatias.cartas);
  exigir(lista(cartas.baralho, carta) && booleano(cartas.cartaJogada));
  exigir(jogadorOuNulo(registro(fatias.pontuacao).donoRede));
  exigir(
    porJogador(
      registro(fatias.estatisticas).jogadores,
      ids,
      (v) => objeto(v) && mao(v.produzido) && mao(v.gasto) && mao(v.despejado),
    ),
  );
  return { preparacao, cavalaria, comercio };
}

function validarFatiaBando(
  fatias: Registro,
  geo: Geografia,
  ids: Set<number>,
  definicoes: DefinicoesClassico,
  validadores: ValidadoresFatias,
): void {
  const { jogador, jogadorOuNulo, vertice } = validadores;
  const bando = registro(fatias.bando);
  exigir(
    inteiro(bando.passo) &&
      inteiro(bando.ataques) &&
      (bando.dado === null || conhecido(bando.dado, definicoes.bando.facesEvento)) &&
      porJogador(bando.defesas, ids, inteiro),
  );
  const sentinelas = registro(bando.sentinelas);
  exigir(
    Object.entries(sentinelas).every(
      ([id, v]) =>
        vertice(id) &&
        objeto(v) &&
        jogador(v.dono) &&
        positivo(v.nivel) &&
        v.nivel <= definicoes.bando.nivelMaximo &&
        booleano(v.ativa) &&
        inteiro(v.turno) &&
        inteiro(v.promovida),
    ),
  );
  if (bando.ultimo !== null) {
    const ataque = registro(bando.ultimo);
    exigir(
      inteiro(ataque.turno) &&
        inteiro(ataque.forca) &&
        inteiro(ataque.defesa) &&
        booleano(ataque.venceu) &&
        lista(ataque.partes, inteiro) &&
        ataque.partes.length === ids.size &&
        jogadorOuNulo(ataque.defensor) &&
        lista(ataque.premiados, jogador) &&
        unico(ataque.premiados) &&
        lista(ataque.perdas, (v) => objeto(v) && jogador(v.jogador) && vertice(v.vertice)),
    );
  }
}

function validarFatiaContratos(fatias: Registro, geo: Geografia, ids: Set<number>): void {
  const contratos = registro(fatias.contratos);
  const identificadores = new Set<number>();
  exigir(positivo(contratos.proximoId) && booleano(contratos.entregouNoTurno));
  exigir(
    lista(contratos.abertos, (v) => {
      if (
        !objeto(v) ||
        !positivo(v.id) ||
        identificadores.has(v.id) ||
        !inteiro(v.entreposto) ||
        v.entreposto >= geo.entrepostos.length ||
        !mao(v.pedido) ||
        !positivo(v.prazo) ||
        !objeto(v.premio) ||
        !inteiro(v.premio.pontos) ||
        !inteiro(v.premio.ouro)
      )
        return false;
      identificadores.add(v.id);
      return true;
    }),
  );
  exigir([...identificadores].every((id) => id < (contratos.proximoId as number)));
  exigir(
    porJogador(
      contratos.jogadores,
      ids,
      (v) => objeto(v) && inteiro(v.entregas) && inteiro(v.pontos),
    ),
  );
}

function validarPendencias(
  estado: Registro,
  preparacao: Registro,
  cavalaria: Registro,
  comercio: Registro,
  ids: Set<number>,
  definicoes: DefinicoesClassico,
): void {
  // Coerência estrutural das decisões pendentes, sem recalcular permissões de jogadas.
  if (estado.fase === 'preparacao')
    exigir(
      (preparacao.indice as number) < ids.size * definicoes.base.preparacao.casas &&
        (preparacao.etapa !== 'ligacao' || preparacao.ultimaCasa !== null),
    );
  if (estado.fase === 'descartar') exigir(Object.keys(cavalaria.descartes as Registro).length > 0);
  if (estado.fase === 'roubar') exigir((cavalaria.alvosRoubo as unknown[]).length > 0);
  if (estado.fase === 'escolher') exigir(positivo(cavalaria.escolhasPendentes));
  if (estado.fase === 'troca') exigir(comercio.proposta !== null);
}

function validarFatias(
  estado: Registro,
  geo: Geografia,
  ids: Set<number>,
  definicoes: DefinicoesClassico,
  ativos: string[],
): void {
  const fatias = registro(estado.modulos);
  exigir(
    Object.keys(fatias).length === ativos.length &&
      ativos.every((id) => Object.hasOwn(fatias, id) && objeto(fatias[id])),
  );
  const jogador = (v: unknown): v is number => inteiro(v) && ids.has(v);
  const jogadorOuNulo = (v: unknown): boolean => v === null || jogador(v);
  const vertice = (v: unknown): v is string => texto(v) && Object.hasOwn(geo.vertices, v);
  const terreno = (v: unknown): boolean => inteiro(v) && v < geo.terrenos.length;
  const carta = (v: unknown): boolean => conhecido(v, Object.keys(definicoes.base.cartas));
  const validadores = { jogador, jogadorOuNulo, vertice, terreno, carta };
  const fatiasBase = validarFatiasBase(fatias, ids, definicoes, validadores);
  if (ativos.includes('bando')) validarFatiaBando(fatias, geo, ids, definicoes, validadores);
  if (ativos.includes('contratos')) validarFatiaContratos(fatias, geo, ids);
  validarPendencias(
    estado,
    fatiasBase.preparacao,
    fatiasBase.cavalaria,
    fatiasBase.comercio,
    ids,
    definicoes,
  );
}
function validarJogadores(estado: Registro, geo: Geografia, conjunto: ConjuntoRegras): Set<number> {
  const ilhas = new Set(geo.terrenos.map((t) => t.ilha));
  exigir(
    Array.isArray(estado.jogadores) &&
      estado.jogadores.length >= conjunto.minJogadores &&
      estado.jogadores.length <= conjunto.maxJogadores,
  );
  const ids = new Set<number>();
  for (const valor of estado.jogadores) {
    const jogador = registro(valor);
    exigir(
      inteiro(jogador.id) &&
        !ids.has(jogador.id) &&
        booleano(jogador.bot) &&
        mao(jogador.recursos) &&
        lista(jogador.tecnologias, (v) =>
          conhecido(v, Object.keys(conjunto.definicoes.base.tecnologias)),
        ) &&
        unico(jogador.tecnologias) &&
        lista(
          jogador.cartas,
          (v) =>
            objeto(v) &&
            conhecido(v.tipo, Object.keys(conjunto.definicoes.base.cartas)) &&
            inteiro(v.turno),
        ) &&
        lista(jogador.ilhasNatais, (v) => inteiro(v) && ilhas.has(v)) &&
        unico(jogador.ilhasNatais),
    );
    ids.add(jogador.id);
  }
  return ids;
}

function validarConstrucoesLigacoes(estado: Registro, geo: Geografia, ids: Set<number>): void {
  const jogador = (v: unknown): boolean => inteiro(v) && ids.has(v);
  exigir(
    jogador(estado.atual) &&
      (estado.vencedor === null || jogador(estado.vencedor)) &&
      (estado.fase === 'fim' ? estado.vencedor !== null : estado.vencedor === null),
  );
  exigir(
    Object.entries(registro(estado.construcoes)).every(
      ([id, v]) =>
        Object.hasOwn(geo.vertices, id) &&
        geo.vertices[id]!.terrenos.length > 0 &&
        objeto(v) &&
        jogador(v.dono) &&
        inteiro(v.nivel) &&
        [1, 2, 3].includes(v.nivel),
    ),
  );
  exigir(
    Object.entries(registro(estado.ligacoes)).every(
      ([id, v]) =>
        Object.hasOwn(geo.arestas, id) &&
        objeto(v) &&
        (v.dono === null
          ? v.peca === null
          : jogador(v.dono) && conhecido(v.peca, ['rota', 'barco'])) &&
        (v.turno === undefined || inteiro(v.turno)),
    ),
  );
}

export function validarEsquema1(estado: Registro): void {
  validarEsquema(estado, 1);
}

export function validarEsquema2(estado: Registro): void {
  validarEsquema(estado, 2);
  validarCamposEsquema2(estado);
}

/**
 * Esquema 3: a fundação guarda o sorteio da ordem, ou null quando a edição não sorteia.
 * Edições com sorteio sempre têm um; as demais nunca.
 */
export function validarEsquema3(estado: Registro): void {
  validarEsquema(estado, 3);
  validarCamposEsquema2(estado);
  const regras = registro(estado.regras);
  const sorteia = !!resolverRegras({ id: regras.id as string, versao: regras.versao as number })
    .definicoes.base.preparacao.sorteioOrdem;
  const preparacao = registro(registro(estado.modulos).preparacao);
  exigir(Object.hasOwn(preparacao, 'sorteio'));
  if (preparacao.sorteio === null) {
    exigir(!sorteia);
    return;
  }
  exigir(sorteia);
  const ids = new Set((estado.jogadores as Registro[]).map((j) => j.id));
  const sorteio = registro(preparacao.sorteio);
  exigir(
    inteiro(sorteio.primeiro) &&
      ids.has(sorteio.primeiro) &&
      lista(
        sorteio.rodadas,
        (rodada) =>
          lista(
            rodada,
            (r) =>
              objeto(r) &&
              inteiro(r.jogador) &&
              ids.has(r.jogador) &&
              lista(r.dados, (d) => inteiro(d) && d >= 1),
          ) && rodada.length > 0,
      ),
  );
}

function validarCamposEsquema2(estado: Registro): void {
  const mapa = registro(estado.mapa);
  const opcoes = registro(mapa.opcoes);
  exigir(conhecido(opcoes.estilo, Object.keys(estilosMapaV1)));
  exigir(registro(estado.geografia).estilo === opcoes.estilo);
  const estatisticas = registro(registro(estado.modulos).estatisticas);
  const regras = registro(estado.regras);
  const dados = resolverRegras({ id: regras.id as string, versao: regras.versao as number })
    .definicoes.base.dados;
  exigir(
    lista(estatisticas.rolagens, inteiro) &&
      estatisticas.rolagens.length === dados.quantidade * (dados.faces - 1) + 1,
  );
  exigir(
    lista(
      estatisticas.historicoPontos,
      (v) => lista(v, inteiro) && v.length === (estado.jogadores as unknown[]).length,
    ),
  );
}

function validarEsquema(estado: Registro, versao: number): void {
  exigir(estado.versaoEsquema === versao);
  const regras = registro(estado.regras),
    mapa = registro(estado.mapa),
    rng = registro(estado.rng);
  exigir(
    texto(regras.id) &&
      positivo(regras.versao) &&
      lista(regras.modulos, texto) &&
      unico(regras.modulos) &&
      (regras.opcoes === undefined || objeto(regras.opcoes)) &&
      texto(mapa.id) &&
      (mapa.opcoes === undefined || objeto(mapa.opcoes)),
  );
  const conjunto = resolverRegras({ id: regras.id, versao: regras.versao });
  const ativos = regras.modulos as string[];
  exigir(
    conjunto.modulos.every((id) => ativos.includes(id)) &&
      ativos.every((id) => [...conjunto.modulos, ...conjunto.expansoes].includes(id)),
  );
  exigir(
    uint32(estado.sementeMapa) &&
      uint32(rng.estado) &&
      inteiro(estado.turno) &&
      inteiro(estado.proximoEvento) &&
      conhecido(estado.fase, [
        'preparacao',
        'rolar',
        'descartar',
        'cavalaria',
        'roubar',
        'escolher',
        'acoes',
        'safra',
        'troca',
        'fim',
      ]),
  );
  const geo = validarGeografia(estado.geografia, mapa, versao);
  const ids = validarJogadores(estado, geo, conjunto);
  validarConstrucoesLigacoes(estado, geo, ids);
  validarFatias(estado, geo, ids, conjunto.definicoes, ativos);
}
