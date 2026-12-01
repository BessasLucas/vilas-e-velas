import type { AcaoLegal, Json } from '@vivelas/motor';
import { nomeAcao, nomeRecurso } from './index';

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
  semOpcao: 'Nenhuma ação deste grupo nesta decisão',
  antesDosDados: 'Só depois de rolar os dados',
  antesDaVez: 'Aguarde a sua vez',
  escolhaPendente: 'Conclua a escolha em andamento',
  indisponivel: (nome: string) => `${nome} não está disponível nesta decisão`,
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
  negociacao: 'Sua negociação',
  retomarNegociacao: 'Retomar negociação',
  encerrarNegociacao: 'Encerrar negociação',
  escolherParceiro: 'Escolher com quem fechar',
  fecharCom: (nome: string) => `Fechar troca com ${nome}`,
  aguardandoProponente: (nome: string) => `Aguardando ${nome} decidir`,
  aguardandoResposta: 'Aguardando resposta',
  aceitou: 'Aceitou',
  recusou: 'Recusou',
  todosRecusaram: 'Todos recusaram. Encerre a negociação para continuar.',
  recusasNaBarra: 'Todos recusaram · encerre a negociação',
  semAceite: 'Ninguém aceitou ainda. Você pode aguardar ou encerrar a negociação.',
  comAceite: 'Escolha com quem fechar a troca ou encerre a negociação.',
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
      return `Sem lugar livre para ${nomeConstrucao(acao)}`;
    if (['limitePecas', 'limiteDePecas'].includes(acao.motivo)) return acoesTextos.limitePecas;
    if (['dadosNaoRolados', 'precisaRolar', 'antesDeRolar'].includes(acao.motivo))
      return acoesTextos.antesDosDados;
    if (['naoSuaVez', 'foraDaVez'].includes(acao.motivo)) return acoesTextos.antesDaVez;
    if (['escolhaPendente', 'decisaoPendente'].includes(acao.motivo))
      return acoesTextos.escolhaPendente;
    if (acao.motivo !== 'recursosInsuficientes')
      return acoesTextos.indisponivel(nomeConstrucao(acao));
  } else if (acao.pagavel !== false) return null;
  // Ouro pode substituir custos de construção: não reproduzimos essa regra para atribuir a falta.
  if (acao.tipo !== 'trocarBanco' && typeof mao.ouro === 'number' && mao.ouro > 0)
    return acoesTextos.semRecursos;
  const faltam = Object.entries(acao.custo ?? {}).flatMap(([recurso, custo]) => {
    const tenho = typeof mao[recurso] === 'number' ? mao[recurso] : 0;
    return custo > tenho ? [`${custo - tenho} ${nomeRecurso(recurso)}`] : [];
  });
  const totalFaltante = Object.entries(acao.custo ?? {}).reduce(
    (soma, [recurso, custo]) =>
      soma + Math.max(0, custo - (typeof mao[recurso] === 'number' ? mao[recurso] : 0)),
    0,
  );
  return faltam.length
    ? `${totalFaltante === 1 ? 'Falta' : 'Faltam'} ${new Intl.ListFormat('pt-BR').format(faltam)}`
    : acoesTextos.semRecursos;
}

function nomeConstrucao(acao: AcaoLegal): string {
  if (acao.tipo === 'construirLigacao') return acao.alvos?.peca?.[0] === 'barco' ? 'Barco' : 'Rota';
  return (
    (
      {
        construirCasa: 'Casa',
        evoluir: 'Cabeçote',
        fortificar: 'Bastião',
        recrutar: 'Sentinela',
      } as Record<string, string>
    )[acao.tipo] ?? nomeAcao(acao.tipo)
  );
}
