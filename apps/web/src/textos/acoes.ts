import type { AcaoLegal, Json } from '@vivelas/motor';
import { nomeRecurso } from './index';

export const acoesTextos = {
  construir: 'Construir',
  defesa: 'Defesa',
  comercio: 'Comércio',
  cartas: 'Cartas',
  pesquisa: 'Pesquisa',
  decisao: 'Decisão em andamento',
  banco: 'Banco e entrepostos',
  contratos: 'Contratos',
  voltar: 'Voltar às ações',
  entrego: 'Entrego',
  recebo: 'Recebo',
  escolherEntrega: 'Escolha o recurso que entrega',
  escolherRecebimento: 'Escolha o recurso que recebe',
  semOpcao: 'Sem opção disponível agora',
  semCarta: 'Nenhuma carta disponível para jogar',
  semContrato: 'Nenhuma entrega disponível agora',
  semPesquisa: 'Nenhuma pesquisa disponível agora',
  aguardandoDado: 'Aguardando o próximo lançamento.',
  aceitar: 'Aceitar',
  recusar: 'Recusar',
  semRecursos: 'Recursos insuficientes',
  semRecursosTroca: 'Sua mão não cobre os recursos pedidos.',
  semLugar: 'Sem lugar livre',
  limitePecas: 'Limite de peças',
  taxa: (n: number, recebidos: number | null) =>
    recebidos === null ? `Entrega ${n}` : `${n} por ${recebidos}`,
  propostaDe: (nome: string) => `Proposta de ${nome}`,
  contrato: (id: Json) => `Contrato ${String(id)}`,
};

const parametros: Record<string, string> = {
  vertice: 'Onde construir',
  aresta: 'Onde abrir a ligação',
  terreno: 'Escolha o terreno',
  origem: 'De onde mover',
  destino: 'Para onde mover',
  peca: 'Rota ou Barco',
  recurso: 'Qual recurso receber',
  dar: acoesTextos.entrego,
  receber: acoesTextos.recebo,
  vitima: 'De quem pegar um recurso',
  parceiro: 'Com quem concluir a troca',
  carta: 'Qual carta jogar',
  tecnologia: 'Qual tecnologia pesquisar',
  contrato: 'Qual contrato entregar',
};
const escolhasDeConstrucao: Record<string, string> = {
  colocarCasaInicial: 'Onde fundar a Casa',
  construirCasa: 'Onde construir a Casa',
  evoluir: 'Qual Casa evoluir',
  fortificar: 'Qual Cabeçote fortificar',
  recrutar: 'Onde recrutar a Sentinela',
  ativar: 'Qual Sentinela ativar',
  promover: 'Qual Sentinela promover',
  expulsarCavalaria: 'Qual Sentinela usar',
};
export const rotuloEscolha = (parametro: string, tipo?: string): string =>
  (parametro === 'vertice' && tipo ? escolhasDeConstrucao[tipo] : undefined) ??
  parametros[parametro] ??
  'Escolha uma opção';
export const conviteEscolha = (parametro: string, tipo?: string): string =>
  `${rotuloEscolha(parametro, tipo)}…`;

/** Explica os custos recebidos; a decisão de disponibilidade continua sendo do motor. */
export function motivoIndisponivel(acao: AcaoLegal, mao: Record<string, Json>): string | null {
  if (acao.motivo) {
    if (['semLugarLivre', 'semAlvos', 'lugarIndisponivel'].includes(acao.motivo))
      return acoesTextos.semLugar;
    if (['limitePecas', 'limiteDePecas'].includes(acao.motivo)) return acoesTextos.limitePecas;
    if (acao.motivo !== 'recursosInsuficientes') return acoesTextos.semOpcao;
  } else if (acao.pagavel !== false) return null;
  // Ouro pode substituir custos de construção: não reproduzimos essa regra para atribuir a falta.
  if (acao.tipo !== 'trocarBanco' && typeof mao.ouro === 'number' && mao.ouro > 0)
    return acoesTextos.semRecursos;
  const faltam = Object.entries(acao.custo ?? {}).flatMap(([recurso, custo]) => {
    const tenho = typeof mao[recurso] === 'number' ? mao[recurso] : 0;
    return custo > tenho ? [`${custo - tenho} ${nomeRecurso(recurso)}`] : [];
  });
  return faltam.length ? `Falta ${faltam.join(', ')}` : acoesTextos.semRecursos;
}
