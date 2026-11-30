const caminhos: Record<string, string> = {
  pedra: 'M-10 3 -7-5 0-8 8-4 10 3 6 7-5 8Z',
  barro: 'M-4-10H4V-7L3-5C8-3 9 6 3 8H-3C-9 6-8-3-3-5V-7H-4Z',
  feno: 'M-5 9 3-7M3-10Q7-7 3-3Q0-5 3-10ZM0-3Q-5-3-5-8Q0-7 0-3ZM2 0Q3-5 9-5Q8 0 2 0ZM-2 2Q-7 3-8-4Q-3-2-2 2ZM0 5Q2 0 7 1Q5 6 0 5Z',
  madeira: 'M0-11 6-3H3L8 2H5L10 7H2V10H-2V7H-10L-5 2H-8L-3-3H-6Z',
  ovelha:
    'M-8 3C-11 3-11-1-9-2C-10-6-6-7-4-6C-3-9 1-9 3-6C5-7 7-5 7-3L10-2L10 1L8 3L5 2C4 5 1 6-3 5C-5 6-7 5-8 3ZM-6 3V8M2 4 3 8',
  ouro: 'M-10-3-5-8H5L10-3 0 9ZM-10-3H10M-5-8-4-3 0 9 4-3 5-8',
};
export const coresRecursos: Record<string, string> = {
  pedra: '#b8cad7',
  barro: '#f28b63',
  feno: '#eccd76',
  madeira: '#78c698',
  ovelha: '#f6efe1',
  ouro: '#ffbd48',
};
export function IconeRecurso({ recurso }: { recurso: string }) {
  return (
    <svg className="icone-recurso" viewBox="-12 -12 24 24" aria-hidden="true">
      <path
        d={caminhos[recurso] ?? caminhos.ouro}
        fill={coresRecursos[recurso]}
        stroke={coresRecursos[recurso]}
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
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
