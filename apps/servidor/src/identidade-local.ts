import type { Credencial, Identidade } from './identidade.js';

/** Carregada pelo roteador apenas em AMBIENTE=dev. Não representa autenticação pública. */
export class IdentidadeLocal implements Identidade {
  async identificar(pedido: Request): Promise<Credencial | null> {
    const url = new URL(pedido.url);
    const websocket =
      pedido.headers.get('Upgrade')?.toLowerCase() === 'websocket' &&
      /^\/api\/partidas\/[^/]+\/ws$/.test(url.pathname);
    const sujeito =
      pedido.headers.get('X-Dev-Usuario') ??
      (websocket ? url.searchParams.get('dev_usuario') : null);
    if (!sujeito || !/^[a-zA-Z0-9._-]{1,80}$/.test(sujeito)) return null;
    return { provedor: 'dev', sujeito, email: '', nome: 'Jogador' };
  }
}
