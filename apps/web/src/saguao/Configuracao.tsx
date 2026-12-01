import type { EstiloMapa } from '@vivelas/conteudo';
import type { NivelBot as Nivel } from '@vivelas/protocolo';
import { PreviaMapa } from './PreviaMapa.js';
import { NivelBot, niveisLocais } from './NivelBot.js';
import { sortearSementeMapa } from './codigo-mapa.js';
import { textosPreparacao as t } from '../textos/preparacao.js';
import { nomesBots, nomeElemento, textos } from '../textos/index.js';

export interface PreferenciasSala {
  mapa: string;
  estilo: EstiloMapa | 'sorteado';
  sementeMapa: number;
  nivelBot: Nivel;
  niveisBots: Partial<Record<number, Nivel>>;
  modulos: string[];
  vagas: number;
  decisaoMs: number;
  preencherBots: boolean;
}
export const preferenciasIniciais: PreferenciasSala = {
  mapa: 'pequeno',
  estilo: 'sorteado',
  sementeMapa: 0,
  nivelBot: 'normal',
  niveisBots: {},
  modulos: [],
  vagas: 3,
  decisaoMs: 90_000,
  preencherBots: false,
};

export function novasPreferencias(): PreferenciasSala {
  return { ...preferenciasIniciais, sementeMapa: sortearSementeMapa() };
}

export function Configuracao({
  valor,
  alterar,
  local = false,
  mostrarMapa = true,
  niveisDisponiveis,
  aoValidarMapa,
}: {
  valor: PreferenciasSala;
  alterar: (valor: PreferenciasSala) => void;
  local?: boolean;
  mostrarMapa?: boolean;
  niveisDisponiveis?: readonly Nivel[];
  aoValidarMapa?: (valido: boolean) => void;
}) {
  const mudarModulo = (modulo: string) =>
    alterar({
      ...valor,
      modulos: valor.modulos.includes(modulo)
        ? valor.modulos.filter((item) => item !== modulo)
        : [...valor.modulos, modulo],
    });
  return (
    <div className="saguao-configuracao">
      {mostrarMapa && (
        <PreviaMapa
          mapa={valor.mapa}
          estilo={valor.estilo}
          sementeMapa={valor.sementeMapa}
          alterar={(mapa) => alterar({ ...valor, ...mapa })}
          {...(aoValidarMapa ? { aoValidar: aoValidarMapa } : {})}
        />
      )}
      <label>
        {textos.mapa}
        <select
          value={valor.mapa}
          onChange={(evento) => alterar({ ...valor, mapa: evento.target.value })}
        >
          {['pequeno', 'medio', 'grande'].map((mapa) => (
            <option key={mapa} value={mapa}>
              {nomeElemento(mapa)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {textos.jogadores}
        <select
          value={valor.vagas}
          onChange={(evento) => alterar({ ...valor, vagas: Number(evento.target.value) })}
        >
          {[2, 3, 4].map((vagas) => (
            <option key={vagas} value={vagas}>
              {local ? textos.botQuantidade(vagas - 1) : textos.lugares(vagas)}
            </option>
          ))}
        </select>
      </label>
      {local && (
        <fieldset className="preparacao-bots">
          <legend>{textos.presentes}</legend>
          {Array.from({ length: valor.vagas - 1 }, (_, indice) => {
            const assento = indice + 1,
              nome = nomesBots[indice] ?? textos.assento(assento);
            return (
              <NivelBot
                key={assento}
                rotulo={t.nivelBot(nome)}
                valor={valor.niveisBots[assento] ?? 'normal'}
                disponiveis={niveisLocais}
                alterar={(nivel) =>
                  alterar({ ...valor, niveisBots: { ...valor.niveisBots, [assento]: nivel } })
                }
              />
            );
          })}
        </fieldset>
      )}
      {!local && (
        <label>
          {textos.relogio}
          <select
            value={valor.decisaoMs}
            onChange={(evento) => alterar({ ...valor, decisaoMs: Number(evento.target.value) })}
          >
            <option value={45_000}>{textos.rapido}</option>
            <option value={90_000}>{textos.tranquilo}</option>
            <option value={180_000}>{textos.amplo}</option>
          </select>
        </label>
      )}
      <fieldset>
        <legend>{textos.modulos}</legend>
        <button
          type="button"
          className="saguao-modulo"
          aria-pressed={valor.modulos.includes('bando')}
          onClick={() => mudarModulo('bando')}
        >
          <span aria-hidden="true">{valor.modulos.includes('bando') ? '✓' : '+'}</span>
          <span>
            <strong>{textos.bando}</strong>
            <small>{textos.bandoDescricao}</small>
          </span>
        </button>
        <button
          type="button"
          className="saguao-modulo"
          aria-pressed={valor.modulos.includes('contratos')}
          onClick={() => mudarModulo('contratos')}
        >
          <span aria-hidden="true">{valor.modulos.includes('contratos') ? '✓' : '+'}</span>
          <span>
            <strong>{textos.contratos}</strong>
            <small>{textos.contratosDescricao}</small>
          </span>
        </button>
      </fieldset>
      {!local && (
        <>
          <button
            type="button"
            className="saguao-modulo"
            aria-pressed={valor.preencherBots}
            onClick={() => alterar({ ...valor, preencherBots: !valor.preencherBots })}
          >
            <span aria-hidden="true">{valor.preencherBots ? '✓' : '+'}</span>
            <span>{textos.preencherBots}</span>
          </button>
          {valor.preencherBots && (
            <NivelBot
              rotulo={t.nivel}
              valor={valor.nivelBot}
              alterar={(nivelBot) => alterar({ ...valor, nivelBot })}
              {...(niveisDisponiveis ? { disponiveis: niveisDisponiveis } : {})}
            />
          )}
        </>
      )}
    </div>
  );
}
