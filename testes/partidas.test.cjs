'use strict';
// Partidas inteiras jogadas só por bots: nenhuma pode dar erro, travar ou terminar sem vencedor.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Tabuleiro = require('../js/tabuleiro.js');
const Regras = require('../js/regras.js');
const Bot = require('../js/bot.js');

function jogarAteOFim(config) {
  const jogo = Regras.novoJogo(config);
  let parado = 0;
  for (let passos = 0; passos < 12000 && jogo.vencedor == null; passos++) {
    const r = Bot.jogar(jogo);
    if (r === false || r === 'aguardando') { if (++parado > 30) break; } else parado = 0;
  }
  return jogo;
}
const bots = (n, niveis = []) => Array.from({ length: n }, (_, i) => ({ nome: 'Bot ' + (i + 1), bot: true, nivel: niveis[i] }));

test('bots normais terminam a partida em todo estilo e tamanho', () => {
  for (const mapa of Object.keys(Tabuleiro.FORMATOS)) {
    for (const estilo of Object.keys(Tabuleiro.ESTILOS)) {
      for (let s = 1; s <= 3; s++) {
        const jogo = jogarAteOFim({ jogadores: bots(mapa === 'grande' ? 4 : 3), semente: s * 7919 + 5, mapa, estilo });
        assert.notEqual(jogo.vencedor, null, `partida sem vencedor em ${mapa}/${estilo}/semente ${s}`);
        assert.ok(jogo.jogadores[jogo.vencedor].pontosTotais >= Regras.PONTOS_VITORIA);
        assert.equal(jogo.rolagens.reduce((a, b) => a + b, 0) > 0, true);
      }
    }
  }
});

test('os módulos Bando e Contratos não travam a partida', () => {
  for (let s = 1; s <= 4; s++) {
    const jogo = jogarAteOFim({ jogadores: bots(3), semente: s * 31337, mapa: 'medio', enxame: true, contratos: true });
    assert.notEqual(jogo.vencedor, null, `partida sem vencedor com módulos, semente ${s}`);
  }
});

test('bots fácil e difícil jogam uma partida inteira', () => {
  const jogo = jogarAteOFim({ jogadores: bots(3, ['facil', 'normal', 'dificil']), semente: 20261130, mapa: 'pequeno' });
  assert.notEqual(jogo.vencedor, null);
});

test('as pesquisas custam 5 recursos cada', () => {
  for (const [nome, t] of Object.entries(Regras.TECNOLOGIAS)) {
    assert.equal(Object.values(t.custo).reduce((a, b) => a + b, 0), 5, `custo de ${nome}`);
  }
});
