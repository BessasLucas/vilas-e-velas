import { congelar } from '../imutavel.js';
import type { ConjuntoRegras } from '../tipos.js';

/** Primeira edição: números publicados pelo jogo original, sem apresentação. */
export const classicoV1: ConjuntoRegras = congelar({
  id: 'classico', versao: 1, minJogadores: 2, maxJogadores: 4,
  modulos: ['preparacao', 'producao', 'cavalaria', 'construcao', 'comercio', 'trocas', 'cartas', 'tecnologias', 'pontuacao', 'estatisticas'],
  expansoes: ['bando', 'contratos'],
  definicoes: {
    base: {
      custos: {
        rota: { madeira: 1, barro: 1 }, barco: { madeira: 1, ovelha: 1 },
        casa: { madeira: 1, barro: 1, ovelha: 1, feno: 1 }, cabecote: { pedra: 3, feno: 2 },
        carta: { pedra: 1, ovelha: 1, feno: 1 },
      },
      custosEngenharia: { rota: { barro: 1 }, barco: { madeira: 1 } },
      tecnologias: {
        engenharia: { custo: { pedra: 2, barro: 2 } }, abrigos: { custo: { barro: 2, feno: 1, ovelha: 1 } },
        mercado: { custo: { pedra: 2, madeira: 2 } }, batedores: { custo: { feno: 2, pedra: 2 } },
      },
      cartas: {
        safraExtra: { quantidade: 5, passiva: false }, ventoForte: { quantidade: 4, passiva: false },
        pedagio: { quantidade: 3, passiva: false }, pepita: { quantidade: 4, passiva: false },
        mutirao: { quantidade: 4, passiva: false }, reliquia: { quantidade: 4, passiva: true },
      },
      limites: { rotas: 15, barcos: 10, casas: 5, cabecotes: 4 },
      pontos: { vitoria: 12, rede: 2, pioneiro: 1, casa: 1, cabecote: 2, tecnologia: 1, reliquia: 1 },
      redeMinima: 5, taxas: { ouro: 2, banco: 4, mercado: 3, entreposto: 2 }, limiteMao: 7,
      divisorDescarte: 2, dados: { quantidade: 2, faces: 6, cavalaria: 7 },
      preparacao: { casas: 2, recursosPorTerreno: 1 }, producao: { casa: 1, cabecote: 2, bastiao: 2 },
      pepita: 4, mutirao: 1, pedagioPorRival: 1, escolhasBatedores: 1, limitePedidoTroca: 5,
      recursosPorRoubo: 1, recursosPorEscolha: 1, recebidosBanco: 1, minimoTroca: 1, cartasPorCompra: 1, cartasPorTurno: 1,
    },
    bando: {
      custos: { sentinela: { pedra: 1, ovelha: 1 }, ativar: { feno: 1 }, promover: { pedra: 1, ovelha: 1 }, bastiao: { barro: 2, ovelha: 2 } },
      limites: { bastioes: 2, sentinelas: 4 }, passos: 6, nivelMaximo: 3, nivelInicial: 1, niveisPorPromocao: 1, cartasPorEmpate: 1, pontosDefensor: 1, pontosBastiao: 3,
      facesEvento: ['bando', 'bando', 'bando', 'comercio', 'ciencia', 'defesa'],
      sinais: { comercio: { tecnologia: 'mercado', premio: 1 }, ciencia: { tecnologia: 'batedores', premio: 1 }, defesa: { tecnologia: 'abrigos', premio: 1 } },
      margemSinal: 1, facesProducao: 6, centroProducao: 7,
    },
    contratos: {
      abertos: 3, prazo: 5, probabilidadeGrande: 0.4,
      pequeno: { quantidades: [2, 1], premio: { pontos: 0, ouro: 4 } },
      grande: { quantidades: [2, 2, 1], premio: { pontos: 1, ouro: 2 } }, entregasPorTurno: 1,
    },
    estatisticas: { contadores: ['produzido', 'gasto', 'despejado'] },
  },
});
