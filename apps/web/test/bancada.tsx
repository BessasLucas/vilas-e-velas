import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { criarArmazem, useMesa } from '../src/armazem';
import { Mesa } from '../src/mesa/Mesa';
import { SalaEspera } from '../src/saguao';
import { TransporteCenario, nomesCenarios } from './cenarios';
import type { NomeCenario } from './cenarios';

const consulta = new URLSearchParams(location.search);
const inicial = nomesCenarios.find((n) => n === consulta.get('cenario')) ?? 'acoes';
const transporte = new TransporteCenario(inicial);
const armazem = criarArmazem(transporte);
armazem.conectar();
function Bancada() {
  const estado = useMesa(armazem);
  const [cenario, setCenario] = useState<NomeCenario>(inicial);
  useEffect(() => {
    if (cenario === 'escolhaLugar') {
      const a =
        armazem
          .getSnapshot()
          .acoes.find((a) => a.tipo === 'construirCasa' && a.pagavel !== false) ??
        armazem.getSnapshot().acoes.find((a) => a.alvos?.vertice);
      if (a)
        armazem.escolher({
          tipo: a.tipo,
          acao: a,
          parametros: Object.fromEntries(Object.entries(a.alvos ?? {}).map(([p, v]) => [p, v[0]!])),
        });
    }
  }, [cenario]);
  return (
    <>
      {consulta.has('ferramentas') && (
        <details
          style={{
            position: 'fixed',
            top: 50,
            right: 8,
            zIndex: 40,
            background: '#10211f',
            padding: 8,
          }}
        >
          <summary style={{ minHeight: 44 }}>Cenário de teste</summary>
          <select
            aria-label="Cenário de teste"
            value={cenario}
            onChange={(e) => {
              const novo = e.target.value as NomeCenario;
              setCenario(novo);
              transporte.trocarCenario(novo);
              e.currentTarget.closest('details')?.removeAttribute('open');
            }}
          >
            {nomesCenarios.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </details>
      )}
      {estado.sala?.estado === 'sala' ? (
        <SalaEspera
          sala={estado.sala}
          assento={estado.assento}
          presenca={estado.presenca}
          usuarioId={estado.sala.anfitriao}
          enviarSala={(a) => transporte.enviarSala(a)}
          sair={() => location.assign('/')}
        />
      ) : (
        <Mesa armazem={armazem} aoSair={() => location.assign('/')} />
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<Bancada />);
