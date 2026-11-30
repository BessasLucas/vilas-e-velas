/**
 * Valida a representação compacta antes de reconstruir referências geométricas.
 * Não altera o estado e só devolve uma geografia quando todas as relações são coerentes.
 */
import {
  recursosBasicos,
  recursoPorTerreno,
  resolverMapa,
  resolverEstiloMapa,
} from '@vivelas/conteudo';
import { restaurarGeografia } from './geografia.js';
import type { Geografia, GeografiaCompacta } from './geografia.js';
import { conhecido, exigir, inteiro, registro, texto } from './migracoes-validadores.js';
import type { Registro } from './migracoes-validadores.js';
import { planoDoMapa } from './geografia-estilos.js';

/** Confere o formato compacto antes de reconstruir qualquer referência geométrica. */
export function validarGeografia(valor: unknown, mapa: Registro, versao: number): Geografia {
  const compacta = registro(valor);
  exigir(texto(mapa.id) && compacta.formato === mapa.id);
  const estilo = versao === 1 ? 'marAberto' : compacta.estilo;
  exigir(texto(estilo));
  const definicao = resolverMapa({ id: mapa.id });
  const formato = planoDoMapa(definicao, resolverEstiloMapa(estilo));
  const coordenadas = new Set<string>();
  exigir(Array.isArray(compacta.terrenos) && compacta.terrenos.length > 0);
  for (const terreno of compacta.terrenos) {
    exigir(Array.isArray(terreno) && terreno.length === 5);
    const [q, r, ilha, tipo, numero] = terreno;
    exigir(Number.isSafeInteger(q) && Number.isSafeInteger(r));
    exigir(Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= formato.raio);
    exigir(
      inteiro(ilha) &&
        ilha < formato.ilhas + formato.ilhotas &&
        conhecido(tipo, Object.keys(recursoPorTerreno)),
    );
    exigir(
      tipo === 'deserto'
        ? numero === null
        : inteiro(numero) && formato.sequenciaNumeros.includes(numero),
    );
    const chave = `${q},${r}`;
    exigir(!coordenadas.has(chave));
    coordenadas.add(chave);
  }
  exigir(Array.isArray(compacta.entrepostos));
  const semEntrepostos = restaurarGeografia(
    {
      formato: mapa.id,
      estilo: resolverEstiloMapa(estilo).id,
      terrenos: compacta.terrenos as GeografiaCompacta['terrenos'],
      entrepostos: [],
    },
    definicao,
  );
  const usados = new Set<string>();
  for (const entreposto of compacta.entrepostos) {
    exigir(Array.isArray(entreposto) && entreposto.length === 3);
    const [recurso, a, b] = entreposto;
    exigir(conhecido(recurso, recursosBasicos) && texto(a) && texto(b));
    const chave = [a, b].sort().join('|');
    exigir(Object.hasOwn(semEntrepostos.arestas, chave));
    const aresta = semEntrepostos.arestas[chave]!;
    exigir(aresta.terras === 1 && aresta.mar !== null && !usados.has(a) && !usados.has(b));
    usados.add(a);
    usados.add(b);
  }
  return restaurarGeografia({ ...compacta, estilo } as unknown as GeografiaCompacta, definicao);
}
