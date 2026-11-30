import type { AcaoLegal, Comando, Json } from '@vivelas/motor';
import type { Escolha } from '../armazem';
import type { Geografia } from './dados';
import {
  numero,
  objeto,
  parametroMapa,
  parametrosCompletos,
  parametrosIniciais,
  pontoAlvo,
} from './dados';

export interface LugarEscolhido {
  parametro: string;
  valor: Json;
  acao?: AcaoLegal;
}

export interface LugarDisponivel extends LugarEscolhido {
  id: string;
  x: number;
  y: number;
  opcoes: AcaoLegal[];
}

export function lugaresDisponiveis(
  geografia: Geografia,
  acoes: AcaoLegal[],
  acao: AcaoLegal | null = null,
): LugarDisponivel[] {
  const candidatas = acao ? [acao] : acoesDisponiveis(acoes);
  const lugares = new Map<string, LugarDisponivel>();
  for (const candidata of candidatas) {
    const parametro = parametroMapa(candidata);
    if (!parametro) continue;
    for (const valor of candidata.alvos?.[parametro] ?? []) {
      const ponto = pontoAlvo(geografia, parametro, valor);
      if (!ponto) continue;
      const id = `${parametro}:${String(valor)}`;
      lugares.set(id, {
        ...ponto,
        id,
        parametro,
        valor,
        acao: candidata,
        opcoes: [...(lugares.get(id)?.opcoes ?? []), candidata],
      });
    }
  }
  return [...lugares.values()];
}

/** A tela só transforma as alternativas recebidas; não calcula permissões. */
export function acoesDisponiveis(acoes: AcaoLegal[]): AcaoLegal[] {
  return acoes.filter((acao) => acao.pagavel !== false && !acao.motivo);
}

export function iniciarEscolha(acao: AcaoLegal, opcoes: { aguardarLugar?: boolean } = {}): Escolha {
  const parametros = parametrosIniciais(acao);
  const mapa = parametroMapa(acao);
  if (opcoes.aguardarLugar && mapa) delete parametros[mapa];
  return {
    tipo: acao.tipo,
    acao,
    ...(Object.keys(parametros).length ? { parametros } : {}),
  };
}

export function selecionarLugar(escolha: Escolha | null, lugar: LugarEscolhido): Escolha | null {
  const acao = escolha?.acao ?? lugar.acao;
  if (
    !acao ||
    !acao.alvos?.[lugar.parametro]?.some(
      (valor) => JSON.stringify(valor) === JSON.stringify(lugar.valor),
    )
  )
    return null;
  return {
    tipo: acao.tipo,
    acao,
    parametros: {
      ...parametrosIniciais(acao),
      ...(escolha?.parametros ?? {}),
      [lugar.parametro]: lugar.valor,
    },
  };
}

export function comandoDaEscolha(escolha: Escolha | null, assento: number | null): Comando | null {
  if (
    assento === null ||
    !escolha?.acao ||
    !formularioValido(escolha.acao, escolha.parametros ?? {})
  )
    return null;
  return { ...escolha.parametros, tipo: escolha.acao.tipo, jogador: assento };
}

export function formularioValido(acao: AcaoLegal, params: Record<string, Json>): boolean {
  if (!parametrosCompletos(acao, params)) return false;
  if (acao.tipo === 'descartar') {
    const valores = objeto(params.recursos),
      maximos = objeto(acao.limites?.maximos);
    return (
      Object.values(valores).reduce<number>((s, n) => s + numero(n), 0) ===
        acao.limites?.quantidade &&
      Object.entries(valores).every(
        ([r, n]) => Number.isInteger(n) && numero(n) >= 0 && numero(n) <= numero(maximos[r]),
      )
    );
  }
  if (acao.tipo === 'proporTroca') {
    const oferta = objeto(params.oferta),
      pedido = objeto(params.pedido),
      lim = acao.limites ?? {};
    const total = (mao: Record<string, Json>) =>
      Object.values(mao).reduce<number>((s, n) => s + numero(n), 0);
    return (
      total(oferta) >= numero(lim.minimoPorMao) &&
      total(pedido) >= numero(lim.minimoPorMao) &&
      Object.entries(oferta).every(
        ([r, n]) => numero(n) >= 0 && numero(n) <= numero(objeto(lim.ofertaMaxima)[r]),
      ) &&
      Object.entries(pedido).every(
        ([r, n]) =>
          numero(n) >= 0 &&
          numero(n) <= numero(lim.pedidoMaximo) &&
          (!lim.semSobreposicao || !numero(n) || !numero(oferta[r])),
      )
    );
  }
  return true;
}
