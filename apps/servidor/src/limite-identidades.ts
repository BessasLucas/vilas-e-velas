import { FalhaHttp } from './http.js';

interface ConfigLimiteIdentidades {
  LIMITE_IDENTIDADES_POR_IP?: string;
  JANELA_IDENTIDADES_SEGUNDOS?: string;
}

function inteiroPositivo(valor: string | undefined, padrao: number): number {
  if (!valor || !/^[0-9]+$/.test(valor)) return padrao;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : padrao;
}

/** Reserva uma criação, inclusive entre instâncias concorrentes do Worker. */
export async function limitarNovasIdentidades(
  db: D1Database,
  ip: string | null,
  agora: number,
  config: ConfigLimiteIdentidades,
): Promise<void> {
  const limite = inteiroPositivo(config.LIMITE_IDENTIDADES_POR_IP, 10);
  const segundos = inteiroPositivo(config.JANELA_IDENTIDADES_SEGUNDOS, 3600);
  const janela = Number.isSafeInteger(segundos * 1000) ? segundos * 1000 : 3_600_000;
  const inicio = Math.floor(agora / janela) * janela;
  // O cabeçalho é preenchido pela Cloudflare. Ausência ou formato inválido não abre uma exceção.
  const endereco = ip && /^[0-9a-f:.]{1,45}$/i.test(ip) ? ip.toLowerCase() : 'sem-ip';
  const resumo = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify([endereco, inicio, janela])),
  );
  const chave = Array.from(new Uint8Array(resumo), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
  // D1 executa o batch em transação. O contador nunca ultrapassa o limite por uma corrida.
  const [, reserva] = await db.batch([
    db.prepare('DELETE FROM limites_identidades WHERE expira_em <= ?1').bind(agora),
    db
      .prepare(
        `INSERT INTO limites_identidades (chave, quantidade, expira_em)
         VALUES (?1, 1, ?2)
         ON CONFLICT (chave) DO UPDATE SET quantidade = quantidade + 1
         WHERE quantidade < ?3
         RETURNING quantidade`,
      )
      .bind(chave, inicio + janela, limite),
  ]);
  if (reserva!.results.length === 0) throw new FalhaHttp('limiteIdentidades', 429);
}
