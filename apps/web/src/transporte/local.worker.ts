import { SessaoLocal } from './sessao-local';
import type { PedidoWorker } from './tipos';

let sessao: SessaoLocal | null = null;
globalThis.onmessage = (evento: MessageEvent<PedidoWorker>) => {
  const pedido = evento.data;
  if (pedido.tipo === 'iniciar') {
    sessao?.fechar();
    try {
      sessao = new SessaoLocal(pedido.config, pedido.nomesBots, (mensagem) =>
        globalThis.postMessage(mensagem),
      );
      sessao.iniciar();
    } catch {
      globalThis.postMessage({
        v: 1,
        tipo: 'recusa',
        id: null,
        erro: { codigo: 'configuracaoInvalida' },
      });
    }
  } else sessao?.processar(pedido.mensagem);
};
