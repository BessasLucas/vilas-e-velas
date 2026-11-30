import motor from './motor.cjs';

const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const FORMATOS = new Set(['pequeno', 'medio', 'grande']);
const VALIDADE = 30 * 24 * 60 * 60 * 1000;
const MAX_CORPO = 8192;

class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function exigir(condicao, status, mensagem) {
  if (!condicao) throw new ErroHttp(status, mensagem);
}

function responder(dados, status = 200) {
  return Response.json(dados, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }
  });
}

async function lerCorpo(request) {
  exigir(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json',
    415, 'Envie o pedido em JSON.');
  exigir(Number(request.headers.get('content-length') || 0) <= MAX_CORPO, 413, 'Pedido muito grande.');
  exigir(request.body, 400, 'O pedido está vazio.');
  const leitor = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let tamanho = 0;
  let texto = '';
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      tamanho += value.byteLength;
      if (tamanho > MAX_CORPO) {
        await leitor.cancel();
        throw new ErroHttp(413, 'Pedido muito grande.');
      }
      texto += decoder.decode(value, { stream: true });
    }
    const dados = JSON.parse(texto + decoder.decode());
    exigir(dados && typeof dados === 'object' && !Array.isArray(dados), 400, 'O pedido deve ser um objeto JSON.');
    return dados;
  } catch (erro) {
    if (erro instanceof ErroHttp) throw erro;
    throw new ErroHttp(400, 'Pedido JSON inválido.');
  } finally {
    leitor.releaseLock();
  }
}

function validarNome(valor) {
  exigir(typeof valor === 'string', 400, 'Informe o nome do jogador.');
  const nome = valor.normalize('NFC').trim().replace(/ +/g, ' ');
  exigir(nome.length >= 1 && nome.length <= 14 && /^[\p{L}\p{M}\p{N} .'’-]+$/u.test(nome)
    && /[\p{L}\p{N}]/u.test(nome), 400, 'Use um nome de até 14 caracteres.');
  return nome;
}

function hex(bytes) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function assinatura(texto) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto))));
}

async function novoAssento(nome, chaveEntrada) {
  if (chaveEntrada !== undefined) exigir(typeof chaveEntrada === 'string' && /^[a-f0-9]{64}$/i.test(chaveEntrada),
    400, 'Chave de entrada inválida.');
  const token = chaveEntrada === undefined ? hex(crypto.getRandomValues(new Uint8Array(32))) : chaveEntrada.toLowerCase();
  return { token, dados: { nome, credencial: await assinatura(token) } };
}

function convite() {
  return Array.from(crypto.getRandomValues(new Uint8Array(7)), byte => ALFABETO[byte % 32]).join('');
}

async function buscar(db, codigo) {
  const linha = await db.prepare('SELECT codigo, formato, revisao, assentos, estado FROM salas WHERE codigo = ? AND expira > ?')
    .bind(codigo, Date.now()).first();
  exigir(linha, 404, 'Sala não encontrada ou expirada.');
  return { ...linha, assentos: JSON.parse(linha.assentos) };
}

async function autenticar(sala, request) {
  const match = /^Bearer ([a-f0-9]{64})$/i.exec(request.headers.get('authorization') || '');
  exigir(match, 401, 'Entre novamente com a credencial desta sala.');
  const procurada = await assinatura(match[1].toLowerCase());
  const indice = sala.assentos.findIndex(j => j.credencial === procurada);
  exigir(indice !== -1, 401, 'Credencial inválida para esta sala.');
  return indice;
}

function publico(sala, assento, token) {
  const snapshot = {
    codigo: sala.codigo,
    revisao: sala.revisao,
    status: sala.estado === null ? 'aguardando' : 'jogando',
    assento,
    anfitriao: assento === 0,
    jogadores: sala.assentos.map(j => ({ nome: j.nome })),
    formato: sala.formato
  };
  if (sala.estado !== null) snapshot.jogo = motor.visao(JSON.parse(sala.estado), assento);
  if (token) snapshot.token = token;
  return snapshot;
}

async function criar(db, pedido) {
  const nome = validarNome(pedido.nome);
  const formato = pedido.formato ?? 'medio';
  exigir(FORMATOS.has(formato), 400, 'Formato de mapa inválido.');
  const novo = await novoAssento(nome, pedido.chaveEntrada);
  const agora = Date.now();
  // Um lote limitado por criação remove também os recibos de comandos das salas antigas.
  await db.prepare('DELETE FROM salas WHERE codigo IN (SELECT codigo FROM salas WHERE expira <= ? ORDER BY expira LIMIT 16) OR (fundador_hash = ? AND expira <= ?)')
    .bind(agora, novo.dados.credencial, agora).run();
  for (let i = 0; i < 8; i++) {
    const sala = { codigo: convite(), formato, revisao: 1, assentos: [novo.dados], estado: null };
    const inclusao = await db.prepare('INSERT INTO salas(codigo, formato, revisao, assentos, fundador_hash, expira) VALUES (?, ?, 1, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(sala.codigo, formato, JSON.stringify(sala.assentos), novo.dados.credencial, agora + VALIDADE).run();
    if (inclusao.meta.changes) return responder(publico(sala, 0, novo.token), 201);
    const existente = await db.prepare('SELECT codigo FROM salas WHERE fundador_hash = ? AND expira > ?')
      .bind(novo.dados.credencial, agora).first();
    if (existente) return responder(publico(await buscar(db, existente.codigo), 0, novo.token));
  }
  throw new ErroHttp(503, 'Não foi possível gerar o convite. Tente novamente.');
}

const conflito = () => new ErroHttp(409, 'A sala mudou. Atualize a partida e tente novamente.');

async function entrar(db, codigo, pedido) {
  const nome = validarNome(pedido.nome);
  const novo = await novoAssento(nome, pedido.chaveEntrada);
  // As entradas podem chegar juntas. Apenas uma grava a mesma revisão.
  for (let i = 0; i < 4; i++) {
    const sala = await buscar(db, codigo);
    const reservado = sala.assentos.findIndex(j => j.credencial === novo.dados.credencial);
    if (reservado !== -1) return responder(publico(sala, reservado, novo.token));
    exigir(sala.estado === null, 409, 'Esta partida já começou.');
    exigir(sala.assentos.length < 4, 409, 'Esta sala já está cheia.');
    exigir(!sala.assentos.some(j => j.nome.toLocaleLowerCase('pt-BR') === nome.toLocaleLowerCase('pt-BR')),
      409, 'Esse nome já está nesta sala.');
    const assento = sala.assentos.length;
    sala.assentos.push(novo.dados);
    const agora = Date.now();
    const resultado = await db.prepare('UPDATE salas SET assentos = ?, revisao = revisao + 1, expira = ? WHERE codigo = ? AND revisao = ? AND estado IS NULL AND expira > ?')
      .bind(JSON.stringify(sala.assentos), agora + VALIDADE, codigo, sala.revisao, agora).run();
    if (resultado.meta.changes) {
      sala.revisao++;
      return responder(publico(sala, assento, novo.token), 201);
    }
  }
  throw conflito();
}

function validarRevisao(pedido) {
  exigir(Number.isSafeInteger(pedido.revisao) && pedido.revisao > 0, 400, 'Revisão inválida.');
}

async function iniciar(db, sala, assento, pedido) {
  exigir(assento === 0, 403, 'Somente o anfitrião pode iniciar.');
  validarRevisao(pedido);
  if (pedido.revisao !== sala.revisao) throw conflito();
  exigir(sala.estado === null, 409, 'A partida já começou.');
  exigir(sala.assentos.length >= 2, 409, 'Aguarde pelo menos mais um jogador.');
  const participantes = sala.assentos.map(j => ({ nome: j.nome }));
  const estado = JSON.stringify(motor.criarPartida(participantes, sala.formato));
  const agora = Date.now();
  const resultado = await db.prepare('UPDATE salas SET estado = ?, revisao = revisao + 1, expira = ? WHERE codigo = ? AND revisao = ? AND estado IS NULL AND expira > ?')
    .bind(estado, agora + VALIDADE, sala.codigo, sala.revisao, agora).run();
  if (!resultado.meta.changes) throw conflito();
  return responder(publico({ ...sala, estado, revisao: sala.revisao + 1 }, assento));
}

// A ordem das chaves de uma escolha de recursos não distingue duas ações iguais.
function ordenar(valor, nivel = 0) {
  exigir(nivel <= 12, 400, 'Ação muito complexa.');
  if (Array.isArray(valor)) return valor.map(item => ordenar(item, nivel + 1));
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.keys(valor).sort().map(chave => [chave, ordenar(valor[chave], nivel + 1)]));
  }
  return valor;
}

async function recibo(db, sala, assento, id, marca) {
  const registro = await db.prepare('SELECT assinatura FROM comandos WHERE codigo = ? AND assento = ? AND id = ?')
    .bind(sala.codigo, assento, id).first();
  if (!registro) return null;
  exigir(registro.assinatura === marca, 409, 'Esta identificação de comando já foi usada para outra ação.');
  return responder(publico(await buscar(db, sala.codigo), assento));
}

async function agir(db, sala, assento, pedido) {
  validarRevisao(pedido);
  const { id, acao } = pedido;
  exigir(typeof id === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(id), 400, 'Identificação de comando inválida.');
  exigir(acao && typeof acao.tipo === 'string' && /^[a-zA-Z][a-zA-Z0-9_]{0,47}$/.test(acao.tipo)
    && Array.isArray(acao.args) && acao.args.length <= 16, 400, 'Ação inválida.');
  const comando = { tipo: acao.tipo, args: acao.args };
  const marca = await assinatura(JSON.stringify(ordenar(comando)));
  const anterior = await recibo(db, sala, assento, id, marca);
  if (anterior) return anterior;
  if (sala.revisao !== pedido.revisao) throw conflito();
  exigir(sala.estado !== null, 409, 'A partida ainda não começou.');
  const existente = JSON.parse(sala.estado);
  let novo;
  try {
    novo = motor.aplicarAcao(existente, assento, comando);
  } catch (erro) {
    throw new ErroHttp(422, erro.message || 'Esta ação não é permitida.');
  }
  const estado = JSON.stringify(novo);
  const agora = Date.now();
  const proxima = sala.revisao + 1;
  // D1 confirma as duas instruções numa única transação. Um recibo só nasce
  // para a revisão vigente, e apenas o recibo vencedor autoriza o novo estado.
  const [, atualizacao] = await db.batch([
    db.prepare(`INSERT INTO comandos(codigo, assento, id, assinatura, revisao)
      SELECT codigo, ?, ?, ?, revisao + 1 FROM salas WHERE codigo = ? AND revisao = ? AND expira > ?
      ON CONFLICT DO NOTHING`).bind(assento, id, marca, sala.codigo, sala.revisao, agora),
    db.prepare(`UPDATE salas SET estado = ?, revisao = revisao + 1, expira = ?
      WHERE codigo = ? AND revisao = ? AND expira > ?
      AND EXISTS (SELECT 1 FROM comandos WHERE codigo = salas.codigo AND revisao = ? AND assento = ? AND id = ? AND assinatura = ? )`)
      .bind(estado, agora + VALIDADE, sala.codigo, sala.revisao, agora, proxima, assento, id, marca)
  ]);
  if (atualizacao.meta.changes) return responder(publico({ ...sala, estado, revisao: proxima }, assento));
  const confirmado = await recibo(db, sala, assento, id, marca);
  if (confirmado) return confirmado;
  throw conflito();
}

async function rotear(request, db) {
  const url = new URL(request.url);
  const caminho = url.pathname.replace(/\/$/, '');
  if (caminho === '/api/salas') {
    exigir(request.method === 'POST', 405, 'Método inválido.');
    return criar(db, await lerCorpo(request));
  }
  const rota = /^\/api\/salas\/([A-Z2-9]{7})(?:\/(entrar|iniciar|acao))?$/i.exec(caminho);
  exigir(rota, 404, 'Rota não encontrada.');
  const codigo = rota[1].toUpperCase();
  const operacao = rota[2]?.toLowerCase();
  exigir(request.method === (operacao ? 'POST' : 'GET'), 405, 'Método inválido.');
  if (operacao === 'entrar') return entrar(db, codigo, await lerCorpo(request));
  const sala = await buscar(db, codigo);
  const assento = await autenticar(sala, request);
  if (!operacao) {
    if (url.searchParams.get('desde') === String(sala.revisao)) {
      return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
    }
    return responder(publico(sala, assento));
  }
  const pedido = await lerCorpo(request);
  if (operacao === 'iniciar') return iniciar(db, sala, assento, pedido);
  return agir(db, sala, assento, pedido);
}

export async function atender(request, db) {
  try {
    return await rotear(request, db);
  } catch (erro) {
    if (erro instanceof ErroHttp) return responder({ erro: erro.message }, erro.status);
    console.error('Erro interno da API de salas:', erro.name);
    return responder({ erro: 'Não foi possível acessar a sala. Tente novamente.' }, 500);
  }
}
