import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { atender } from './salas.mjs';

function salaDeTeste(t) {
  const sql = new DatabaseSync(':memory:');
  t.after(() => sql.close());
  sql.exec(readFileSync(new URL('./migrations/0001_salas.sql', import.meta.url), 'utf8'));
  const db = {
    prepare(texto, args = []) {
      return {
        bind(...dados) { return db.prepare(texto, dados); },
        first() { return sql.prepare(texto).get(...args) ?? null; },
        run() { return {meta: sql.prepare(texto).run(...args)}; }
      };
    }
  };
  async function pedir(rota, dados, token) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    const opts = dados ? {method: 'POST', headers, body: JSON.stringify(dados)} : {headers};
    const resp = await atender(new Request('https://sala.test/api/salas' + rota, opts), db);
    return {http: resp.status, ...await resp.json()};
  }
  return {sql, pedir};
}

test('dois pedidos de criação simultâneos e uma resposta perdida recuperam a mesma sala', async t => {
  const {sql, pedir} = salaDeTeste(t);
  const chave = 'a1'.repeat(32), body = {nome: 'Lia', chaveEntrada: chave};
  const [a,b] = await Promise.all([pedir('',body), pedir('',body)]);
  assert.deepEqual([a.http,b.http].sort(),[200,201]);
  assert.equal(a.codigo,b.codigo); assert.equal(a.assento,0); assert.equal(b.assento,0);
  assert.equal((await pedir('',body)).codigo,a.codigo);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM salas').get().n,1);
  const row = sql.prepare('SELECT assentos, fundador_hash FROM salas').get();
  assert(!JSON.stringify(row).includes(chave));
  assert.equal(JSON.parse(row.assentos)[0].credencial, row.fundador_hash);
  assert.equal((await pedir('/'+a.codigo, undefined, chave)).http,200);
});

test('convidado retoma o mesmo assento após perder a primeira resposta, mesmo com sala cheia e iniciada', async t => {
  const {pedir} = salaDeTeste(t);
  const host = await pedir('',{nome:'Lia'});
  const sala = '/'+host.codigo, entrar = sala+'/entrar';
  const chave = 'bc'.repeat(32), body = {nome:'Rui', chaveEntrada:chave};
  const entradas = await Promise.all([pedir(entrar,body),pedir(entrar,body)]);
  assert.deepEqual(entradas.map(e=>e.http).sort(),[200,201]);
  assert(entradas.every(e=>e.assento===1 && e.token===chave));
  await pedir(entrar,{nome:'Ana'});const cheia = await pedir(entrar,{nome:'Caio'});
  assert.equal(cheia.jogadores.length,4);
  assert.equal((await pedir(entrar,body)).assento,1);
  const ini = await pedir(sala+'/iniciar',{revisao:cheia.revisao},host.token);
  assert.equal(ini.status,'jogando');
  const retorno = await pedir(entrar,body);
  assert.equal(retorno.status,'jogando'); assert.equal(retorno.assento,1);
  assert.equal(retorno.revisao,ini.revisao);
  assert.equal(retorno.jogo.jogadores.length,4);
  assert(Object.hasOwn(retorno.jogo.jogadores[1],'recursos'));
  assert(!Object.hasOwn(retorno.jogo.jogadores[0],'recursos'));
  assert.equal((await pedir(sala,undefined,chave)).assento,1);
  assert.equal((await pedir(entrar,{nome:'Rui',chaveEntrada:'ed'.repeat(32)})).http,409);
});

test('clientes anteriores recebem credenciais; chave opcional fornecida deve ser válida', async t => {
  const {pedir} = salaDeTeste(t);
  for (const chaveEntrada of [null,33,'','m'.repeat(64)]) {
    assert.equal((await pedir('',{nome:'Ana',chaveEntrada})).http,400);
  }
  const legado=await pedir('',{nome:'Ana'});
  assert.match(legado.token,/^[a-f0-9]{64}$/);
  const resposta=await pedir('/'+legado.codigo+'/entrar',{nome:'José'});
  assert.match(resposta.token,/^[a-f0-9]{64}$/);assert.notEqual(resposta.token,legado.token);
});
