import { gerarPrevia } from './previa-geracao.js';
import type { PedidoPrevia } from './previa-geracao.js';

self.onmessage = (evento: MessageEvent<PedidoPrevia>) => {
  try {
    self.postMessage({ geografia: gerarPrevia(evento.data) });
  } catch {
    self.postMessage({ erro: true });
  }
};
