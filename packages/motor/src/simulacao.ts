/** Determinização de uma visão: nenhum estado real nem segredo entra nesta fronteira. */
import { recursos, resolverRegras } from '@vivelas/conteudo';
import type { Recursos, Tecnologia, TipoCarta } from '@vivelas/conteudo';
import { criarRng, embaralhar, sortear } from './aleatorio.js';
import { podeSerRoubado } from './modulos/base-consultas.js';
import { compactarGeografia } from './geografia.js';
import { acoesLegais, aplicar, copiar, pendencias, visao } from './nucleo.js';
import type { AcaoLegal, Comando, Estado, Json, Visao } from './tipos.js';

export interface OpcoesSimulacao {
  semente: number;
  rodadas: number;
  maximoPassos: number;
}
export interface ResultadoSimulacao {
  visao: Visao;
  acoes: AcaoLegal[];
  passos: number;
  comandoAceito: boolean;
}
export type DecisorSimulacao = (vista: Visao, acoes: AcaoLegal[], sorteio: () => number) => Comando;

const registro = (valor: Json | undefined): Record<string, Json> =>
  valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {};

function reconstruir(vista: Visao, semente: number): Estado {
  const estado: Estado = {
    versaoEsquema: vista.versaoEsquema,
    regras: copiar(vista.regras),
    mapa: copiar(vista.mapa),
    sementeMapa: vista.sementeMapa,
    geografia: compactarGeografia(vista.geografia),
    rng: criarRng(semente),
    jogadores: vista.jogadores.map((j) => ({
      id: Number(j.id),
      bot: Boolean(j.bot),
      recursos: {},
      tecnologias: [],
      cartas: [],
      ilhasNatais: [],
    })),
    construcoes: copiar(vista.construcoes),
    ligacoes: copiar(vista.ligacoes),
    fase: vista.fase,
    atual: vista.atual,
    turno: vista.turno,
    vencedor: vista.vencedor,
    // O histórico de eventos não influi nas regras; evita repetir preparaçãoIniciada.
    proximoEvento: 1,
    modulos: copiar(vista.modulos) as unknown as Estado['modulos'],
  };
  const estatisticas = registro(estado.modulos.estatisticas);
  estado.modulos.estatisticas = {
    ...estatisticas,
    jogadores: {
      ...Object.fromEntries(
        vista.jogadores.map((j) => [Number(j.id), { produzido: {}, gasto: {}, despejado: {} }]),
      ),
      ...registro(estatisticas.jogadores),
    },
  } as Estado['modulos']['estatisticas'];

  const definicoes = resolverRegras(vista.regras).definicoes;
  const baralho: TipoCarta[] = Object.entries(definicoes.base.cartas).flatMap(([tipo, dados]) =>
    Array.from({ length: dados.quantidade }, () => tipo as TipoCarta),
  );
  for (const j of vista.jogadores) {
    if (!Array.isArray(j.cartas)) continue;
    for (const carta of j.cartas) {
      const indice = baralho.indexOf(registro(carta).tipo as TipoCarta);
      if (indice >= 0) baralho.splice(indice, 1);
    }
  }
  const cartas = registro(vista.modulos.cartas);
  const slotsOcultos =
    Number(cartas.baralhoRestante) +
    vista.jogadores
      .filter((j) => !Array.isArray(j.cartas))
      .reduce((soma, j) => soma + Number(j.totalCartas), 0);
  embaralhar(baralho, estado.rng);
  // Cartas passivas nunca são jogadas: todo exemplar desconhecido continua numa
  // mão ou no baralho. Só cartas consumíveis podem compor o descarte implícito.
  while (baralho.length > slotsOcultos) {
    const indice = baralho.findIndex((tipo) => !definicoes.base.cartas[tipo].passiva);
    if (indice < 0) throw new Error('contagensDeCartasIncompativeis');
    baralho.splice(indice, 1);
  }
  embaralhar(baralho, estado.rng);
  for (const jogador of estado.jogadores) {
    const publico = vista.jogadores.find((j) => j.id === jogador.id)!;
    jogador.tecnologias = copiar(publico.tecnologias ?? []) as Tecnologia[];
    jogador.ilhasNatais = copiar(publico.ilhasNatais ?? []) as number[];
    if (publico.recursos) jogador.recursos = copiar(publico.recursos) as Recursos;
    else {
      const proposta = estado.modulos.comercio.proposta;
      const minimo =
        proposta?.de === jogador.id
          ? proposta.oferta
          : proposta?.respostas[jogador.id] === true
            ? proposta.pedido
            : {};
      jogador.recursos = copiar(minimo);
      const reservados = Object.values(minimo).reduce((soma, quantidade) => soma + quantidade, 0);
      // Prior uniforme condicionado às ofertas e aceitações que já são públicas.
      for (let i = reservados; i < Number(publico.totalRecursos); i++) {
        const recurso = recursos[Math.floor(sortear(estado.rng) * recursos.length)]!;
        jogador.recursos[recurso] = (jogador.recursos[recurso] ?? 0) + 1;
      }
    }
    if (Array.isArray(publico.cartas))
      jogador.cartas = copiar(publico.cartas) as Estado['jogadores'][number]['cartas'];
    else {
      const passivasReveladas =
        typeof publico.pontosFinais === 'number'
          ? (publico.pontosFinais - Number(publico.pontos)) / definicoes.base.pontos.reliquia
          : null;
      jogador.cartas = Array.from({ length: Number(publico.totalCartas) }, (_, indice) => {
        const posicao =
          passivasReveladas === null
            ? baralho.length - 1
            : baralho.findIndex(
                (tipo) => definicoes.base.cartas[tipo].passiva === indice < passivasReveladas,
              );
        if (posicao < 0) throw new Error('contagensDeCartasIncompativeis');
        return { tipo: baralho.splice(posicao, 1)[0]!, turno: Math.max(-1, vista.turno - 1) };
      });
    }
  }
  estado.modulos.cartas = {
    cartaJogada: Boolean(cartas.cartaJogada),
    baralho,
  };
  if (estado.fase === 'roubar') {
    const terreno = vista.geografia.terrenos[estado.modulos.cavalaria.terreno]!;
    estado.modulos.cavalaria.alvosRoubo = [
      ...new Set(
        terreno.vertices.flatMap((vertice) => {
          const dono = estado.construcoes[vertice]?.dono;
          const jogador = estado.jogadores.find((j) => j.id === dono);
          return jogador && dono !== estado.atual && podeSerRoubado(jogador) ? [jogador.id] : [];
        }),
      ),
    ];
  }
  return estado;
}

/**
 * Amostra mãos/baralho compatíveis com as contagens públicas, aplica a alternativa e
 * desenrola o horizonte. Só devolve visão/ações do observador original; cada decisor
 * recebe a visão do jogador simulado da vez. O estado reconstruído nunca é exposto.
 */
export function simularVisao(
  vista: Visao,
  comando: Comando | null,
  opcoes: OpcoesSimulacao,
  decidir: DecisorSimulacao,
): ResultadoSimulacao {
  if (
    ![opcoes.semente, opcoes.rodadas, opcoes.maximoPassos].every(Number.isSafeInteger) ||
    opcoes.semente < 0 ||
    opcoes.semente > 0xffffffff ||
    opcoes.rodadas < 0 ||
    opcoes.maximoPassos < 0
  )
    throw new Error('opcoesSimulacaoInvalidas');
  const observador = vista.jogadores.find((j) => Object.hasOwn(j, 'recursos'))?.id;
  if (typeof observador !== 'number') throw new Error('visaoSemObservador');
  let estado = reconstruir(vista, opcoes.semente);
  let comandoAceito = true;
  if (comando) {
    const resultado = aplicar(estado, comando);
    comandoAceito = resultado.ok;
    if (resultado.ok) estado = resultado.estado;
  }
  const rngDecisoes = criarRng(opcoes.semente ^ 0x9e3779b9);
  const limite = vista.turno + opcoes.rodadas * vista.jogadores.length;
  let passos = 0;
  while (
    comandoAceito &&
    estado.fase !== 'fim' &&
    estado.turno < limite &&
    passos < opcoes.maximoPassos
  ) {
    const lista = pendencias(estado);
    // Respostas vêm antes do autor, para não cancelar a proposta antes de ouvi-las.
    const proposta = estado.modulos.comercio.proposta;
    const pendente = lista.find((p) => proposta && p.jogador !== proposta.de) ?? lista[0];
    if (!pendente) break;
    const acoes = acoesLegais(estado, pendente.jogador);
    const proximo = decidir(visao(estado, pendente.jogador), acoes, () => sortear(rngDecisoes));
    const resultado = aplicar(estado, proximo);
    if (!resultado.ok) break;
    estado = resultado.estado;
    passos++;
  }
  return {
    visao: visao(estado, observador),
    acoes: acoesLegais(estado, observador),
    passos,
    comandoAceito,
  };
}
