'use strict';
// Mapas: todo estilo gera um mapa completo em todo tamanho, e o estilo clássico continua
// gerando exatamente os mesmos mapas (partidas salvas e salas antigas dependem disso).
const { test } = require('node:test');
const assert = require('node:assert/strict');
const Tabuleiro = require('../js/tabuleiro.js');

function assinatura(texto) {
  let soma = 2166136261;
  for (let i = 0; i < texto.length; i++) soma = Math.imul(soma ^ texto.charCodeAt(i), 16777619);
  return soma >>> 0;
}

test('o estilo clássico gera os mesmos mapas de sempre', () => {
  const esperado = { pequeno: 2695209589, medio: 3944082419, grande: 3788724443 };
  for (const [formato, valor] of Object.entries(esperado)) {
    let texto = '';
    for (let s = 1; s <= 40; s++) {
      const t = Tabuleiro.criarTabuleiro(Tabuleiro.criarRng(s * 7919), formato);
      texto += t.setores.map(x => [x.q, x.r, x.ilha, x.tipo, x.numero].join()).join(';')
        + '|' + t.entrepostos.map(e => e.recurso + e.vertices).join();
    }
    assert.equal(assinatura(texto), valor, `o mapa clássico ${formato} mudou`);
  }
});

test('todo estilo gera mapas completos em todo tamanho', () => {
  for (const formato of Object.keys(Tabuleiro.FORMATOS)) {
    for (const estilo of Object.keys(Tabuleiro.ESTILOS)) {
      for (let s = 1; s <= 40; s++) {
        const t = Tabuleiro.criarTabuleiro(Tabuleiro.criarRng(s * 104729 + 13), formato, estilo);
        const onde = `${formato}/${estilo}/semente ${s}`;
        assert.equal(t.setores.length, Tabuleiro.FORMATOS[formato].terra, `faltou terra em ${onde}`);
        assert.ok(t.setores.every(x => x.tipo), `setor sem tipo em ${onde}`);
        assert.ok(t.setores.some(x => x.tipo === 'ouro'), `sem Ouro em ${onde}`);
        assert.ok(t.setores.every(x => x.tipo === 'vazio' ? x.numero === null : x.numero >= 2 && x.numero <= 12), `número errado em ${onde}`);
        assert.ok(t.entrepostos.length > 0, `sem entrepostos em ${onde}`);
      }
    }
  }
});

test('a mesma semente dá o mesmo mapa e o mesmo estilo', () => {
  for (const estilo of Object.keys(Tabuleiro.ESTILOS)) {
    const a = Tabuleiro.criarTabuleiro(Tabuleiro.criarRng(123456), 'medio', estilo);
    const b = Tabuleiro.criarTabuleiro(Tabuleiro.criarRng(123456), 'medio', estilo);
    assert.deepEqual(a.setores, b.setores);
  }
  assert.equal(Tabuleiro.sortearEstilo(987654321), Tabuleiro.sortearEstilo(987654321));
});
