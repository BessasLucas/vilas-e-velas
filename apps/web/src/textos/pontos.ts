import type { ChaveParcela } from '../mesa/pontos';

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export const pontosTextos = {
  meta: (n: number) => `Partida de ${n} pontos`,
  metaRegra: (n: number) => `Vence quem chegar a ${n} pontos na própria vez.`,
  deMeta: (pontos: number, meta: number) => `${pontos} de ${meta} pontos`,
  semPontos: 'Ainda sem pontos.',
  ocultas: (cartas: number) =>
    cartas ? `+ Relíquias que possa ter entre ${plural(cartas, 'carta', 'cartas')}` : '',
  emDisputa: 'Pontos em disputa',
  podeSerTomado: 'Pode ser tomado por quem fizer uma rede maior',
  emRisco: 'Em risco: o Bando derruba um Cabeçote de quem menos defender',
  origem: 'De onde vêm os pontos',
};

export const parcelasTextos: Record<ChaveParcela, { simbolo: string; nome: string }> = {
  casas: { simbolo: '🏠', nome: 'Casas' },
  cabecotes: { simbolo: '🏛️', nome: 'Cabeçotes' },
  bastioes: { simbolo: '🏰', nome: 'Bastiões' },
  pesquisas: { simbolo: '📜', nome: 'Pesquisas' },
  pioneiro: { simbolo: '🧭', nome: 'Ilhas novas' },
  maiorRede: { simbolo: '🛤️', nome: 'Maior Rede' },
  defensor: { simbolo: '🛡️', nome: 'Defensor' },
  contratos: { simbolo: '📦', nome: 'Contratos' },
  reliquias: { simbolo: '🏺', nome: 'Relíquias' },
};

export const parcelaLeitura = (
  nome: string,
  quantidade: number,
  porUnidade: number,
  total: number,
): string =>
  porUnidade === 1 || quantidade === 1
    ? `${nome}: ${plural(total, 'ponto', 'pontos')}`
    : `${nome}: ${quantidade} × ${porUnidade} = ${total} pontos`;

export const disputaTextos = {
  maiorRede: (pontos: number, dono: string | null, d: Record<string, number>): string =>
    dono
      ? `Maior Rede (+${pontos}): ${dono}, com ${plural(d.tamanhoDono ?? 0, 'ligação', 'ligações')}. Quem fizer uma rede contínua maior toma o título.`
      : `Maior Rede (+${pontos}): sem dono. Fica com quem tiver uma rede contínua de ${d.minimo} ligações ou mais; hoje a maior tem ${d.maior}.`,
  defensor: (pontos: number, d: Record<string, number>): string =>
    `Defensor do Bando (+${pontos}): no próximo ataque (trilha em ${d.passo} de ${d.passos}), quem mais defender com Sentinelas ativas ganha o ponto. Se o Bando vencer, quem menos defendeu perde um Cabeçote.`,
  contratos: (pontos: number, d: Record<string, number>): string =>
    `Contratos (até +${pontos}): ${plural(d.quantidade ?? 0, 'encomenda aberta vale', 'encomendas abertas valem')} pontos para quem entregar primeiro no porto.`,
};
