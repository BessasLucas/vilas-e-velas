'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const Regras = require('../js/regras.js');
const {criarPartida, aplicarAcao, visao} = require('./motor.cjs');

const pessoas = [{nome: 'Ana'}, {nome: "D'Ávila"}];
const iniciar = () => criarPartida(pessoas, 'pequeno');
const serializar = x => JSON.parse(JSON.stringify(x));
const jogar = (g, cadeira, tipo, ...args) => serializar(aplicarAcao(g, cadeira, {tipo, args}));

test('fundação completa, rolagem, fim de turno e persistência entre comandos', () => {
  let g = serializar(iniciar());
  for (const cadeira of [0, 1, 1, 0]) {
    let v = visao(g, cadeira);
    assert.equal(v.atual, cadeira);
    const casa = Regras.verticesIniciais(v)[0];
    const antes = JSON.stringify(g);
    assert.throws(() => jogar(g, 1-cadeira, 'colocarPostoInicial', casa.id), /vez/);
    g = jogar(g, cadeira, 'colocarPostoInicial', casa.id);
    assert.equal(JSON.parse(antes).etapa, 'posto');
    v = visao(g, cadeira);
    assert.equal(v.vertices[casa.id].dono, cadeira);
    g = jogar(g, cadeira, 'colocarRotaInicial', Regras.arestasIniciais(v)[0].id);
  }
  let v = visao(g, 0);
  assert.deepEqual([0,1].map(i=>Object.values(v.vertices).filter(x=>x.dono===i).length),[2,2]);
  assert.deepEqual([0,1].map(i=>Object.values(v.arestas).filter(x=>x.dono===i).length),[2,2]);
  assert.equal(v.fase, 'rolar');
  assert.throws(() => jogar(g, 1, 'rolar'), /vez/);
  const anterior = JSON.stringify(g);
  const lancamento = jogar(g, 0, 'rolar');
  assert.equal(JSON.stringify(g), anterior);
  g = lancamento;
  assert(g.dados.every(n=>Number.isInteger(n)&&n>=1&&n<=6));
  if (g.fase==='anomalia') {
    v=visao(g,0);
    g=jogar(g,0,'moverTempestade',v.setores.find(s=>s.id!==v.anomalia).id);
  }
  if(g.fase==='roubar') g=jogar(g,0,'roubar',visao(g,0).alvosRoubo[0]);
  assert.equal(g.fase,'acoes');
  assert.throws(() => jogar(g, 1, 'encerrarTurno'), /vez/);
  g=jogar(g,0,'encerrarTurno');
  assert.deepEqual([g.fase,g.atual,g.turno],['rolar',1,2]);
});

test('alvos públicos e tipos estritos; as recusas mantêm o estado', () => {
  const g=iniciar();
  const v=visao(g,0);
  const ilhota=Object.values(v.vertices).find(x=>x.setores.length&&v.setores[x.setores[0]].ilhota);
  assert(ilhota);
  assert.throws(()=>jogar(g,0,'colocarPostoInicial',ilhota.id),/fundação/);
  for(const args of [[-1,'rolar'],['0','rolar'],[2,'rolar'],[0,'novoJogo'],[0,'rolar',true],[0,'pesquisar',{}],[0,'proporTroca',{cereal:-1},{flora:2}],[0,'colocarPostoInicial','fora']])
    assert.throws(()=>jogar(g,...args));
  assert.deepEqual(g.construcoes,[]);
  assert.throws(()=>visao(g,-1),/Assento/);
  assert.throws(()=>criarPartida([{nome:'B'}],'pequeno'));
  assert.throws(()=>criarPartida([{nome:'A',bot:true},{nome:'B'}]));
  assert.throws(()=>criarPartida([{nome:'<A>'},{nome:'B'}]));
  assert.throws(()=>criarPartida(pessoas,'ilha-inexistente'));
});

test('visão de cada assento e cálculo de cartas sem expor mãos, compras e sorteios futuros', () => {
  const g=criarPartida([...pessoas,{nome:'Carla'}]);
  g.jogadores[0].recursos.flora=6;
  g.jogadores[0].cartas=[{tipo:'reliquia',turno:0},{tipo:'contrabando',turno:0}];
  g.jogadores[0].pontosTotais=4;
  g.jogadores[1].recursos.ouro=3;
  g.ultimoRoubo={de:1,para:0,recurso:'ouro'};
  g.fase='acoes';g.turno=2;
  const a=visao(g,0),b=visao(g,1),c=visao(g,2);
  assert.equal(a.jogadores[0].recursos.flora,6);
  assert.equal(b.jogadores[0].totalRecursos,6);
  assert.equal(c.jogadores[0].totalCartas,2);
  assert.equal(c.baralhoRestante,g.baralho.length);
  for (const chave of ['rng','baralho','construcoes','ligacoes']) assert(!Object.hasOwn(c,chave));
  for (const chave of ['recursos','cartas','pontosTotais','produzido','gasto','despejado'])
    assert(!Object.hasOwn(c.jogadores[0],chave));
  assert.deepEqual(a.cartasJogaveis,[1]);assert.deepEqual(b.cartasJogaveis,[]);
  assert.deepEqual(c.alvosRoubo,[]);assert(!c.ultimoRoubo);
  assert.deepEqual(a.ultimoRoubo,g.ultimoRoubo);assert.deepEqual(b.ultimoRoubo,g.ultimoRoubo);
  a.jogadores[0].recursos.flora=99;
  assert.equal(g.jogadores[0].recursos.flora,6);
  assert(!JSON.stringify(c).includes('"contrabando"'));
});

test('resposta e descarte fora da vez ficam vinculados ao assento autenticado', () => {
  let g=iniciar();g.fase='acoes';
  g.jogadores[0].recursos.flora=1;g.jogadores[1].recursos.cereal=2;
  g=jogar(g,0,'proporTroca',{flora:1},{cereal:1});
  assert.deepEqual(g.proposta.respostas,[null,null]);
  assert.throws(()=>jogar(g,0,'responderTroca',true));
  assert.throws(()=>jogar(g,1,'responderTroca',0,true));
  g=jogar(g,1,'responderTroca',true);
  assert.throws(()=>jogar(g,1,'fecharTroca',1));
  g=jogar(g,0,'fecharTroca',1);
  assert.equal(g.jogadores[0].recursos.cereal,1);
  assert.equal(g.jogadores[1].recursos.flora,1);
  g.fase='descartar';g.descartes={1:1};
  assert.throws(()=>jogar(g,0,'descartar',{cereal:1}));
  assert.throws(()=>jogar(g,1,'descartar',0,{cereal:1}));
  g=jogar(g,1,'descartar',{cereal:1});
  assert.equal(g.jogadores[1].recursos.cereal,0);
  assert.equal(g.fase,'anomalia');
});

test('pedido que um rival não consegue pagar aguarda resposta e não revela sua mão', () => {
  let g=iniciar();g.fase='acoes';g.jogadores[0].recursos.flora=1;
  g=jogar(g,0,'proporTroca',{flora:1},{ouro:3});
  assert.deepEqual(visao(g,0).proposta.respostas,[null,null]);
  assert.throws(()=>jogar(g,1,'responderTroca',true));
  g=jogar(g,1,'responderTroca',false);
  assert.deepEqual(g.proposta.respostas,[null,false]);
});

test('semente de mapa idêntica admite baralhos e rolagens independentes', t => {
  let seed=true,amostra=0;
  t.mock.method(globalThis.crypto,'getRandomValues',v=>{
    v[0]=seed?64687822:amostra;
    seed=false;return v;
  });
  const a=iniciar();seed=true;amostra=0xffffffff;
  const b=iniciar();
  assert.equal(a.semente,b.semente);
  assert.deepEqual(visao(a,0).setores,visao(b,0).setores);
  assert.notDeepEqual(a.baralho,b.baralho);
  a.fase=b.fase='rolar';amostra=0;
  assert.deepEqual(jogar(a,0,'rolar').dados,[1,1]);
  amostra=0xffffffff;
  assert.deepEqual(jogar(b,0,'rolar').dados,[6,6]);
});
