import { VERSAO_PROTOCOLO } from '@vivelas/protocolo';
import type { RespostaCriarSala, RespostaHistorico } from '@vivelas/protocolo';
import { Cliente } from '../test/cliente.js';
import { escolherJogada, sorteador } from '../test/jogadas.js';

const endereco =
  process.argv.find((a) => a.startsWith('--url='))?.slice(6) ?? 'http://localhost:8787';
const quantidade = Number(
  process.argv.find((a) => a.startsWith('--jogadores='))?.split('=')[1] ?? 2,
);
const intervalo = Number(
  process.argv.find((a) => a.startsWith('--intervalo='))?.split('=')[1] ?? 60,
);
if (!Number.isInteger(quantidade) || quantidade < 2 || quantidade > 4)
  throw new Error('Use --jogadores=2, 3 ou 4.');
const sorteio = sorteador();
const inicio = Date.now();
const prefixo = `fumaca-${inicio}`;
const clientes: Cliente[] = [];
async function pedir<T>(
  caminho: string,
  usuario: string,
  metodo = 'GET',
  corpo?: unknown,
): Promise<T> {
  const resposta = await fetch(new URL(caminho, endereco), {
    method: metodo,
    headers: { 'X-Dev-Usuario': usuario, 'Content-Type': 'application/json' },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}: ${await resposta.text()}`);
  return resposta.json() as Promise<T>;
}
try {
  const sala = await pedir<RespostaCriarSala>('/api/partidas', `${prefixo}-0`, 'POST', {
    vagas: quantidade,
    mapa: { id: 'pequeno' },
    regras: { id: 'classico', versao: 1, modulos: [] },
  });
  await pedir(`/api/partidas/${sala.codigo}`, `${prefixo}-1`);
  for (let i = 0; i < quantidade; i++) {
    const usuario = `${prefixo}-${i}`;
    await pedir('/api/eu', usuario, 'PATCH', { nome: `Fumaca ${i + 1}` });
    const url = new URL(`/api/partidas/${sala.id}/ws`, endereco);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.searchParams.set('dev_usuario', usuario);
    const socket = new WebSocket(url);
    const cliente = new Cliente(socket);
    clientes.push(cliente);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('open', () => resolve(), { once: true });
      socket.addEventListener('error', () => reject(new Error('webSocketFalhou')), { once: true });
    });
    const boasVindas = await cliente.sincronizar();
    if (boasVindas.assento === null) {
      cliente.enviar({ v: VERSAO_PROTOCOLO, tipo: 'sala', acao: 'entrar' });
      await cliente.receber('bemVindo', (m) => m.assento !== null);
    }
  }
  clientes[0]!.enviar({ v: VERSAO_PROTOCOLO, tipo: 'sala', acao: 'iniciar' });
  await Promise.all(clientes.map((c) => c.receber('bemVindo', (m) => m.visao !== null)));
  let comandos = 0;
  while (clientes[0]!.visao!.fase !== 'fim' && comandos < 12_000) {
    const disponiveis = clientes.filter((c) =>
      c.acoes.some((a) => a.pagavel !== false && !a.motivo),
    );
    if (!disponiveis.length) throw new Error('partidaSemAcao');
    const ator = disponiveis[Math.floor(sorteio() * disponiveis.length)]!;
    const comando = escolherJogada(
      { ...ator.visao!, geografia: ator.geografia! },
      ator.assento!,
      ator.acoes,
      sorteio,
    );
    const anterior = ator.n;
    await new Promise((resolve) => setTimeout(resolve, intervalo));
    ator.enviar({ v: VERSAO_PROTOCOLO, tipo: 'comando', id: `fumaca-${comandos}`, comando });
    await Promise.all(clientes.map((c) => c.receber('avanco', (m) => m.n > anterior)));
    comandos++;
    if (comandos % 500 === 0) console.log(JSON.stringify({ comandos, turno: ator.visao!.turno }));
  }
  if (clientes[0]!.visao!.fase !== 'fim') throw new Error('limiteDeComandosSemVitoria');
  const fim = await clientes[0]!.receber('fim');
  let historicoConfirmado = false;
  for (let tentativa = 0; tentativa < 20 && !historicoConfirmado; tentativa++) {
    const historico = await pedir<RespostaHistorico>('/api/historico', `${prefixo}-0`);
    historicoConfirmado = historico.partidas.some(
      (p) => p.id === sala.id && p.estado === 'encerrada',
    );
    if (!historicoConfirmado) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!historicoConfirmado) throw new Error('partidaAusenteNoHistorico');
  const mediana = (valores: number[]) =>
    [...valores].sort((a, b) => a - b)[Math.floor(valores.length / 2)] ?? 0;
  const bemVindo = clientes.flatMap((c) => c.tamanhos.bemVindo).filter((n) => n > 5_000);
  const avanco = clientes.flatMap((c) => c.tamanhos.avanco);
  console.log(
    JSON.stringify(
      {
        partida: sala.id,
        codigo: sala.codigo,
        jogadores: quantidade,
        comandos,
        turnos: clientes[0]!.visao!.turno,
        eventos: clientes[0]!.n + 1,
        duracaoMs: Date.now() - inicio,
        resultado: fim.resultado,
        bytesMedianos: { bemVindo: mediana(bemVindo), avanco: mediana(avanco) },
        historicoConfirmado,
      },
      null,
      2,
    ),
  );
} finally {
  for (const cliente of clientes) cliente.fechar();
}
