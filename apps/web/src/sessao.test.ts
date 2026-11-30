import { describe, expect, it } from 'vitest';
import { lerReferenciaOnline } from './sessao.js';

const referencia = {
  id: '01K00000000000000000000001',
  codigo: 'ABCD234',
  identidadeDev: 'Ana',
  estadoLocal: { segredo: true },
  usuarioId: 'naoConfiavel',
};
describe('retomada isolada de uma mesa online', () => {
  it('mantém somente a referência da sala e a identidade de desenvolvimento', () => {
    expect(lerReferenciaOnline(JSON.stringify(referencia), null, true)).toEqual({
      id: referencia.id,
      codigo: referencia.codigo,
      identidadeDev: 'Ana',
    });
  });
  it('ignora identidade local em produção e referências de outro convite', () => {
    expect(lerReferenciaOnline(JSON.stringify(referencia), null, false)).toEqual({
      id: referencia.id,
      codigo: referencia.codigo,
    });
    expect(lerReferenciaOnline(JSON.stringify(referencia), 'WXYZ234', true)).toBeNull();
  });
  it('não restaura partida local ou registro danificado', () => {
    expect(
      lerReferenciaOnline(
        JSON.stringify({ tipo: 'local', estado: referencia.estadoLocal }),
        null,
        true,
      ),
    ).toBeNull();
    expect(lerReferenciaOnline('{', null, true)).toBeNull();
    expect(lerReferenciaOnline(null, null, true)).toBeNull();
  });
});
