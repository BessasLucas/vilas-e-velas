import {
  validarRespostaAlterarNome,
  validarRespostaCriarSala,
  validarRespostaErro,
  validarRespostaEu,
  validarRespostaHistorico,
  validarRespostaSala,
} from '@vivelas/protocolo';
import type { PedidoCriarSala, ResultadoValidacao } from '@vivelas/protocolo';

export class FalhaApi extends Error {
  constructor(
    readonly codigo: string,
    readonly params?: Record<string, unknown>,
  ) {
    super(codigo);
  }
}

/** Identidade local aceita ASCII; a codificação conserva nomes distintos, acentos e espaços. */
export function identidadeDesenvolvimento(nome: string): string {
  return `mesa_${nome
    .normalize('NFC')
    .trim()
    .replace(/\s+/g, ' ')
    .split('')
    .map((letra) => letra.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')}`;
}

export function criarApi(identidadeDev?: string) {
  async function solicitar<T>(
    caminho: string,
    validar: (valor: unknown) => ResultadoValidacao<T>,
    corpo?: unknown,
    metodo = 'GET',
  ): Promise<T> {
    const cabecalhos: Record<string, string> = {};
    if (import.meta.env.DEV && identidadeDev) cabecalhos['X-Dev-Usuario'] = identidadeDev;
    if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json';
    let resposta: Response;
    try {
      resposta = await fetch(caminho, {
        method: metodo,
        headers: cabecalhos,
        credentials: 'same-origin',
        ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
      });
    } catch {
      throw new FalhaApi('semConexao');
    }
    const erroHttp =
      resposta.status === 401 ? 'naoAutenticado' : resposta.status === 429 ? 'limitePedidos' : null;
    let dados: unknown;
    try {
      dados = await resposta.json();
    } catch {
      throw new FalhaApi(erroHttp ?? 'mensagemMalformada');
    }
    if (!resposta.ok) {
      const erro = validarRespostaErro(dados);
      throw erro.ok
        ? new FalhaApi(erro.valor.codigo, erro.valor.params)
        : new FalhaApi(erroHttp ?? 'erroInterno');
    }
    const resultado = validar(dados);
    if (!resultado.ok) throw new FalhaApi(resultado.erro.codigo);
    return resultado.valor;
  }
  return {
    eu: () => solicitar('/api/eu', validarRespostaEu),
    nome: (nome: string) => solicitar('/api/eu', validarRespostaAlterarNome, { nome }, 'PATCH'),
    criar: (config: PedidoCriarSala) =>
      solicitar('/api/partidas', validarRespostaCriarSala, config, 'POST'),
    sala: (codigo: string) =>
      solicitar(`/api/partidas/${encodeURIComponent(codigo)}`, validarRespostaSala),
    historico: () => solicitar('/api/historico', validarRespostaHistorico),
  };
}

export function lerConvite(valor: string): string | null {
  const texto = valor.trim();
  let codigo = texto;
  if (/^https?:\/\//i.test(texto)) {
    try {
      const url = new URL(texto);
      codigo = url.searchParams.get('sala') ?? url.pathname.split('/').filter(Boolean).at(-1) ?? '';
    } catch {
      return null;
    }
  }
  codigo = codigo.toUpperCase();
  return /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{7}$/.test(codigo) ? codigo : null;
}
