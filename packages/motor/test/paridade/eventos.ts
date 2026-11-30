import type { Comando, Evento, Json } from '../../src/tipos.js';

/** D5: cada frase do oráculo exige seu fato tipado e os dados para reescrevê-la.
 * A checagem é por significado, não por contagem: um evento de produção nunca
 * pode satisfazer uma frase de roubo só porque os dois surgiram na mesma jogada.
 * Nomes no oráculo do arnês são os ids numéricos dos jogadores.
 */
type Exigencia = { tipo: string; campos: string[]; iguais?: Record<string, Json> };
type Correspondencia = { frase: RegExp; eventos: (capturas: RegExpMatchArray) => Exigencia[] };
const evento = (tipo: string, campos: string[], iguais?: Record<string, Json>): Exigencia =>
  iguais ? { tipo, campos, iguais } : { tipo, campos };
const jogador =
  (tipo: string, campos: string[] = []) =>
  (m: RegExpMatchArray): Exigencia[] => [
    evento(tipo, ['jogador', ...campos], { jogador: Number(m[1]) }),
  ];
const recurso: Record<string, string> = {
  Pedra: 'pedra',
  Barro: 'barro',
  Feno: 'feno',
  Madeira: 'madeira',
  Ovelha: 'ovelha',
  Ouro: 'ouro',
};
const carta: Record<string, string> = {
  'Safra Extra': 'safraExtra',
  'Vento Forte': 'ventoForte',
  Pedágio: 'pedagio',
  Pepita: 'pepita',
  Mutirão: 'mutirao',
  Relíquia: 'reliquia',
};
const tecnologia: Record<string, string> = {
  Engenharia: 'engenharia',
  Abrigos: 'abrigos',
  Mercado: 'mercado',
  Batedores: 'batedores',
};
const correspondencias: Correspondencia[] = [
  { frase: /^Preparação:/u, eventos: () => [evento('preparacaoIniciada', ['casas', 'ordem'])] },
  {
    frase: /^(\d+) agora tem a Maior Rede/u,
    eventos: jogador('tituloRedeAlterado', ['anterior', 'pontos']),
  },
  {
    frase: /^(\d+) venceu com (\d+) pontos!/u,
    eventos: (m) => [
      evento('partidaVencida', ['jogador', 'pontos'], {
        jogador: Number(m[1]),
        pontos: Number(m[2]),
      }),
    ],
  },
  { frase: /^(\d+) fundou uma Casa/u, eventos: jogador('casaFundada', ['vertice', 'preparacao']) },
  {
    frase: /^A disputa pelo arquipélago começou!/u,
    eventos: () => [evento('partidaIniciada', ['jogador'])],
  },
  {
    frase: /^O Bando chegou, não achou nenhum Cabeçote/u,
    eventos: () => [evento('bandoRecuou', ['resultado'])],
  },
  {
    frase: /^Ataque do Bando repelido/u,
    eventos: () => [evento('bandoAtacou', ['resultado', 'desativadas'])],
  },
  {
    frase: /^O Bando venceu/u,
    eventos: () => [evento('bandoAtacou', ['resultado', 'desativadas'])],
  },
  {
    frase: /^Sinal de (Comércio|Ciência|Defesa) \(dado vermelho (\d+)\)/u,
    eventos: (m) => [
      evento('sinalResolvido', ['face', 'vermelho', 'premiados', 'premio'], {
        face: (
          { Comércio: 'comercio', Ciência: 'ciencia', Defesa: 'defesa' } as Record<string, string>
        )[m[1]!]!,
        vermelho: Number(m[2]),
      }),
    ],
  },
  {
    frase: /^(\d+) recrutou uma Sentinela/u,
    eventos: jogador('sentinelaRecrutada', ['vertice', 'nivel', 'ouro']),
  },
  {
    frase: /^(\d+) ativou uma Sentinela/u,
    eventos: jogador('sentinelaAtivada', ['vertice', 'ouro']),
  },
  {
    frase: /^(\d+) promoveu uma Sentinela ao nível (\d+)/u,
    eventos: (m) => [
      evento('sentinelaPromovida', ['jogador', 'vertice', 'nivel', 'ouro'], {
        jogador: Number(m[1]),
        nivel: Number(m[2]),
      }),
    ],
  },
  {
    frase: /^(\d+) moveu uma Sentinela/u,
    eventos: jogador('sentinelaMovida', ['origem', 'destino', 'deslocada', 'refugio']),
  },
  {
    frase: /^Uma Sentinela de (\d+) expulsou a cavalaria real/u,
    eventos: jogador('cavalariaExpulsa', ['vertice']),
  },
  { frase: /^(\d+) ergueu um Bastião/u, eventos: jogador('bastiaoErguido', ['vertice', 'ouro']) },
  {
    frase: /^(\d+) tirou (\d+)\./u,
    eventos: (m) => {
      const soma = Number(m[2]);
      const exigencias = [
        evento('dadosRolados', ['jogador', 'dados', 'soma'], { jogador: Number(m[1]), soma }),
        soma === 7
          ? evento('descartesExigidos', ['descartes'])
          : evento('recursosProduzidos', ['terrenos', 'ganhos']),
      ];
      if (m.input?.includes('o Bando avançou'))
        exigencias.push(evento('bandoAvancou', ['passo', 'limite']));
      return exigencias;
    },
  },
  {
    frase: /^(\d+) descartou (\d+) recursos/u,
    eventos: (m) => [
      evento('recursosDescartados', ['jogador', 'recursos', 'quantidade'], {
        jogador: Number(m[1]),
        quantidade: Number(m[2]),
      }),
    ],
  },
  {
    frase: /^(\d+) enviou a cavalaria real para o setor/u,
    eventos: jogador('cavalariaMovida', ['terreno']),
  },
  {
    frase: /^(\d+) roubou 1 recurso de (\d+)\./u,
    eventos: (m) => [
      evento('recursoRoubado', ['de', 'para', 'recurso'], { para: Number(m[1]), de: Number(m[2]) }),
    ],
  },
  {
    frase: /^(\d+) pegou 1 (Pedra|Barro|Feno|Madeira|Ovelha)\./u,
    eventos: (m) => [
      evento('recursoEscolhido', ['jogador', 'recurso'], {
        jogador: Number(m[1]),
        recurso: recurso[m[2]!]!,
      }),
    ],
  },
  {
    frase: /^(\d+) (lançou um Barco|abriu uma Rota)/u,
    eventos: (m) => [
      evento('ligacaoConstruida', ['jogador', 'aresta', 'peca', 'gratis', 'ouro'], {
        jogador: Number(m[1]),
        peca: m[2] === 'lançou um Barco' ? 'barco' : 'rota',
      }),
    ],
  },
  { frase: /^(\d+) moveu um Barco/u, eventos: jogador('barcoMovido', ['origem', 'destino']) },
  { frase: /^(\d+) ergueu um Cabeçote/u, eventos: jogador('cabecoteErguido', ['vertice', 'ouro']) },
  {
    frase: /^(\d+) pesquisou (Engenharia|Abrigos|Mercado|Batedores)/u,
    eventos: (m) => [
      evento('tecnologiaPesquisada', ['jogador', 'tecnologia', 'ouro'], {
        jogador: Number(m[1]),
        tecnologia: tecnologia[m[2]!]!,
      }),
    ],
  },
  {
    frase:
      /^(\d+) trocou (\d+) (Pedra|Barro|Feno|Madeira|Ovelha) por 1 (Pedra|Barro|Feno|Madeira|Ovelha)/u,
    eventos: (m) => [
      evento('trocaBancoRealizada', ['jogador', 'dar', 'receber', 'taxa'], {
        jogador: Number(m[1]),
        taxa: Number(m[2]),
        dar: recurso[m[3]!]!,
        receber: recurso[m[4]!]!,
      }),
    ],
  },
  {
    frase: /^(\d+) entregou .* no Entreposto/u,
    eventos: jogador('contratoEntregue', ['contrato', 'ouro', 'substituto']),
  },
  {
    frase: /^\d+ contratos? vencer/u,
    eventos: () => [evento('contratosVencidos', ['vencidos', 'substitutos'])],
  },
  {
    frase: /^1 contrato venceu/u,
    eventos: () => [evento('contratosVencidos', ['vencidos', 'substitutos'])],
  },
  { frase: /^(\d+) propõe: dá/u, eventos: jogador('trocaProposta', ['oferta', 'pedido']) },
  {
    frase: /^(\d+) e (\d+) trocaram:/u,
    eventos: (m) => [
      evento('trocaConcluida', ['jogador', 'parceiro', 'oferta', 'pedido'], {
        jogador: Number(m[1]),
        parceiro: Number(m[2]),
      }),
    ],
  },
  {
    frase: /^A proposta de troca não foi fechada/u,
    eventos: () => [evento('trocaCancelada', ['jogador'])],
  },
  {
    frase: /^(\d+) comprou uma carta de ação/u,
    eventos: jogador('cartaComprada', ['carta', 'ouro']),
  },
  {
    frase: /^(\d+) jogou (Safra Extra|Vento Forte|Pedágio|Pepita|Mutirão|Relíquia)\./u,
    eventos: (m) => [
      evento('cartaJogada', ['jogador', 'carta'], { jogador: Number(m[1]), carta: carta[m[2]!]! }),
    ],
  },
  { frase: /^(\d+) pegou 1 recurso de/u, eventos: jogador('pedagioConcluido', ['alvos']) },
  {
    frase: /^Safra extra em/u,
    eventos: () => [evento('safraRealizada', ['jogador', 'terreno', 'ganhos'])],
  },
];

export function conferirFrases(
  frases: { texto: string }[],
  eventos: Evento[],
  comando: Comando,
): void {
  for (const { texto: frase } of frases) {
    const correspondencia = correspondencias.find((c) => c.frase.test(frase));
    if (!correspondencia)
      throw new Error(`D5 ${comando.tipo}: frase sem correspondência tipada: ${frase}`);
    const capturas = frase.match(correspondencia.frase)!;
    for (const requisito of correspondencia.eventos(capturas)) {
      const equivalente = eventos.find(
        (e) =>
          e.tipo === requisito.tipo &&
          requisito.campos.every((campo) => Object.hasOwn(e.dados, campo)) &&
          Object.entries(requisito.iguais ?? {}).every(
            ([campo, valor]) => (e.dados as Record<string, Json>)[campo] === valor,
          ),
      );
      if (!equivalente)
        throw new Error(
          `D5 ${comando.tipo}: frase sem evento ${requisito.tipo} com parâmetros ${JSON.stringify(requisito)}: ${frase}`,
        );
    }
  }
}
