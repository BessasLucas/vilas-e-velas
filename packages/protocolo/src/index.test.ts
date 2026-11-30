import { describe, expect, it } from 'vitest';

import { versaoPacote } from './index.js';

describe('@vivelas/protocolo', () => {
  it('expõe a versão do pacote', () => {
    expect(versaoPacote).toBe('0.0.0');
  });
});
