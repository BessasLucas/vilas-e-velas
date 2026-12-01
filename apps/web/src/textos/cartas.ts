import type { DefinicoesBase } from '@vivelas/conteudo';
import { descreverRecursos } from './index';

/** Símbolo, nome e poder de cada carta e tecnologia. Os números vêm da edição em jogo. */
export interface TextoCarta {
  simbolo: string;
  nome: string;
  poder: string;
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function textoCarta(tipo: string, base: DefinicoesBase): TextoCarta {
  const cobre = Math.floor(base.pepita / base.taxas.ouro);
  const cartas: Record<string, TextoCarta> = {
    safraExtra: {
      simbolo: '🌾',
      nome: 'Safra Extra',
      poder:
        'Escolha um terreno: ele produz agora para todos que têm construção nele, como se o número tivesse saído.',
    },
    ventoForte: {
      simbolo: '🌬️',
      nome: 'Vento Forte',
      poder: 'Leve a cavalaria real para qualquer terreno, sem roubar ninguém.',
    },
    pedagio: {
      simbolo: '🪙',
      nome: 'Pedágio',
      poder: `Tome ${plural(base.pedagioPorRival, 'recurso', 'recursos')} ao acaso de cada rival.`,
    },
    pepita: {
      simbolo: '✨',
      nome: 'Pepita',
      poder: `Receba ${base.pepita} Ouro. Cada ${base.taxas.ouro} Ouro cobrem 1 recurso que faltar numa compra (${plural(cobre, 'recurso', 'recursos')}).`,
    },
    mutirao: {
      simbolo: '🛠️',
      nome: 'Mutirão',
      poder: `Construa ${plural(base.mutirao, 'Rota ou Barco', 'Rotas ou Barcos')} sem pagar.`,
    },
    reliquia: {
      simbolo: '🏺',
      nome: 'Relíquia',
      poder: `Vale ${plural(base.pontos.reliquia, 'ponto', 'pontos')} de vitória. Não se joga: fica escondida dos rivais até o fim.`,
    },
  };
  return cartas[tipo] ?? { simbolo: '🂠', nome: 'Carta', poder: '' };
}

export function textoTecnologia(tecnologia: string, base: DefinicoesBase): TextoCarta {
  const ponto = `Vale ${plural(base.pontos.tecnologia, 'ponto', 'pontos')}.`;
  const tecnologias: Record<string, TextoCarta> = {
    engenharia: {
      simbolo: '⚙️',
      nome: 'Engenharia',
      poder: `Rota custa ${descreverRecursos(base.custosEngenharia.rota)} e Barco custa ${descreverRecursos(base.custosEngenharia.barco)}. ${ponto}`,
    },
    abrigos: {
      simbolo: '🛡️',
      nome: 'Abrigos',
      poder: `A cavalaria real não bloqueia sua produção e ninguém rouba de você. ${ponto}`,
    },
    mercado: {
      simbolo: '⚖️',
      nome: 'Mercado',
      poder: `Troque com o banco a ${base.taxas.mercado} por 1, em vez de ${base.taxas.banco} por 1. ${ponto}`,
    },
    batedores: {
      simbolo: '🧭',
      nome: 'Batedores',
      poder: `No seu turno, se os dados não renderem nada a você, escolha ${plural(base.escolhasBatedores, 'recurso', 'recursos')}. ${ponto}`,
    },
  };
  return tecnologias[tecnologia] ?? { simbolo: '📜', nome: 'Tecnologia', poder: ponto };
}

/** Situação de uma carta na mão, em palavras. */
export const situacaoCarta = {
  passiva: 'Conta sozinha no fim da partida',
  podeJogar: 'Pode jogar agora',
  proximoTurno: 'Comprada neste turno: jogue a partir do próximo',
  jaJogou: 'Você já jogou uma carta neste turno',
  foraDaVez: 'Jogue no seu turno, depois de rolar os dados',
} as const;
