import { describe, expect, it } from 'vitest';
import { CONFIG_SALA_PADRAO } from '@vivelas/protocolo';
import type { SalaPublica } from '@vivelas/protocolo';
import { criarPreparacaoSala } from './preparacao.js';

const sala: SalaPublica = {
  id: '01K00000000000000000000001',
  codigo: 'ABCD234',
  estado: 'sala',
  anfitriao: 'ana',
  config: CONFIG_SALA_PADRAO,
  assentos: [],
  pausada: false,
};
describe('entrada automática na sala de espera', () => {
  it('não ocupa novamente o assento depois de uma expulsão', () => {
    const preparar = criarPreparacaoSala('bento', false);
    expect(preparar({ conexao: 'conectado', sala, assento: 1 })).toEqual([]);
    expect(preparar({ conexao: 'conectado', sala, assento: null })).toEqual([]);
  });
  it('entra uma vez depois de receber a fotografia e não repete ao reconectar', () => {
    const preparar = criarPreparacaoSala('bento', false);
    expect(preparar({ conexao: 'conectando', sala: null, assento: null })).toEqual([]);
    expect(preparar({ conexao: 'conectado', sala, assento: null })).toEqual([{ acao: 'entrar' }]);
    expect(preparar({ conexao: 'reconectando', sala, assento: null })).toEqual([]);
    expect(preparar({ conexao: 'conectado', sala, assento: null })).toEqual([]);
  });
  it('preenche bots apenas uma vez, quando a fotografia identifica o anfitrião sentado', () => {
    const preparar = criarPreparacaoSala('ana', true);
    expect(preparar({ conexao: 'conectado', sala, assento: null })).toEqual([{ acao: 'entrar' }]);
    expect(preparar({ conexao: 'conectado', sala, assento: 0 })).toEqual([
      { acao: 'preencherBots' },
    ]);
    expect(preparar({ conexao: 'conectado', sala, assento: 0 })).toEqual([]);
    expect(criarPreparacaoSala('bento', true)({ conexao: 'conectado', sala, assento: 1 })).toEqual(
      [],
    );
  });
});
