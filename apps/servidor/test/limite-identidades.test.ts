import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { limitarNovasIdentidades } from '../src/limite-identidades.js';

const agora = 1_800_000_000_000;

beforeEach(async () => {
  await env.DB.prepare('DELETE FROM limites_identidades').run();
});

describe('limite temporário de identidades por IP', () => {
  it('reserva atomicamente e não ultrapassa o limite sob concorrência', async () => {
    const resultados = await Promise.allSettled(
      Array.from({ length: 12 }, () =>
        limitarNovasIdentidades(env.DB, '192.0.2.1', agora, { LIMITE_IDENTIDADES_POR_IP: '2' }),
      ),
    );
    expect(resultados.filter((resultado) => resultado.status === 'fulfilled')).toHaveLength(2);
    for (const resultado of resultados) {
      if (resultado.status === 'rejected')
        expect(resultado.reason).toMatchObject({ codigo: 'limiteIdentidades', status: 429 });
    }
    const contador = await env.DB.prepare('SELECT * FROM limites_identidades').first();
    expect(contador).toMatchObject({ quantidade: 2 });
    expect(contador?.chave).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(contador)).not.toContain('192.0.2.1');
  });

  it('libera a próxima janela e remove o contador expirado', async () => {
    const config = { LIMITE_IDENTIDADES_POR_IP: '1', JANELA_IDENTIDADES_SEGUNDOS: '60' };
    await limitarNovasIdentidades(env.DB, '2001:db8::1', agora, config);
    const anterior = await env.DB.prepare('SELECT chave FROM limites_identidades').first();
    await expect(
      limitarNovasIdentidades(env.DB, '2001:db8::1', agora + 59_999, config),
    ).rejects.toMatchObject({ codigo: 'limiteIdentidades', status: 429 });
    await limitarNovasIdentidades(env.DB, '2001:db8::1', agora + 60_000, config);
    const { results } = await env.DB.prepare('SELECT chave FROM limites_identidades').all();
    expect(results).toHaveLength(1);
    expect(results[0]?.chave).not.toBe(anterior?.chave);
  });

  it('usa dez criações por hora quando a configuração é inválida', async () => {
    const config = { LIMITE_IDENTIDADES_POR_IP: '0', JANELA_IDENTIDADES_SEGUNDOS: '-1' };
    for (let numero = 0; numero < 10; numero++)
      await limitarNovasIdentidades(env.DB, '192.0.2.2', agora, config);
    await expect(
      limitarNovasIdentidades(env.DB, '192.0.2.2', agora + 3_599_999, config),
    ).rejects.toMatchObject({ codigo: 'limiteIdentidades', status: 429 });
    await limitarNovasIdentidades(env.DB, '192.0.2.2', agora + 3_600_000, config);
  });

  it('compartilha o limite quando o cabeçalho está ausente ou malformado', async () => {
    const config = { LIMITE_IDENTIDADES_POR_IP: '1' };
    await limitarNovasIdentidades(env.DB, null, agora, config);
    for (const ip of [null, '', 'endereco-invalido', 'a'.repeat(10_000)])
      await expect(limitarNovasIdentidades(env.DB, ip, agora, config)).rejects.toMatchObject({
        codigo: 'limiteIdentidades',
        status: 429,
      });
    await limitarNovasIdentidades(env.DB, '192.0.2.3', agora, config);
  });
});
