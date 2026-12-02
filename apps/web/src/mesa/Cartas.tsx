import { resolverRegras } from '@vivelas/conteudo';
import type { EstadoMesa } from '../armazem';
import { situacaoCarta, textoCarta, textoTecnologia } from '../textos/cartas';
import type { TextoCarta } from '../textos/cartas';
import { lista, numero, objeto } from './dados';
import './cartas.css';

/** Uma carta como se vê na mesa: símbolo, nome, poder e, quando importa, a situação. */
export function CartaVisual({
  texto,
  tipo,
  situacao,
  pronta = false,
}: {
  texto: TextoCarta;
  tipo: 'acao' | 'reliquia' | 'tecnologia';
  situacao?: string;
  pronta?: boolean;
}) {
  return (
    <article className={`carta-visual carta-${tipo} ${pronta ? 'pronta' : ''}`}>
      <span className="carta-simbolo" aria-hidden="true">
        {texto.simbolo}
      </span>
      <h4>{texto.nome}</h4>
      <p>{texto.poder}</p>
      {situacao && <small className="carta-situacao">{situacao}</small>}
    </article>
  );
}

/** Situação de cada carta da mão, a partir só da visão e das ações legais. */
export function cartasDaMao(estado: EstadoMesa) {
  const visao = estado.visao;
  if (!visao) return [];
  const base = resolverRegras(visao.regras).definicoes.base;
  const eu = visao.jogadores.find((j) => j.id === estado.assento);
  const jogaveis = new Set(
    estado.acoes
      .filter((a) => a.tipo === 'jogarCarta' && a.pagavel !== false && !a.motivo)
      .flatMap((a) => (a.alvos?.carta ?? []).map(Number)),
  );
  const jaJogou = !!objeto(visao.modulos.cartas).cartaJogada && visao.atual === estado.assento;
  return lista(eu?.cartas).map((c, indice) => {
    const carta = objeto(c),
      tipo = String(carta.tipo);
    const passiva = !!base.cartas[tipo as keyof typeof base.cartas]?.passiva;
    const situacao = passiva
      ? situacaoCarta.passiva
      : jogaveis.has(indice)
        ? situacaoCarta.podeJogar
        : numero(carta.turno) === visao.turno
          ? situacaoCarta.proximoTurno
          : jaJogou
            ? situacaoCarta.jaJogou
            : situacaoCarta.foraDaVez;
    return {
      indice,
      texto: textoCarta(tipo, base),
      tipo: passiva ? ('reliquia' as const) : ('acao' as const),
      situacao,
      pronta: jogaveis.has(indice),
    };
  });
}

export function tecnologiasDaMao(estado: EstadoMesa) {
  const visao = estado.visao;
  if (!visao) return [];
  const base = resolverRegras(visao.regras).definicoes.base;
  const eu = visao.jogadores.find((j) => j.id === estado.assento);
  return lista(eu?.tecnologias).map((t) => textoTecnologia(String(t), base));
}
