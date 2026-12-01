import { acoesLegais, aplicar, criarPartida, pendencias, visao } from '@vivelas/motor';
import { resolverRegrasAtuais } from '@vivelas/conteudo';
import { expect, it } from 'vitest';
import { criarJogadorDoRoteiro } from '../../test/jogador-roteiro';

it.each([1, 29, 4242, 0xffffffff])(
  'o jogador do roteiro termina terra firme H com ambos os módulos em até 2500 comandos (jogo %i)',
  (jogo) => {
    const regras = resolverRegrasAtuais('classico');
    let estado = criarPartida(
      {
        regras: { id: regras.id, versao: regras.versao, modulos: ['bando', 'contratos'] },
        mapa: { id: 'pequeno', opcoes: { estilo: 'terraFirme' } },
        jogadores: [{ id: 0 }, { id: 1 }],
      },
      { mapa: 17, jogo },
    );
    const jogadores = [criarJogadorDoRoteiro(), criarJogadorDoRoteiro()];
    let comandos = 0;
    while (estado.fase !== 'fim' && comandos < 2500) {
      const decisoes = pendencias(estado);
      // Na troca, respondedores agem antes do proponente, como na mesa em dois aparelhos.
      const pendencia = decisoes.find((p) => p.tipo === 'responderTroca') ?? decisoes[0]!;
      const vista = visao(estado, pendencia.jogador);
      const comando = jogadores[pendencia.jogador]!(vista, acoesLegais(estado, pendencia.jogador));
      const resultado = aplicar(estado, comando);
      expect(resultado.ok, JSON.stringify(comando)).toBe(true);
      if (!resultado.ok) throw new Error(resultado.erro.codigo);
      estado = resultado.estado;
      comandos++;
    }
    expect(estado.fase, `turno ${estado.turno}, ${comandos} comandos`).toBe('fim');
    expect(estado.vencedor).not.toBeNull();
  },
);
