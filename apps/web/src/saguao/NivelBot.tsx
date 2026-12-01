import { useId } from 'react';
import type { NivelBot as Nivel } from '@vivelas/protocolo';
import { nomeElemento } from '../textos/index.js';
import { textosPreparacao as t } from '../textos/preparacao.js';

export const niveisLocais: readonly Nivel[] = ['facil', 'normal', 'dificil'];
export const niveisOnlinePadrao: readonly Nivel[] = ['facil', 'normal'];
export function NivelBot({
  valor,
  alterar,
  rotulo,
  disponiveis = niveisOnlinePadrao,
  desabilitado = false,
}: {
  valor: Nivel;
  alterar: (nivel: Nivel) => void;
  rotulo: string;
  disponiveis?: readonly Nivel[];
  desabilitado?: boolean;
}) {
  const id = useId();
  const dificil = disponiveis.includes('dificil');
  return (
    <div className="preparacao-nivel">
      <label>
        {rotulo}
        <select
          value={valor}
          disabled={desabilitado}
          aria-describedby={dificil ? undefined : id}
          onChange={(evento) => alterar(evento.target.value as Nivel)}
        >
          {niveisLocais.map((nivel) => (
            <option key={nivel} value={nivel} disabled={!disponiveis.includes(nivel)}>
              {nomeElemento(nivel)}
            </option>
          ))}
        </select>
      </label>
      {!dificil && (
        <p id={id} className="preparacao-ajuda">
          {t.dificilLocal}
        </p>
      )}
    </div>
  );
}
