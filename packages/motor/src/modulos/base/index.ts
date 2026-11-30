/**
 * Compõe os módulos do jogo-base na ordem de resolução definida pelo conjunto clássico.
 * Não possui estado próprio; apenas preserva a sequência de registro dos ganchos.
 */
import type { DefinicoesClassico } from '@vivelas/conteudo';
import type { Modulo } from '../../tipos.js';
import { criarModuloPreparacao } from './preparacao.js';
import { criarModuloProducao } from './producao.js';
import { criarModuloCavalaria } from './cavalaria.js';
import { criarModuloConstrucao } from './construcao.js';
import { criarModuloComercio } from './comercio.js';
import { criarModuloTrocas } from './trocas.js';
import { criarModuloCartas } from './cartas.js';
import { criarModuloTecnologias } from './tecnologias.js';
import { criarModuloPontuacao } from './pontuacao.js';
import { criarModuloEstatisticas } from './estatisticas.js';

export function criarModulosBase(definicoes: DefinicoesClassico): Modulo[] {
  return [
    criarModuloPreparacao(definicoes),
    criarModuloProducao(definicoes),
    criarModuloCavalaria(definicoes),
    criarModuloConstrucao(definicoes),
    criarModuloComercio(definicoes),
    criarModuloTrocas(definicoes),
    criarModuloCartas(definicoes),
    criarModuloTecnologias(definicoes),
    criarModuloPontuacao(definicoes),
    criarModuloEstatisticas(definicoes),
  ];
}
