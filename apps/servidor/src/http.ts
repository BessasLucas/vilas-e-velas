import { MAX_BYTES_MENSAGEM } from '@vivelas/protocolo';

export class FalhaHttp extends Error {
  constructor(
    readonly codigo: string,
    readonly status: number,
  ) {
    super(codigo);
  }
}

export function erroHttp(codigo: string, status: number): Response {
  return Response.json({ codigo }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** Limita durante a leitura, inclusive se Content-Length estiver ausente ou mentir. */
export async function lerJson(pedido: Request): Promise<unknown> {
  if (Number(pedido.headers.get('Content-Length')) > MAX_BYTES_MENSAGEM)
    throw new FalhaHttp('mensagemGrande', 413);
  const leitor = pedido.body?.getReader();
  if (!leitor) throw new FalhaHttp('mensagemInvalida', 400);
  const partes: Uint8Array[] = [];
  let tamanho = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > MAX_BYTES_MENSAGEM) {
        await leitor.cancel();
        throw new FalhaHttp('mensagemGrande', 413);
      }
      partes.push(value);
    }
    const bytes = new Uint8Array(tamanho);
    let posicao = 0;
    for (const parte of partes) {
      bytes.set(parte, posicao);
      posicao += parte.length;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as unknown;
  } catch (erro) {
    if (erro instanceof FalhaHttp) throw erro;
    throw new FalhaHttp('mensagemInvalida', 400);
  } finally {
    leitor.releaseLock();
  }
}
