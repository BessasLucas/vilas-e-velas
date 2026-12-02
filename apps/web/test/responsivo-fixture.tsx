import { aplicar } from '@vivelas/motor';
import type { Evento, Estado } from '@vivelas/motor';
import { createRoot } from 'react-dom/client';
import { criarArmazem } from '../src/armazem';
import { Mesa } from '../src/mesa/Mesa';
import type { EstadoConexao, Receber } from '../src/transporte/tipos';
import { criarCenario, mensagemCenario } from './cenarios';
import type { BemVindo } from './cenarios';

const cenario = criarCenario('acoes');
let jogo = cenario.estado;
let assento = cenario.assento;
let sequencia = 0;
let receber: Receber;
let conexao: (estado: EstadoConexao) => void;

function rolarParaAcoes(estado: Estado) {
  for (let semente = 0; semente < 32; semente++) {
    const candidato = structuredClone(estado);
    candidato.fase = 'rolar';
    candidato.rng.estado = semente;
    const resultado = aplicar(candidato, { tipo: 'rolar', jogador: assento });
    if (resultado.ok && resultado.estado.fase === 'acoes') return resultado;
  }
  throw new Error('A bancada responsiva precisa de uma rolagem do Bando sem pendência.');
}
const rolagem = rolarParaAcoes(jogo);
jogo = rolagem.estado;
jogo.jogadores[0]!.recursos = { pedra: 1, barro: 1, madeira: 0, ovelha: 0, feno: 0, ouro: 4 };
jogo.jogadores[0]!.cartas = [
  { tipo: 'pepita', turno: jogo.turno - 1 },
  { tipo: 'pepita', turno: jogo.turno },
  {
    tipo: 'ventoForte',
    turno: new URLSearchParams(location.search).has('vento') ? jogo.turno - 1 : jogo.turno,
  },
  { tipo: 'reliquia', turno: jogo.turno - 1 },
  { tipo: 'safraExtra', turno: jogo.turno - 1 },
];
jogo.jogadores[1]!.cartas = [{ tipo: 'pedagio', turno: jogo.turno - 1 }];

function fotografia(eventos: Evento[] = []): BemVindo {
  const mensagem = mensagemCenario(jogo, assento, eventos);
  mensagem.sala.assentos[0]!.nome = 'Mariana dos Ventos do Arquipélago';
  return mensagem;
}

function publicar(eventos: Evento[] = [], id?: string) {
  const mensagem = fotografia(eventos);
  receber({
    v: 1,
    tipo: 'avanco',
    ...(id === undefined ? {} : { id }),
    n: mensagem.n,
    eventos: mensagem.eventos,
    visao: mensagem.visao!,
    acoes: mensagem.acoes,
    prazos: mensagem.prazos,
  });
}

const armazem = criarArmazem({
  conectar() {
    conexao('conectado');
    receber(fotografia([...cenario.eventos, ...rolagem.eventos]));
  },
  enviar(comando) {
    const id = `responsivo-${++sequencia}`;
    const resultado = aplicar(jogo, comando);
    queueMicrotask(() => {
      if (!resultado.ok) {
        receber({ v: 1, tipo: 'recusa', id, erro: resultado.erro });
        return;
      }
      jogo = resultado.estado;
      publicar(resultado.eventos, id);
    });
    return id;
  },
  desistir() {},
  enviarSala() {},
  aoReceber(ouvinte) {
    receber = ouvinte;
    return () => {};
  },
  aoConexao(ouvinte) {
    conexao = ouvinte;
    return () => {};
  },
  fechar() {},
});
armazem.conectar();

export const bancadaResponsiva = {
  reordenarPepitas() {
    const mao = jogo.jogadores[0]!.cartas;
    const primeira = mao.shift()!;
    // Mantém a cópia recém-comprada na frente da cópia hoje elegível.
    mao.push(primeira, { tipo: 'pepita', turno: jogo.turno });
    publicar();
  },
  atualizarOuro(ouro: number) {
    jogo.jogadores[0]!.recursos.ouro = ouro;
    publicar();
  },
  trocarAssento() {
    assento = 1;
    receber(fotografia());
  },
  lerVisao() {
    return armazem.getSnapshot().visao;
  },
};

declare global {
  interface Window {
    bancadaResponsiva: typeof bancadaResponsiva;
  }
}

window.bancadaResponsiva = bancadaResponsiva;
createRoot(document.getElementById('root')!).render(
  <Mesa armazem={armazem} aoSair={() => location.assign('/')} />,
);
