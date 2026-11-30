const ALFABETO_ULID = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const ALFABETO_CONVITE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 48 bits de tempo e 80 bits aleatórios; os identificadores não são credenciais. */
export function ulid(agora: number): string {
  let tempo = BigInt(Math.floor(agora));
  if (tempo < 0n || tempo > 0xffffffffffffn) throw new Error('relogioInvalido');
  let inicio = '';
  for (let i = 0; i < 10; i++) {
    inicio = ALFABETO_ULID[Number(tempo & 31n)]! + inicio;
    tempo >>= 5n;
  }
  let aleatorio = 0n;
  for (const byte of crypto.getRandomValues(new Uint8Array(10))) {
    aleatorio = (aleatorio << 8n) | BigInt(byte);
  }
  let fim = '';
  for (let i = 0; i < 16; i++) {
    fim = ALFABETO_ULID[Number(aleatorio & 31n)]! + fim;
    aleatorio >>= 5n;
  }
  return inicio + fim;
}

export function codigoConvite(): string {
  let codigo = '';
  // Rejeição evita o viés de módulo: este alfabeto contém 31 símbolos.
  const limite = 256 - (256 % ALFABETO_CONVITE.length);
  while (codigo.length < 7) {
    for (const byte of crypto.getRandomValues(new Uint8Array(8))) {
      if (byte < limite) codigo += ALFABETO_CONVITE[byte % ALFABETO_CONVITE.length]!;
      if (codigo.length === 7) break;
    }
  }
  return codigo;
}
