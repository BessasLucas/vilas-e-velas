import type { AcaoSala, NivelBot } from '@vivelas/protocolo';
import type { EstadoMesa } from '../armazem/index.js';

/** Executa as intenções da entrada uma vez; uma expulsão posterior exige novo gesto do jogador. */
export function criarPreparacaoSala(
  usuarioId: string,
  preencherBots: boolean,
  nivel: NivelBot = 'normal',
) {
  let entradaResolvida = false;
  let completouBots = false;
  return (estado: Pick<EstadoMesa, 'conexao' | 'sala' | 'assento'>): AcaoSala[] => {
    if (estado.conexao !== 'conectado' || estado.sala?.estado !== 'sala') return [];
    const acoes: AcaoSala[] = [];
    if (!entradaResolvida) {
      entradaResolvida = true;
      if (estado.assento === null) acoes.push({ acao: 'entrar' });
    }
    if (
      !completouBots &&
      preencherBots &&
      estado.assento !== null &&
      estado.sala.anfitriao === usuarioId
    ) {
      completouBots = true;
      acoes.push({ acao: 'preencherBots', ...(nivel === 'normal' ? {} : { nivel }) });
    }
    return acoes;
  };
}
