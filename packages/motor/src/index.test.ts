import { describe, expect, it } from 'vitest';

import * as motor from './index.js';
import type { Estado, Visao } from './index.js';

describe('@vivelas/motor', () => {
  it('expõe somente o contrato público de tipos nesta fundação', () => {
    const estado: Estado = { versaoEsquema: 1, regras: { id: 'base', versao: 1, modulos: [] } };
    const visao: Visao = { versaoEsquema: 1, regras: estado.regras };

    expect(visao).toEqual(estado);
    expect(Object.keys(motor)).toEqual([]);
  });
});
