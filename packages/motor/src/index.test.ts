import { describe, expect, it } from 'vitest';
import * as motor from './index.js';

describe('@vivelas/motor', () => {
  it('expõe a API do contrato', () => {
    expect(Object.keys(motor).sort()).toEqual(
      [
        'criarPartida',
        'aplicar',
        'acoesLegais',
        'visao',
        'eventosVisiveis',
        'pendencias',
        'acaoPadrao',
        'migrar',
        'simularVisao',
      ].sort(),
    );
  });
});
