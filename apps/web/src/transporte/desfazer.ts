import type { Comando, Estado, Evento } from '@vivelas/motor';

const construcoes = new Set([
  'construirCasa',
  'evoluir',
  'fortificar',
  'construirLigacao',
  'recrutar',
]);
// Lista fechada: uma expansão que acrescente revelações deve ser revisada antes de permitir desfazer.
const fatosSemSegredo = new Set([
  'casaFundada',
  'cabecoteErguido',
  'bastiaoErguido',
  'ligacaoConstruida',
  'sentinelaRecrutada',
  'tituloRedeAlterado',
]);

/** Política do transporte local, sem modificar a legalidade dos comandos do motor. */
export function construcaoDesfazivel(
  antes: Estado,
  depois: Estado,
  comando: Comando,
  eventos: Evento[],
): boolean {
  return (
    comando.jogador === 0 &&
    construcoes.has(comando.tipo) &&
    antes.fase === 'acoes' &&
    depois.fase === 'acoes' &&
    antes.atual === depois.atual &&
    antes.turno === depois.turno &&
    JSON.stringify(antes.rng) === JSON.stringify(depois.rng) &&
    JSON.stringify(antes.modulos.cartas) === JSON.stringify(depois.modulos.cartas) &&
    JSON.stringify(antes.jogadores.map((j) => j.cartas)) ===
      JSON.stringify(depois.jogadores.map((j) => j.cartas)) &&
    eventos.length > 0 &&
    eventos.every((evento) => evento.visivel === 'todos' && fatosSemSegredo.has(evento.tipo))
  );
}
