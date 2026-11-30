import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { atender } from './salas.mjs';
import Regras from '../js/regras.js';

const migracao = readFileSync(new URL('./migrations/0001_salas.sql', import.meta.url), 'utf8');

// A interface usada pelo Worker é a do D1. Aqui as mesmas instruções e
// transações rodam em SQLite de verdade, em duas conexões ao mesmo arquivo.
function conectar(arquivo) {
  const sql = new DatabaseSync(arquivo);
  sql.exec('PRAGMA foreign_keys = ON');
  function prepare(texto, valores = []) {
    const instrucao = sql.prepare(texto);
    const executar = () => ({ meta: { changes: instrucao.run(...valores).changes } });
    return {
      bind: (...args) => prepare(texto, args),
      first: async () => instrucao.get(...valores) ?? null,
      run: async () => executar(),
      executar,
    };
  }
  return {
    sql, prepare,
    async batch(instrucoes) {
      sql.exec('BEGIN IMMEDIATE');
      try {
        const resultados = instrucoes.map(i => i.executar());
        sql.exec('COMMIT');
        return resultados;
      } catch (erro) {
        sql.exec('ROLLBACK');
        throw erro;
      }
    },
  };
}

function servidor(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'vilas-salas-'));
  const arquivo = join(pasta, 'salas.sqlite');
  let conexoes = [];
  let rodada = 0;
  const fechar = () => { for (const db of conexoes.splice(0)) db.sql.close(); };
  t.after(() => {
    try { fechar(); } finally { rmSync(pasta, { recursive: true, force: true }); }
  });
  function abrir() {
    conexoes.push(conectar(arquivo), conectar(arquivo));
    conexoes[0].sql.exec(migracao);
  }
  abrir();
  async function solicitar(caminho, token, corpo) {
    const headers = new Headers();
    if (token) headers.set('Authorization', 'Bearer ' + token);
    if (corpo !== undefined) headers.set('Content-Type', 'application/json');
    const pedido = new Request('https://jogo.test/api/salas' + caminho, {
      method: corpo === undefined ? 'GET' : 'POST',
      headers, body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });
    const resposta = await atender(pedido, conexoes[rodada++ % conexoes.length]);
    assert.equal(resposta.headers.get('Cache-Control'), 'no-store');
    return resposta;
  }
  async function json(caminho, token, corpo, status = 200) {
    const resposta = await solicitar(caminho, token, corpo);
    assert.equal(resposta.status, status, caminho || '/api/salas');
    return resposta.json();
  }
  return {
    solicitar, json,
    criar: nome => json('', null, { nome, formato: 'pequeno' }, 201),
    reiniciar() { fechar(); abrir(); },
  };
}

test('o convite admite até quatro pessoas; apenas o anfitrião inicia', async t => {
  const api = servidor(t);
  const host = await api.criar('Mãe');
  assert.match(host.codigo, /^[A-HJ-NP-Z2-9]{7}$/);
  assert.match(host.token, /^[a-f\d]{64}$/);
  assert.equal(host.assento, 0);
  assert.equal(host.anfitriao, true);
  const sala = '/' + host.codigo;
  await api.json(sala + '/iniciar', host.token, { revisao: host.revisao }, 409);
  await api.json(sala + '/entrar', null, { nome: 'mãe' }, 409);

  const convidados = await Promise.all(['Alex', 'Ana', 'Bia'].map(nome =>
    api.json(sala.toLowerCase() + '/entrar', null, { nome }, 201)));
  assert.deepEqual(convidados.map(j => j.assento).sort(), [1, 2, 3]);
  assert.equal(new Set([host, ...convidados].map(j => j.token)).size, 4);
  assert.ok(convidados.every(j => !j.anfitriao));
  await api.json(sala + '/entrar', null, { nome: 'Eva' }, 409);

  const espera = await api.json(sala, host.token);
  assert.equal(espera.revisao, 4);
  assert.equal(espera.status, 'aguardando');
  assert.equal(espera.jogadores.length, 4);
  for (const jogador of espera.jogadores) assert.deepEqual(Object.keys(jogador), ['nome']);
  assert.equal(espera.token, undefined);
  await api.json(sala + '/iniciar', convidados[0].token, { revisao: espera.revisao }, 403);
  await api.json(sala + '/iniciar', host.token, { revisao: host.revisao }, 409);
  const inicio = await api.json(sala + '/iniciar', host.token, { revisao: espera.revisao });
  assert.equal(inicio.status, 'jogando');
  assert.equal(inicio.revisao, espera.revisao + 1);
  await api.json(sala + '/entrar', null, { nome: 'Eva' }, 409);

  for (const jogador of [host, ...convidados]) {
    const { jogo, assento } = await api.json(sala, jogador.token);
    assert.equal(assento, jogador.assento);
    assert.equal(jogo.baralho, undefined);
    assert.equal(jogo.rng, undefined);
    assert.ok(Number.isInteger(jogo.baralhoRestante));
    for (const j of jogo.jogadores) {
      assert.ok(Number.isInteger(j.totalRecursos) && Number.isInteger(j.totalCartas));
      assert.equal(Object.hasOwn(j, 'recursos'), j.id === assento);
      assert.equal(Object.hasOwn(j, 'cartas'), j.id === assento);
      assert.equal(Object.hasOwn(j, 'pontosTotais'), j.id === assento);
    }
  }
});

test('a consulta condicional retorna 204 vazio apenas para o assento autenticado e a revisão atual', async t => {
  const api = servidor(t);
  const host = await api.criar('Ana');
  const sala = '/' + host.codigo, consulta = sala + '?desde=' + host.revisao;
  const resposta = await api.solicitar(consulta, host.token);
  assert.equal(resposta.status, 204);
  assert.equal(await resposta.text(), '');
  await api.json(consulta, null, undefined, 401);
  await api.json(consulta, '0'.repeat(64), undefined, 401);
  await api.json(sala + '/entrar', null, { nome: 'Bia' }, 201);
  const alterada = await api.json(consulta, host.token);
  assert.equal(alterada.revisao, host.revisao + 1);
  assert.equal(alterada.jogadores.length, 2);
});

test('reenvios não repetem uma jogada e comandos concorrentes não consomem a mesma revisão', async t => {
  const api = servidor(t);
  const host = await api.criar('Ana'), sala = '/' + host.codigo, acao = sala + '/acao';
  const outro = await api.json(sala + '/entrar', null, { nome: 'Bia' }, 201);
  const inicio = await api.json(sala + '/iniciar', host.token, { revisao: outro.revisao });
  const vertice = Regras.verticesIniciais(inicio.jogo)[0].id;
  const fundar = { revisao: inicio.revisao, id: 'fundacao', acao: { tipo: 'colocarPostoInicial', args: [vertice] } };
  await api.json(acao, outro.token, fundar, 422);
  const [uma, duplicada] = await Promise.all([
    api.json(acao, host.token, fundar), api.json(acao, host.token, fundar),
  ]);
  assert.deepEqual(uma, duplicada);
  assert.equal(uma.revisao, inicio.revisao + 1);
  assert.equal(uma.jogo.vertices[vertice].dono, host.assento);
  await api.json(acao, host.token, { ...fundar, acao: { tipo: 'rolar', args: [] } }, 409);
  await api.json(acao, host.token, { ...fundar, id: 'outra-fundacao' }, 409);

  const aresta = Regras.arestasIniciais(uma.jogo, 'rota')[0].id;
  const estrada = { tipo: 'colocarRotaInicial', args: [aresta, 'rota'] };
  const corrida = await Promise.all(['rota-A', 'rota-B'].map(id =>
    api.solicitar(acao, host.token, { id, revisao: uma.revisao, acao: estrada })));
  assert.deepEqual(corrida.map(r => r.status).sort(), [200, 409]);
  const final = await corrida.find(r => r.ok).json();
  assert.equal(final.revisao, uma.revisao + 1);
  assert.equal(final.jogo.arestas[aresta].dono, host.assento);
  assert.equal(final.jogo.atual, outro.assento);
  api.reiniciar();
  assert.deepEqual(await api.json(sala, host.token), final);
  assert.deepEqual(await api.json(acao, host.token, fundar), final);
});
