import {
  acoesLegais,
  aplicar,
  criarPartida,
  eventosVisiveis,
  pendencias,
  visao,
} from '@vivelas/motor';
import type { Comando, Estado, Evento, Json } from '@vivelas/motor';
import { BRASOES_ASSENTOS, CORES_ASSENTOS, classicoV1 } from '@vivelas/conteudo';
import { CONFIG_SALA_PADRAO, separarVisao } from '@vivelas/protocolo';
import type { AcaoSala, MensagemServidor, SalaPublica } from '@vivelas/protocolo';
import type { EstadoConexao, Receber, Transporte } from '../src/transporte/tipos';

export const nomesCenarios = [
  'fundacao',
  'acoes',
  'escolhaLugar',
  'descarte',
  'cavalaria',
  'vitima',
  'recurso',
  'safra',
  'troca',
  'negociacaoRecusada',
  'negociacaoAceita',
  'negociarRecusas',
  'negociarAceite',
  'fim',
  'espera',
] as const;
export type NomeCenario = (typeof nomesCenarios)[number];
export type BemVindo = Extract<MensagemServidor, { tipo: 'bemVindo' }>;
export interface Cenario {
  estado: Estado;
  assento: number;
  mensagem: BemVindo;
  eventos: Evento[];
}
const nomes = ['Ana', 'Bento', 'Clara'];
const usuario = '01K00000000000000000000000';
const idSala = '01K00000000000000000000001';

function partida(semente = 29): Estado {
  return criarPartida(
    {
      regras: { id: 'classico', versao: 1, modulos: ['bando', 'contratos'] },
      mapa: { id: 'pequeno' },
      jogadores: [{ id: 0 }, { id: 1, bot: true }, { id: 2, bot: true }],
    },
    { mapa: 17, jogo: semente },
  );
}

function executar(estado: Estado, comando: Comando, eventos: Evento[]): Estado {
  const resultado = aplicar(estado, comando);
  if (!resultado.ok) throw new Error(`${comando.tipo}: ${resultado.erro.codigo}`);
  eventos.push(...resultado.eventos);
  return resultado.estado;
}

function preparada(eventos: Evento[]): Estado {
  let estado = partida();
  while (estado.fase === 'preparacao') {
    const acao = acoesLegais(estado, estado.atual).find((a) => a.tipo !== 'padrao')!;
    const parametros = Object.fromEntries(
      Object.entries(acao.alvos ?? {}).map(([nome, valores]) => [nome, valores[0]!]),
    );
    estado = executar(estado, { jogador: estado.atual, tipo: acao.tipo, ...parametros }, eventos);
  }
  // Recursos e cartas compõem a bancada de teste; nenhum caminho de produção os recebe.
  estado.fase = 'acoes';
  estado.atual = 0;
  estado.turno = 6;
  for (const jogador of estado.jogadores) {
    jogador.recursos = { pedra: 6, barro: 4, feno: 5, madeira: 6, ovelha: 4, ouro: 3 };
  }
  estado.jogadores[0]!.cartas = [
    { tipo: 'safraExtra', turno: 0 },
    { tipo: 'ventoForte', turno: 0 },
    { tipo: 'pedagio', turno: 0 },
    { tipo: 'pepita', turno: 0 },
    { tipo: 'mutirao', turno: 0 },
    { tipo: 'reliquia', turno: 0 },
  ];
  return estado;
}

function rolarPara(estado: Estado, fase: 'descartar' | 'escolher', eventos: Evento[]): Estado {
  for (let semente = 0; semente < 1000; semente++) {
    const candidato = structuredClone(estado);
    candidato.fase = 'rolar';
    candidato.rng = partida(semente).rng;
    const resultado = aplicar(candidato, { jogador: candidato.atual, tipo: 'rolar' });
    if (resultado.ok && resultado.estado.fase === fase) {
      eventos.push(...resultado.eventos);
      return resultado.estado;
    }
  }
  throw new Error(`Cenário não encontrado: ${fase}`);
}

function sala(estado: Estado, espera = false): SalaPublica {
  return {
    id: idSala,
    codigo: 'ABCD234',
    estado: espera ? 'sala' : estado.fase === 'fim' ? 'encerrada' : 'em_jogo',
    anfitriao: usuario,
    niveisBotDisponiveis: ['facil', 'normal'],
    config: {
      ...CONFIG_SALA_PADRAO,
      regras: estado.regras,
      mapa: { ...estado.mapa, opcoes: { ...estado.mapa.opcoes, sementeMapa: estado.sementeMapa } },
      vagas: 3,
    },
    assentos: nomes.map((nome, assento) => ({
      assento,
      usuario: assento === 0 ? usuario : null,
      nome,
      cor: CORES_ASSENTOS[assento]!,
      brasao: BRASOES_ASSENTOS[assento]!,
      bot: assento > 0,
      desistiu: false,
      faltas: 0,
    })),
    pausada: false,
  };
}

export function mensagemCenario(
  estado: Estado,
  assento: number,
  eventos: Evento[] = [],
  espera = false,
): BemVindo {
  const completa = visao(estado, assento);
  const { geografia, visao: dinamica } = separarVisao(completa);
  return {
    v: 1,
    tipo: 'bemVindo',
    assento,
    sala: sala(estado, espera),
    geografia: espera ? null : geografia,
    visao: espera ? null : dinamica,
    acoes: espera ? [] : acoesLegais(estado, assento),
    prazos: espera
      ? []
      : pendencias(estado).map((pendencia) => ({
          ...pendencia,
          venceEm: Date.now() + 90_000,
        })),
    n: estado.proximoEvento - 1,
    eventos: eventosVisiveis(eventos, assento),
  };
}

export function criarCenario(nome: NomeCenario): Cenario {
  const eventos: Evento[] = [];
  let estado = nome === 'fundacao' || nome === 'espera' ? partida() : preparada(eventos);
  const assento = 0;
  if (nome === 'descarte' || nome === 'cavalaria' || nome === 'vitima') {
    estado = rolarPara(estado, 'descartar', eventos);
    if (nome !== 'descarte') {
      while (estado.fase === 'descartar') {
        const pendencia = pendencias(estado)[0]!;
        estado = executar(estado, { jogador: pendencia.jogador, tipo: 'padrao' }, eventos);
      }
    }
    if (nome === 'vitima') {
      const terreno = visao(estado, assento).geografia.terrenos.find(
        (t) => t.id !== estado.modulos.cavalaria.terreno,
      )!;
      estado.construcoes[terreno.vertices[0]!] = { dono: 1, nivel: 1 };
      estado.construcoes[terreno.vertices[3]!] = { dono: 2, nivel: 1 };
      estado = executar(
        estado,
        { jogador: 0, tipo: 'moverCavalaria', terreno: terreno.id },
        eventos,
      );
    }
  }
  if (nome === 'recurso') {
    estado.jogadores[0]!.tecnologias.push('batedores');
    estado = rolarPara(estado, 'escolher', eventos);
  }
  if (nome === 'safra') {
    estado = executar(estado, { jogador: 0, tipo: 'jogarCarta', carta: 0 }, eventos);
  }
  if (nome === 'troca') {
    estado.atual = 1;
    estado = executar(
      estado,
      { jogador: 1, tipo: 'proporTroca', oferta: { madeira: 2 }, pedido: { pedra: 1 } },
      eventos,
    );
  }
  if (nome === 'negociacaoRecusada' || nome === 'negociacaoAceita') {
    estado = executar(
      estado,
      { jogador: 0, tipo: 'proporTroca', oferta: { madeira: 2 }, pedido: { pedra: 1 } },
      eventos,
    );
    for (const jogador of [1, 2])
      estado = executar(
        estado,
        { jogador, tipo: 'responderTroca', aceita: nome === 'negociacaoAceita' && jogador === 1 },
        eventos,
      );
  }
  if (nome === 'fim') {
    estado.turno = 45;
    estado.modulos.estatisticas.historicoPontos = [
      [2, 2, 2],
      [3, 2, 2],
      [4, 3, 3],
      [6, 4, 3],
      [8, 5, 4],
    ];
    estado.modulos.contratos!.jogadores[0]!.pontos = classicoV1.definicoes.base.pontos.vitoria;
    estado = executar(estado, { jogador: 0, tipo: 'comprarCarta' }, eventos);
  }
  if (nome === 'acoes' || nome === 'fim')
    estado.modulos.estatisticas.rolagens = [1, 2, 3, 4, 5, 8, 6, 4, 3, 2, 1];
  return {
    estado,
    assento,
    eventos,
    mensagem: mensagemCenario(estado, assento, eventos, nome === 'espera'),
  };
}

/** Transporte restrito à página de teste; todas as decisões continuam validadas pelo motor. */
export class TransporteCenario implements Transporte {
  private cenario: Cenario;
  private ouvintes = new Set<Receber>();
  private conexoes = new Set<(estado: EstadoConexao) => void>();
  private sequencia = 0;
  constructor(private nome: NomeCenario) {
    this.cenario = criarCenario(nome);
  }
  conectar(): void {
    this.conexoes.forEach((ouvinte) => ouvinte('conectado'));
    this.publicar(this.cenario.mensagem);
    this.publicar({
      v: 1,
      tipo: 'presenca',
      assentos: nomes.map((_, assento) => ({
        assento,
        conectado: assento === 0,
        bot: assento > 0,
      })),
    });
  }
  trocarCenario(nome: NomeCenario): void {
    this.nome = nome;
    this.cenario = criarCenario(nome);
    // Uma nova fotografia de fase permite testar a interrupção de uma escolha anterior.
    this.publicar(this.cenario.mensagem);
  }
  enviar(comando: Comando): string {
    const id = `cenario-${++this.sequencia}`;
    const resultado = aplicar(this.cenario.estado, comando);
    queueMicrotask(() => {
      if (!resultado.ok) {
        this.publicar({ v: 1, tipo: 'recusa', id, erro: resultado.erro });
        return;
      }
      this.cenario.estado = resultado.estado;
      const mensagem = mensagemCenario(resultado.estado, this.cenario.assento, resultado.eventos);
      this.publicar({
        v: 1,
        tipo: 'avanco',
        id,
        n: mensagem.n,
        eventos: mensagem.eventos,
        visao: mensagem.visao!,
        acoes: mensagem.acoes,
        prazos: mensagem.prazos,
      });
      // Rivais determinísticos exclusivos desta bancada: a proposta e cada resposta
      // atravessam aplicar; o roteiro continua enviando a proposta pelos controles.
      if (
        comando.tipo === 'proporTroca' &&
        (this.nome === 'negociarRecusas' || this.nome === 'negociarAceite')
      ) {
        for (const jogador of [1, 2]) {
          const respostas: Evento[] = [];
          this.cenario.estado = executar(
            this.cenario.estado,
            {
              jogador,
              tipo: 'responderTroca',
              aceita: this.nome === 'negociarAceite' && jogador === 1,
            },
            respostas,
          );
          const resposta = mensagemCenario(this.cenario.estado, this.cenario.assento, respostas);
          this.publicar({
            v: 1,
            tipo: 'avanco',
            n: resposta.n,
            eventos: resposta.eventos,
            visao: resposta.visao!,
            acoes: resposta.acoes,
            prazos: resposta.prazos,
          });
        }
      }
    });
    return id;
  }
  enviarSala(acao: AcaoSala): void {
    if (acao.acao === 'iniciar') this.trocarCenario('fundacao');
  }
  desistir(): void {}
  aoReceber(receber: Receber): () => void {
    this.ouvintes.add(receber);
    return () => this.ouvintes.delete(receber);
  }
  aoConexao(receber: (estado: EstadoConexao) => void): () => void {
    this.conexoes.add(receber);
    return () => this.conexoes.delete(receber);
  }
  fechar(): void {
    this.ouvintes.clear();
    this.conexoes.clear();
  }
  private publicar(mensagem: MensagemServidor): void {
    this.ouvintes.forEach((ouvinte) => ouvinte(mensagem));
  }
}

/** Preenche exclusivamente parâmetros enumerados; a UI pode usar o mesmo cenário para confirmar no mapa. */
export function primeiroComando(cenario: Cenario, tipo: string): Comando {
  const acao = cenario.mensagem.acoes.find((a) => a.tipo === tipo);
  if (!acao) throw new Error(`Ação ausente no cenário: ${tipo}`);
  const parametros: Record<string, Json> = Object.fromEntries(
    Object.entries(acao.alvos ?? {}).map(([chave, valores]) => [chave, valores[0]!]),
  );
  return { jogador: cenario.assento, tipo, ...parametros };
}
