import { describe, expect, expectTypeOf, it } from 'vitest';
import type { Recurso } from '@vivelas/conteudo';
import type { Contexto, Evento, EventoVisivel } from '../src/index.js';
import { eventosVisiveis } from '../src/index.js';

function dadosConhecidos(evento: Evento): number | Recurso | null {
  switch (evento.tipo) {
    case 'dadosRolados':
      expectTypeOf(evento.dados.soma).toEqualTypeOf<number>();
      return evento.dados.soma;
    case 'recursoRoubado':
      expectTypeOf(evento.dados.recurso).toEqualTypeOf<Recurso>();
      return evento.dados.recurso;
    default:
      return null;
  }
}
function recursoVisivel(evento: EventoVisivel): Recurso | null {
  if (evento.tipo !== 'recursoRoubado' || !('recurso' in evento.dados)) return null;
  expectTypeOf(evento.dados.recurso).toEqualTypeOf<Recurso>();
  return evento.dados.recurso;
}

describe('catálogo discriminado de eventos', () => {
  it('estreita os parâmetros pelo tipo do fato e mantém a projeção privada distinta', () => {
    const dados: Evento = {
      tipo: 'dadosRolados',
      n: 0,
      turno: 1,
      autor: 0,
      visivel: 'todos',
      dados: { jogador: 0, dados: [3, 4], soma: 7 },
    };
    const roubo: Evento = {
      tipo: 'recursoRoubado',
      n: 1,
      turno: 1,
      autor: 0,
      visivel: [0, 1],
      dados: { de: 1, para: 0, recurso: 'ouro' },
      publico: { de: 1, para: 0 },
    };
    expect(dadosConhecidos(dados)).toBe(7);
    expect(dadosConhecidos(roubo)).toBe('ouro');
    expect(recursoVisivel(eventosVisiveis([roubo], null)[0]!)).toBeNull();
    expect(recursoVisivel(eventosVisiveis([roubo], 1)[0]!)).toBe('ouro');
  });

  it('faz o compilador recusar nomes, dados e projeções incompatíveis no emissor', () => {
    // Estes exemplos são verificados por npm run tipos; não executam comandos.
    const ctx = null as unknown as Contexto;
    if (ctx) {
      // @ts-expect-error O nome precisa pertencer ao catálogo.
      ctx.emitir('eventoInventado', {});
      // @ts-expect-error Dados de carta não satisfazem um evento de rolagem.
      ctx.emitir('dadosRolados', { carta: 'reliquia' });
      // @ts-expect-error Recursos roubados pertencem ao domínio de recursos.
      ctx.emitir('recursoRoubado', { de: 1, para: 0, recurso: 'agua' });
      ctx.emitir('cartaComprada', { jogador: 0, carta: 'reliquia', ouro: 0 }, [0], {
        jogador: 0,
        ouro: 0,
        // @ts-expect-error A projeção pública da compra não pode incluir a carta.
        carta: 'reliquia',
      });
      // @ts-expect-error Um evento público não possui um segundo formato de dados.
      ctx.emitir('dadosRolados', { jogador: 0, dados: [1, 2], soma: 3 }, 'todos', { jogador: 0 });
    }
    expect(ctx).toBeNull();
  });
});
