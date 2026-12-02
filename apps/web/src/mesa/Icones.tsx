const caminhos: Record<string, string> = {
  pedra: 'M-2-8 5-10 10-6 9 1 3 4-3 0Z M-11-1-5-6 2-4 6 1 4 8-5 10-11 5Z',
  barro: 'M-11 1-7-3H11V6L7 9H-11ZM-7-6-3-9H9V-3L5 1H-7Z',
  feno: 'M3-10Q7-7 3-3Q0-5 3-10ZM0-3Q-5-3-5-8Q0-7 0-3ZM2 0Q3-5 9-5Q8 0 2 0ZM-2 2Q-7 3-8-4Q-3-2-2 2ZM0 5Q2 0 7 1Q5 6 0 5Z',
  madeira: 'M0-11 6-3H3L8 2H5L10 7H2V10H-2V7H-10L-5 2H-8L-3-3H-6Z',
  ovelha:
    'M-9 3C-12 1-11-3-8-4C-8-7-4-8-2-6C0-8 3-7 4-6C5-8 8-7 9-5L11-5 10-2V2C10 5 6 6 5 3L3 5V10H0V6C-2 6-4 6-5 5V10H-8V5C-9 5-9 4-9 3Z',
  ouro: 'M-10-3-5-8H5L10-3 0 9Z',
};
const detalhes: Record<string, string> = {
  pedra: 'M-2-8 3-4 10-6M3-4V4 M-11-1-4 2 6 1M-4 2-5 10M-5-6-4-2',
  barro: 'M-11 1H7L11-3M7 1V9M-2 1V9M-7-6H5L9-9M5-6V1M-7 1H5',
  madeira: 'M-3 2 0 0M-2 6 1 3',
  ovelha: 'M5-4 6 2Q7 4 9 2M-7-2Q-7-4-5-4',
  ouro: 'M-10-3H10M-5-8-4-3 0 9 4-3 5-8M-4-3 0-8 4-3',
};
export const coresRecursos: Record<string, string> = {
  pedra: '#B8CAD7',
  barro: '#F28B63',
  feno: '#ECCD76',
  madeira: '#78C698',
  ovelha: '#F6EFE1',
  ouro: '#FFAD24',
};
/** Os mesmos símbolos oficiais aparecem na mão, nos custos e nos medalhões do mapa. */
export function FormaRecurso({ recurso }: { recurso: string }) {
  return (
    <g data-recurso={recurso} fill={coresRecursos[recurso]} stroke="none">
      <path d={caminhos[recurso] ?? caminhos.ouro} />
      {recurso === 'feno' && (
        <path d="M-5 9 3-7" fill="none" stroke={coresRecursos.feno} strokeWidth="2.1" />
      )}
      {detalhes[recurso] && (
        <path
          d={detalhes[recurso]}
          fill="none"
          stroke="#26352D"
          strokeWidth="1.35"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
      {recurso === 'ovelha' && <circle cx="7.7" cy="-2.4" r=".85" fill="#26352D" />}
    </g>
  );
}
/**
 * Porto do mapa: uma boia na cor do recurso, com a miniatura dele no centro, a âncora
 * embaixo e a taxa no laço. Cada recurso tem o seu, e dá para reconhecê-lo de longe.
 */
export function DesenhoPorto({ recurso, taxa }: { recurso: string; taxa: number }) {
  const cor = coresRecursos[recurso] ?? '#e8d4a8';
  return (
    <g className="desenho-porto" data-recurso={recurso}>
      <circle r="17" className="porto-sombra" />
      <circle r="15.5" className="porto-boia" stroke={cor} />
      <circle r="12" className="porto-miolo" />
      <g transform="translate(0 -1.5) scale(0.82)">
        <FormaRecurso recurso={recurso} />
      </g>
      <path
        className="porto-ancora"
        d="M0 9.5V16.5M-3.6 14.2Q0 18.6 3.6 14.2M-1.6 11H1.6"
        stroke={cor}
      />
      <g transform="translate(13 -12)">
        <rect x="-9" y="-6" width="18" height="12" rx="6" fill={cor} className="porto-taxa" />
        <text y="3.6" className="porto-taxa-texto">
          {taxa}:1
        </text>
      </g>
    </g>
  );
}
export function IconeRecurso({ recurso }: { recurso: string }) {
  return (
    <svg className="icone-recurso" viewBox="-12 -12 24 24" aria-hidden="true">
      <FormaRecurso recurso={recurso} />
    </svg>
  );
}
export function Brasao({ indice, cor, nome }: { indice: number; cor: string; nome?: string }) {
  return (
    <span className="brasao" style={{ backgroundColor: cor }} aria-hidden="true">
      <svg viewBox="-15 -15 30 30">
        <SimboloBrasao nome={nome ?? nomesBrasoes[indice % 6]!} />
      </svg>
    </span>
  );
}
export function Marca() {
  return <img className="selo" src="/arte/selo.svg" alt="" />;
}

export const nomesBrasoes = ['ancora', 'farol', 'sol', 'concha', 'leme', 'vela'];
const tracosBrasoes: Record<string, string> = {
  ancora: 'M0-9V9M-8 2Q-8 9 0 9Q8 9 8 2M-5-3H5M-8 2-10 5M8 2 10 5M-2-9H2',
  farol: 'M-4 9-2-5H2L4 9ZM-6 9H6M-4-5H4M-3-9H3V-5H-3ZM-8-6-11-4M8-6 11-4',
  sol: 'M0-12V-9M0 9V12M-12 0H-9M9 0H12M-8-8-6-6M6 6 8 8M8-8 6-6M-6 6-8 8M5 0A5 5 0 1 1-5 0A5 5 0 1 1 5 0',
  concha: 'M-3 9-10-2Q-10-10 0-10Q10-10 10-2L3 9ZM0-10V9M-6-8-2 9M6-8 2 9',
  leme: 'M0-12V12M-12 0H12M-9-9 9 9M9-9-9 9M7 0A7 7 0 1 1-7 0A7 7 0 1 1 7 0',
  vela: 'M-9 7H9L5 11H-5ZM0-11V7M-2-8-9 4H-2ZM2-10 9 4H2Z',
};
export function SimboloBrasao({ nome }: { nome: string }) {
  return (
    <g
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={tracosBrasoes[nome] ?? tracosBrasoes.ancora} />
    </g>
  );
}
