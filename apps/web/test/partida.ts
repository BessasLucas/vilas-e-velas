import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { AcaoLegal, Comando, Visao } from '@vivelas/motor';
import { validarMensagemServidor } from '@vivelas/protocolo';
import type { MensagemServidor } from '@vivelas/protocolo';
import { nomeElemento, nomeRecurso } from '../src/textos';
import { situacaoCarta } from '../src/textos/cartas';
import { rotuloEscolha } from '../src/textos/acoes';
import { criarJogadorDoRoteiro } from './jogador-roteiro';

interface FotografiaPublica {
  visao: Visao | null;
  geografia: Visao['geografia'] | null;
  acoes: AcaoLegal[];
  n: number;
  assento: number | null;
  sementeMapa: number;
  decidir: ReturnType<typeof criarJogadorDoRoteiro>;
}
const fotografias = new WeakMap<Page, FotografiaPublica>();
const dispositivos = new WeakMap<Page, boolean>();

/** Respeita a modalidade do contexto: toque no celular, clique no computador. */
async function acionar(controle: Locator): Promise<void> {
  const pagina = controle.page();
  let toque = dispositivos.get(pagina);
  if (toque === undefined) {
    toque = await pagina.evaluate(() => navigator.maxTouchPoints > 0);
    dispositivos.set(pagina, toque);
  }
  if (toque) await controle.tap();
  else await controle.click();
}

/**
 * Observa apenas mensagens que o cliente já recebeu. Não lê configuração enviada
 * ao Worker, estado do motor, sementes privadas nem chama métodos do aplicativo.
 * Deve ser instalado antes de navegar para a partida.
 */
export async function observarPartidaPublica(pagina: Page): Promise<void> {
  pagina.setDefaultTimeout(10_000);
  pagina.setDefaultNavigationTimeout(30_000);
  if (fotografias.has(pagina)) return;
  const foto: FotografiaPublica = {
    visao: null,
    geografia: null,
    acoes: [],
    n: -1,
    assento: null,
    sementeMapa: 0,
    decidir: criarJogadorDoRoteiro(),
  };
  fotografias.set(pagina, foto);
  const receber = (entrada: unknown) => {
    const validada = validarMensagemServidor(entrada);
    if (!validada.ok) return;
    const mensagem = validada.valor;
    if (mensagem.tipo === 'bemVindo') {
      foto.assento = mensagem.assento;
      foto.geografia = mensagem.geografia;
      const semente = mensagem.sala.config.mapa.opcoes?.sementeMapa;
      foto.sementeMapa = typeof semente === 'number' ? semente : 0;
    }
    if (mensagem.tipo !== 'bemVindo' && mensagem.tipo !== 'avanco') return;
    if (mensagem.tipo === 'avanco' && mensagem.n < foto.n) return;
    foto.n = mensagem.n;
    foto.acoes = mensagem.acoes;
    foto.visao =
      mensagem.visao && foto.geografia
        ? { ...mensagem.visao, geografia: foto.geografia, sementeMapa: foto.sementeMapa }
        : null;
  };
  pagina.on('websocket', (socket) =>
    socket.on('framereceived', (quadro) => {
      try {
        receber(JSON.parse(String(quadro.payload)));
      } catch {
        /* Não é um quadro JSON. */
      }
    }),
  );
  await pagina.exposeBinding('__observarMensagemPublica', (_origem, mensagem: MensagemServidor) =>
    receber(mensagem),
  );
  await pagina.addInitScript(() => {
    const WorkerOriginal = window.Worker;
    const janela = window as typeof window & {
      __observarMensagemPublica: (mensagem: unknown) => Promise<void>;
    };
    window.Worker = class extends WorkerOriginal {
      constructor(url: string | URL, opcoes?: WorkerOptions) {
        super(url, opcoes);
        this.addEventListener('message', (evento: MessageEvent<unknown>) => {
          if (!evento.data || typeof evento.data !== 'object' || !('tipo' in evento.data)) return;
          if (evento.data.tipo === 'bemVindo' || evento.data.tipo === 'avanco')
            void janela.__observarMensagemPublica(evento.data).catch(() => undefined);
          else if (evento.data.tipo === 'restaurarLocal' && 'fotografia' in evento.data)
            void janela.__observarMensagemPublica(evento.data.fotografia).catch(() => undefined);
        });
      }
    };
  });
}

interface Memoria {
  escolhas: number;
  ligacoesNoTurno: number;
  ultimaLigacao: string | null;
  verticesVisitados: Set<string>;
}
interface BotaoAcao {
  indice: number;
  tipo: string;
  habilitado: boolean;
  alvos: Record<string, unknown[]>;
  custo: Record<string, number>;
}
interface Plano {
  acao: BotaoAcao;
  preferidos?: Record<string, unknown>;
}
const memorias = new WeakMap<Page, Memoria>();
const chavesRecursos: Record<string, string> = {
  Pedra: 'pedra',
  Barro: 'barro',
  Feno: 'feno',
  Madeira: 'madeira',
  Ovelha: 'ovelha',
  Ouro: 'ouro',
};

function memoria(pagina: Page): Memoria {
  let valor = memorias.get(pagina);
  if (!valor) {
    valor = { escolhas: 0, ligacoesNoTurno: 0, ultimaLigacao: null, verticesVisitados: new Set() };
    memorias.set(pagina, valor);
  }
  return valor;
}

async function maoVisivel(pagina: Page): Promise<Record<string, number>> {
  const rotulos = await pagina
    .locator('.mao button[aria-label]')
    .evaluateAll((botoes) => botoes.map((botao) => botao.getAttribute('aria-label') ?? ''));
  return Object.fromEntries(
    rotulos.flatMap((rotulo) => {
      const partes = /^([^:]+):\s*(\d+)(?:\.|$)/.exec(rotulo);
      const chave = partes && chavesRecursos[partes[1]!];
      return chave ? [[chave, Number(partes![2])]] : [];
    }),
  );
}

async function acoesVisiveis(pagina: Page): Promise<BotaoAcao[]> {
  return pagina.locator('.lista-acoes [data-acao]').evaluateAll(
    (botoes, recursos) =>
      botoes.map((elemento, indice) => {
        const botao = elemento as HTMLButtonElement;
        const custo = Object.fromEntries(
          [...botao.querySelectorAll('.custo [aria-label]')].flatMap((recurso) => {
            const partes = /^([^:]+):\s*(\d+)$/.exec(recurso.getAttribute('aria-label') ?? '');
            const chave = partes && recursos[partes[1]!];
            return chave ? [[chave, Number(partes![2])]] : [];
          }),
        );
        return {
          indice,
          tipo: botao.dataset.acao!,
          habilitado: !botao.disabled,
          alvos: JSON.parse(botao.dataset.detalhe ?? '{}') as Record<string, unknown[]>,
          custo,
        };
      }),
    chavesRecursos,
  );
}

function prioridade(acao: BotaoAcao, lembranca: Memoria): number {
  const basicas: Record<string, number> = {
    entregarContrato: 120,
    construirCasa: 110,
    fortificar: 100,
    evoluir: 95,
    jogarCarta: 90,
    comprarCarta: 67,
    ativar: 40,
    recrutar: 25,
    promover: 20,
    expulsarCavalaria: 15,
  };
  if (acao.tipo === 'pesquisar') {
    return acao.alvos.tecnologia?.includes('batedores') ? 85 : 18;
  }
  if (acao.tipo === 'construirLigacao') {
    if (lembranca.ligacoesNoTurno >= 2) return 0;
    return acao.alvos.peca?.includes('rota') ? 62 : 58;
  }
  return basicas[acao.tipo] ?? 0;
}

/** A estratégia lê os mesmos custos, opções e recursos que uma pessoa vê na folha. */
function escolherPlano(
  acoes: BotaoAcao[],
  mao: Record<string, number>,
  lembranca: Memoria,
): Plano | null {
  const ordenadas = acoes
    .filter((acao) => prioridade(acao, lembranca) > 0)
    .sort((a, b) => prioridade(b, lembranca) - prioridade(a, lembranca));
  const disponivel = ordenadas.find((acao) => acao.habilitado);
  const bancos = acoes.filter((acao) => acao.tipo === 'trocarBanco' && acao.habilitado);
  for (const alvo of ordenadas) {
    const faltantes = Object.entries(alvo.custo)
      .map(([recurso, quantidade]) => ({
        recurso,
        quantidade: Math.max(0, quantidade - (mao[recurso] ?? 0)),
      }))
      .filter(({ quantidade }) => quantidade > 0)
      .sort((a, b) => b.quantidade - a.quantidade);
    const total = faltantes.reduce((soma, falta) => soma + falta.quantidade, 0);
    if (total <= (mao.ouro ?? 0) || !faltantes.length) continue;
    if (
      disponivel &&
      prioridade(alvo, lembranca) - (total - (mao.ouro ?? 0)) * 8 <=
        prioridade(disponivel, lembranca)
    )
      continue;
    for (const falta of faltantes) {
      const banco = bancos
        .filter((acao) => acao.alvos.receber?.includes(falta.recurso))
        .filter((acao) =>
          Object.entries(acao.custo).every(
            ([dar, custo]) => (mao[dar] ?? 0) - custo >= (alvo.custo[dar] ?? 0),
          ),
        )
        .sort((a, b) => {
          const saldo = (acao: BotaoAcao) =>
            Object.entries(acao.custo).reduce(
              (soma, [dar, custo]) => soma + (mao[dar] ?? 0) - custo - (alvo.custo[dar] ?? 0),
              0,
            );
          return saldo(b) - saldo(a);
        })[0];
      if (banco) return { acao: banco, preferidos: { receber: falta.recurso } };
    }
  }
  return disponivel ? { acao: disponivel } : null;
}

async function primeiroVisivel(localizador: Locator): Promise<Locator | null> {
  for (const elemento of await localizador.all()) if (await elemento.isVisible()) return elemento;
  return null;
}

async function abrirLista(pagina: Page): Promise<void> {
  const botao = await primeiroVisivel(
    pagina.getByRole('button', { name: 'Escolher pela lista', exact: true }),
  );
  if (botao) await acionar(botao);
}

async function escolherLugar(pagina: Page, valores: unknown[]): Promise<unknown> {
  const lembranca = memoria(pagina);
  const alvos = await pagina.locator('[data-alvo]').evaluateAll((elementos) =>
    elementos.map((elemento) => {
      const caixa = elemento.getBoundingClientRect();
      return {
        id: elemento.getAttribute('data-alvo')!.split(':').slice(1).join(':'),
        x: caixa.x + caixa.width / 2,
        y: caixa.y + caixa.height / 2,
      };
    }),
  );
  const numeros = await pagina.locator('.medalhao').evaluateAll((elementos) =>
    elementos.map((elemento) => {
      const caixa = elemento.getBoundingClientRect();
      return {
        numero: Number(elemento.querySelector('text')?.textContent),
        x: caixa.x + caixa.width / 2,
        y: caixa.y + caixa.height / 2,
      };
    }),
  );
  const avaliados = valores
    .map((valor, indice) => {
      const ponto = alvos.find((alvo) => alvo.id === String(valor));
      let nota = ponto
        ? numeros
            .map((numero) => ({
              ...numero,
              distancia: Math.hypot(numero.x - ponto.x, numero.y - ponto.y),
            }))
            .sort((a, b) => a.distancia - b.distancia)
            .slice(0, 3)
            .reduce(
              (soma, numero) =>
                soma +
                (Number.isFinite(numero.numero) && numero.numero > 0
                  ? (7 - Math.abs(7 - numero.numero)) / Math.max(12, numero.distancia)
                  : 0),
              0,
            )
        : 0;
      const vertices = String(valor).split('|');
      if (vertices.length === 2 && lembranca.ultimaLigacao) {
        const anteriores = lembranca.ultimaLigacao.split('|');
        if (
          vertices.some((vertice) => anteriores.includes(vertice)) &&
          vertices.some((vertice) => !lembranca.verticesVisitados.has(vertice))
        )
          nota += 0.5;
      }
      // O desempate determinístico evita sempre escolher a mesma ponta da lista.
      nota += ((indice * 17 + lembranca.escolhas * 7) % 23) / 10000;
      return { valor, nota };
    })
    .sort((a, b) => b.nota - a.nota);
  return avaliados[0]?.valor ?? valores[0];
}

async function preencherDescarte(pagina: Page): Promise<void> {
  const formulario = pagina.locator('#formulario-acao');
  const progresso = await formulario.locator('.instrucao').innerText();
  const numeros = progresso.match(/\d+/g)?.map(Number) ?? [];
  const quantidade = numeros[1] ?? 0;
  for (let passo = numeros[0] ?? 0; passo < quantidade; passo++) {
    const mao = await maoVisivel(pagina);
    const linhas = await formulario.locator('.quantidade').evaluateAll((elementos) =>
      elementos.map((elemento, indice) => ({
        indice,
        nome: elemento.querySelector('span')?.textContent?.trim() ?? '',
        selecionado: Number(elemento.querySelector('output')?.textContent),
        habilitado: !(elemento.querySelector('button:last-child') as HTMLButtonElement | null)
          ?.disabled,
      })),
    );
    const escolhida = linhas
      .filter((linha) => linha.habilitado)
      .sort((a, b) => {
        const saldo = (linha: typeof a) =>
          (mao[chavesRecursos[linha.nome] ?? ''] ?? 0) -
          linha.selecionado -
          (linha.nome === 'Ouro' ? 100 : 0);
        return saldo(b) - saldo(a);
      })[0];
    if (!escolhida) throw new Error(`Descarte sem controle disponível: ${progresso}`);
    await acionar(
      formulario
        .locator('.quantidade')
        .nth(escolhida.indice)
        .getByRole('button', { name: /^Aumentar / }),
    );
  }
}

async function preencherFormulario(
  pagina: Page,
  preferidos: Record<string, unknown> = {},
): Promise<void> {
  const formulario = pagina.locator('#formulario-acao');
  if (!(await formulario.count())) return;
  if (
    (await formulario.locator('.quantidades').count()) &&
    (await pagina.locator('.mesa').getAttribute('data-fase')) === 'descartar'
  ) {
    await preencherDescarte(pagina);
    return;
  }
  await abrirLista(pagina);
  for (const select of await formulario.locator('select').all()) {
    const opcoes = await select.locator('option').evaluateAll((elementos) =>
      elementos
        .map((elemento) => ({
          valor: (elemento as HTMLOptionElement).value,
          texto: elemento.textContent ?? '',
        }))
        .filter((opcao) => opcao.valor),
    );
    const valores = opcoes.map((opcao) => JSON.parse(opcao.valor) as unknown);
    const rotulo = await select.getAttribute('aria-label');
    const parametro = Object.keys(preferidos).find(
      (chave) =>
        rotulo === rotuloEscolha(chave) ||
        valores.some((valor) => JSON.stringify(valor) === JSON.stringify(preferidos[chave])),
    );
    const escolhido = parametro ? preferidos[parametro] : await escolherLugar(pagina, valores);
    await select.selectOption(JSON.stringify(escolhido));
  }
  const parametros = await formulario
    .locator('button[data-parametro]')
    .evaluateAll((botoes) => [
      ...new Set(botoes.map((botao) => botao.getAttribute('data-parametro')!)),
    ]);
  for (const parametro of parametros) {
    const botoes = formulario.locator(`button[data-parametro="${parametro}"]`);
    const opcoes = await botoes.evaluateAll((elementos) =>
      elementos.map((elemento) => ({
        valor: JSON.parse(elemento.getAttribute('data-valor')!) as unknown,
        texto: elemento.textContent?.trim() ?? '',
      })),
    );
    let escolhido = preferidos[parametro];
    if (escolhido === undefined) {
      if (parametro === 'aceita') escolhido = false;
      else if (['vertice', 'aresta', 'terreno', 'destino'].includes(parametro))
        escolhido = await escolherLugar(
          pagina,
          opcoes.map((opcao) => opcao.valor),
        );
      else if (parametro === 'recurso' || parametro === 'receber') {
        const mao = await maoVisivel(pagina);
        escolhido = [...opcoes].sort(
          (a, b) => (mao[String(a.valor)] ?? 0) - (mao[String(b.valor)] ?? 0),
        )[0]?.valor;
      } else if (parametro === 'carta') {
        const ordem = ['Pepita', 'Mutirão', 'Safra Extra', 'Pedágio', 'Vento Forte'];
        escolhido = [...opcoes].sort((a, b) => ordem.indexOf(a.texto) - ordem.indexOf(b.texto))[0]
          ?.valor;
      } else escolhido = opcoes[0]?.valor;
    }
    const indice = opcoes.findIndex(
      (opcao) => JSON.stringify(opcao.valor) === JSON.stringify(escolhido),
    );
    if (indice >= 0) await acionar(botoes.nth(indice));
  }
}

/** Fotografia pública da mesa: sem acesso ao motor ou alteração do estado pelo teste. */
async function diagnosticoMesa(pagina: Page) {
  return pagina.locator('.mesa').evaluateAll((elementos) => {
    const mesa = elementos[0];
    const json = (nome: string) => {
      const valor = mesa?.getAttribute(nome);
      if (!valor) return null;
      try {
        return JSON.parse(valor) as unknown;
      } catch {
        return valor;
      }
    };
    return {
      fase: mesa?.getAttribute('data-fase') ?? null,
      pendencia: json('data-pendencia'),
      acoesDisponiveis: json('data-acoes'),
      ultimoComando: json('data-ultimo-comando'),
      evento: mesa?.getAttribute('data-evento') ?? null,
      ultimoEvento: json('data-ultimo-evento'),
      assento: mesa?.getAttribute('data-assento') ?? null,
      principal: mesa?.querySelector('[data-testid="acao-principal"]')?.textContent?.trim() ?? null,
      erro: mesa?.querySelector('.erro-mesa')?.textContent?.trim() ?? null,
    };
  });
}

async function anexarDiagnostico(
  pagina: Page,
  erro: unknown,
  antes?: Awaited<ReturnType<typeof diagnosticoMesa>>,
) {
  const depois = await diagnosticoMesa(pagina);
  const mensagem = erro instanceof Error ? erro.message : String(erro);
  await test.info().attach(`diagnostico-mesa-assento-${depois.assento ?? 'ausente'}`, {
    contentType: 'application/json',
    body: Buffer.from(JSON.stringify({ erro: mensagem, antes, depois }, null, 2)),
  });
  return new Error(
    `${mensagem}\nMesa: fase=${depois.fase}; ação principal=${depois.principal}; último evento=${depois.evento} (${JSON.stringify(depois.ultimoEvento)}); pendência=${JSON.stringify(depois.pendencia)}; último comando=${JSON.stringify(depois.ultimoComando)}. As ações disponíveis estão no anexo diagnostico-mesa.`,
    { cause: erro },
  );
}

async function confirmar(pagina: Page, controle?: Locator): Promise<boolean> {
  const principal = controle ?? pagina.getByTestId('acao-principal');
  if (!(await principal.isEnabled())) return false;
  const evento = await pagina.locator('.mesa').getAttribute('data-evento');
  await acionar(principal);
  await expect
    .poll(
      async () => {
        const erro = pagina.locator('.erro-mesa');
        if (await erro.count()) throw new Error(await erro.innerText());
        return await pagina.locator('.mesa').getAttribute('data-evento');
      },
      {
        timeout: 10_000,
        message: 'A jogada feita pelo controle da tela deve receber confirmação.',
      },
    )
    .not.toBe(evento);
  await expect(pagina.getByTestId('acao-principal')).not.toHaveText(
    'Aguardando confirmação da jogada…',
  );
  memoria(pagina).escolhas++;
  return true;
}

/** Executa uma intenção exclusivamente pelos controles, retornando falso quando aguarda o rival. */
export async function jogarUmaAcao(pagina: Page): Promise<boolean> {
  const antes = await diagnosticoMesa(pagina);
  try {
    return await executarUmaAcao(pagina);
  } catch (erro) {
    throw await anexarDiagnostico(pagina, erro, antes);
  }
}

async function executarUmaAcao(pagina: Page): Promise<boolean> {
  const mesa = pagina.locator('.mesa');
  if (!(await mesa.count()) || (await mesa.getAttribute('data-fase')) === 'fim') return false;
  const principal = pagina.getByTestId('acao-principal');
  const rotulo = (await principal.innerText()).trim();
  if (rotulo === 'Aguardando confirmação da jogada…' || (await pagina.locator('.conexao').count()))
    return false;
  if (rotulo === 'Retomar negociação') {
    await acionar(principal);
    await expect(principal).not.toHaveText('Retomar negociação');
    return executarUmaAcao(pagina);
  }
  if (fotografias.get(pagina)?.visao) return executarComFotografia(pagina);
  if (
    rotulo === 'Explorar e planejar' ||
    rotulo.startsWith('Vez de ') ||
    rotulo.startsWith('Aguardando ')
  )
    return false;
  const negociar = pagina
    .locator(
      '.folha-mesa button[data-acao="fecharTroca"], .folha-mesa button[data-acao="cancelarTroca"]',
    )
    .first();
  if (await negociar.isVisible()) return confirmar(pagina, negociar);
  if (rotulo === 'Escolha Aceitar ou Recusar' || rotulo === 'Responder troca') {
    const recusar = pagina.getByRole('button', { name: 'Recusar', exact: true });
    if (!(await recusar.isVisible())) await acionar(principal);
    return confirmar(pagina, recusar);
  }
  if (rotulo === 'Rolar os dados') {
    memoria(pagina).ligacoesNoTurno = 0;
    return confirmar(pagina);
  }
  if (rotulo === 'Encerrar turno') {
    const abrir = pagina.getByRole('button', { name: 'Abrir ações', exact: true });
    if ((await abrir.getAttribute('aria-expanded')) !== 'true') await acionar(abrir);
    const plano = escolherPlano(
      await acoesVisiveis(pagina),
      await maoVisivel(pagina),
      memoria(pagina),
    );
    if (!plano) return confirmar(pagina);
    await acionar(pagina.locator('.lista-acoes [data-acao]').nth(plano.acao.indice));
    if (plano.acao.tipo === 'jogarCarta' || plano.acao.tipo === 'pesquisar') {
      const tecnologia = plano.acao.alvos.tecnologia?.[0];
      const controle = await consultarColecao(
        pagina,
        plano.acao.tipo,
        typeof tecnologia === 'string' ? nomeElemento(tecnologia) : undefined,
      );
      return confirmar(pagina, controle);
    }
    await preencherFormulario(pagina, plano.preferidos);
    if (plano.acao.tipo === 'construirLigacao') {
      const select = pagina.locator('#formulario-acao select');
      const botao = pagina.locator(
        '#formulario-acao [data-parametro="aresta"][aria-pressed="true"]',
      );
      const selecionado = (await select.count()) ? await select.first().inputValue() : '';
      const pressionado = (await botao.count()) ? await botao.getAttribute('data-valor') : null;
      const valor = selecionado || pressionado;
      if (valor) {
        const aresta = String(JSON.parse(valor));
        memoria(pagina).ultimaLigacao = aresta;
        aresta.split('|').forEach((vertice) => memoria(pagina).verticesVisitados.add(vertice));
      }
      memoria(pagina).ligacoesNoTurno++;
    }
    return confirmar(pagina);
  }
  await preencherFormulario(pagina);
  return confirmar(pagina);
}

async function preencherQuantidades(pagina: Page, comando: Comando): Promise<void> {
  const campos =
    comando.tipo === 'descartar'
      ? ['recursos']
      : comando.tipo === 'proporTroca'
        ? ['oferta', 'pedido']
        : [];
  for (const [indice, campo] of campos.entries()) {
    const valores = comando[campo] as Record<string, number>;
    const formulario = pagina.locator('#formulario-acao .quantidades').nth(indice);
    for (const linha of await formulario.locator('.quantidade').all()) {
      const nome = (await linha.locator('span').first().innerText()).trim();
      const alvo = valores[chavesRecursos[nome] ?? ''] ?? 0;
      const atual = Number(await linha.locator('output').innerText());
      const botao = linha.getByRole('button', { name: alvo > atual ? /^Aumentar / : /^Diminuir / });
      for (let passo = 0; passo < Math.abs(alvo - atual); passo++) await acionar(botao);
    }
  }
}

async function escolherAcaoDoComando(pagina: Page, comando: Comando): Promise<void> {
  const abrir = pagina.getByRole('button', { name: 'Abrir ações', exact: true });
  if ((await abrir.getAttribute('aria-expanded')) !== 'true') await acionar(abrir);
  const voltar = pagina.getByRole('button', { name: 'Voltar às ações', exact: true });
  if (await voltar.isVisible()) await acionar(voltar);
  if (comando.tipo === 'trocarBanco') {
    await acionar(pagina.getByRole('button', { name: 'Banco e entrepostos', exact: false }));
    await acionar(
      pagina
        .locator('.recursos-banco')
        .first()
        .getByRole('button', { name: new RegExp(`^${nomeRecurso(String(comando.dar))}`) }),
    );
    await acionar(
      pagina
        .locator('.recursos-banco')
        .nth(1)
        .getByRole('button', { name: nomeRecurso(String(comando.receber)), exact: true }),
    );
    return;
  }
  if (comando.tipo === 'entregarContrato')
    await acionar(
      pagina
        .getByRole('button', { name: 'Contratos', exact: false })
        .filter({ hasText: /^Contratos/ })
        .first(),
    );
  const botoes = pagina.locator(`button[data-acao="${comando.tipo}"]`);
  for (const botao of await botoes.all()) {
    if (!(await botao.isEnabled())) continue;
    const alvos = JSON.parse((await botao.getAttribute('data-detalhe')) ?? '{}') as Record<
      string,
      unknown[]
    >;
    if (
      !Object.entries(alvos).every(([chave, valores]) =>
        valores.some((valor) => JSON.stringify(valor) === JSON.stringify(comando[chave])),
      )
    )
      continue;
    await acionar(botao);
    return;
  }
  throw new Error(`A ação pública não possui controle correspondente: ${JSON.stringify(comando)}`);
}

async function consultarColecao(
  pagina: Page,
  tipo: 'jogarCarta' | 'pesquisar',
  nome?: string,
): Promise<Locator> {
  const jogando = tipo === 'jogarCarta';
  const galeria = pagina.getByRole('dialog', {
    name: jogando ? 'Develops' : 'Pesquisas',
    exact: true,
  });
  const carta = nome
    ? galeria.getByRole('button', { name: nome + ',' })
    : galeria.getByRole('button', { name: situacaoCarta.podeJogar }).first();
  await acionar(carta);
  const titulo = pagina.getByRole('dialog').getByRole('heading');
  const nomeConsultado = nome ?? (await titulo.innerText());
  const consulta = pagina.getByRole('dialog', { name: nomeConsultado, exact: true });
  return consulta.getByRole('button', {
    name: (jogando ? 'Jogar ' : 'Pesquisar ') + nomeConsultado,
    exact: true,
  });
}

function copiaRepresentada(visao: Visao, acoes: AcaoLegal[], assento: number, pedida: number) {
  const cartas = visao.jogadores.find((jogador) => jogador.id === assento)?.cartas;
  if (!Array.isArray(cartas)) throw new Error('A fotografia não contém a mão do próprio assento.');
  const tipoDeCarta = (indice: number) => {
    const carta = cartas[indice];
    return carta && typeof carta === 'object' && !Array.isArray(carta) ? carta.tipo : null;
  };
  const tipo = tipoDeCarta(pedida);
  const acao = acoes.find(
    (item) =>
      item.tipo === 'jogarCarta' &&
      item.pagavel !== false &&
      !item.motivo &&
      item.alvos?.carta?.includes(pedida),
  );
  // A galeria representa um tipo, e sua confirmação usa a primeira cópia elegível desse tipo.
  const indice = cartas.findIndex(
    (_, i) => tipoDeCarta(i) === tipo && acao?.alvos?.carta?.includes(i),
  );
  if (typeof tipo !== 'string' || indice < 0)
    throw new Error('A estratégia escolheu um Develop sem cópia jogável na fotografia.');
  return { indice, nome: nomeElemento(tipo) };
}

async function executarComFotografia(pagina: Page): Promise<boolean> {
  const mesa = pagina.locator('.mesa');
  await expect
    .poll(async () => fotografias.get(pagina)?.n === Number(await mesa.getAttribute('data-evento')))
    .toBe(true);
  const foto = fotografias.get(pagina)!;
  if (
    !foto.visao ||
    foto.assento === null ||
    !foto.acoes.some((a) => a.pagavel !== false && !a.motivo)
  )
    return false;
  const comercio = foto.visao.modulos.comercio;
  if (
    foto.visao.fase === 'troca' &&
    comercio &&
    typeof comercio === 'object' &&
    !Array.isArray(comercio)
  ) {
    const proposta = comercio.proposta;
    if (
      proposta &&
      typeof proposta === 'object' &&
      !Array.isArray(proposta) &&
      typeof proposta.de === 'number'
    ) {
      const respostas = proposta.respostas;
      if (
        proposta.de !== foto.assento &&
        respostas &&
        typeof respostas === 'object' &&
        !Array.isArray(respostas) &&
        respostas[foto.assento] !== null
      )
        return false;
      if (
        proposta.de === foto.assento &&
        respostas &&
        typeof respostas === 'object' &&
        !Array.isArray(respostas) &&
        Object.entries(respostas).some(
          ([id, resposta]) => Number(id) !== foto.assento && resposta === null,
        )
      )
        return false;
    }
  }
  let comando = foto.decidir(foto.visao, foto.acoes);
  if (comando.tipo === 'padrao')
    throw new Error('O roteiro deve escolher uma intenção explícita oferecida pela tela.');
  let controle: Locator | undefined;
  if (comando.tipo === 'jogarCarta') {
    const carta = copiaRepresentada(foto.visao, foto.acoes, foto.assento, Number(comando.carta));
    comando = { ...comando, carta: carta.indice };
    await acionar(pagina.getByRole('button', { name: 'Suas cartas', exact: true }));
    controle = await consultarColecao(pagina, 'jogarCarta', carta.nome);
  }
  if (comando.tipo === 'pesquisar') {
    await escolherAcaoDoComando(pagina, comando);
    controle = await consultarColecao(
      pagina,
      'pesquisar',
      nomeElemento(String(comando.tecnologia)),
    );
  }
  if (comando.tipo === 'responderTroca')
    controle = pagina.getByRole('button', {
      name: comando.aceita ? 'Aceitar' : 'Recusar',
      exact: true,
    });
  if (comando.tipo === 'cancelarTroca')
    controle = pagina.locator('.folha-mesa button[data-acao="cancelarTroca"]');
  if (comando.tipo === 'fecharTroca')
    controle = pagina.locator(
      `.folha-mesa button[data-acao="fecharTroca"][data-jogador="${comando.parceiro}"]`,
    );
  if (controle) {
    if (!(await controle.isVisible())) await acionar(pagina.getByTestId('acao-principal'));
    await expect(controle, `A mesa deve oferecer ${comando.tipo}.`).toBeVisible();
  } else if (comando.tipo !== 'rolar' && comando.tipo !== 'encerrarTurno') {
    const pendencia = JSON.parse((await mesa.getAttribute('data-pendencia')) ?? '{}') as {
      obrigatoria?: { tipo: string };
    };
    if (pendencia.obrigatoria?.tipo !== comando.tipo && foto.visao.fase !== 'preparacao')
      await escolherAcaoDoComando(pagina, comando);
    await abrirLista(pagina);
    const formulario = pagina.locator('#formulario-acao');
    await expect(formulario).toBeVisible();
    await preencherQuantidades(pagina, comando);
    for (const [parametro, valor] of Object.entries(comando)) {
      if (['tipo', 'jogador', 'recursos', 'oferta', 'pedido'].includes(parametro)) continue;
      const select = formulario.getByRole('combobox', {
        name: rotuloEscolha(parametro, comando.tipo),
        exact: true,
      });
      if (await select.count()) {
        await select.selectOption(JSON.stringify(valor));
        continue;
      }
      const botoes = formulario.locator(`button[data-parametro="${parametro}"]`);
      for (const botao of await botoes.all()) {
        if ((await botao.getAttribute('data-valor')) === JSON.stringify(valor)) {
          await acionar(botao);
          break;
        }
      }
    }
  }
  const confirmou = await confirmar(pagina, controle);
  if (!confirmou)
    throw new Error(`A mesa não habilitou a intenção escolhida: ${JSON.stringify(comando)}`);
  const enviado = JSON.parse((await mesa.getAttribute('data-ultimo-comando')) ?? 'null') as unknown;
  expect(
    enviado,
    'Os controles devem enviar exatamente a intenção escolhida pela estratégia pública.',
  ).toEqual(comando);
  return confirmou;
}

async function verificarSemRolagem(pagina: Page): Promise<void> {
  const dimensoes = await pagina.evaluate(() => ({
    altura: document.documentElement.scrollHeight,
    tela: document.documentElement.clientHeight,
    largura: document.documentElement.scrollWidth,
    telaLargura: document.documentElement.clientWidth,
    x: scrollX,
    y: scrollY,
  }));
  expect(
    dimensoes.altura,
    'A mesa não deve fazer a página rolar verticalmente.',
  ).toBeLessThanOrEqual(dimensoes.tela + 1);
  expect(
    dimensoes.largura,
    'A mesa não deve fazer a página rolar horizontalmente.',
  ).toBeLessThanOrEqual(dimensoes.telaLargura + 1);
  expect(dimensoes.x).toBe(0);
  expect(dimensoes.y).toBe(0);
}

/** Uma espera sem progresso falha antes que o relógio da sala esconda uma tela presa. */
export async function aguardarProgresso(
  paginas: Page[],
  eventosAnteriores: (string | null)[],
): Promise<void> {
  try {
    await expect
      .poll(
        async () => {
          const atuais = await Promise.all(paginas.map(diagnosticoMesa));
          const erro = atuais.find((atual) => atual.erro);
          if (erro) throw new Error(erro.erro!);
          return atuais.some((atual, indice) => atual.evento !== eventosAnteriores[indice]);
        },
        {
          timeout: 10_000,
          message: 'A partida ficou 10 segundos sem avanço pelos controles.',
        },
      )
      .toBe(true);
  } catch (erro) {
    const estados = await Promise.all(paginas.map(diagnosticoMesa));
    throw new Error(
      `Partida sem progresso: ${JSON.stringify(estados.map(({ fase, principal, evento, ultimoEvento }) => ({ fase, principal, evento, ultimoEvento })))}`,
      { cause: erro },
    );
  }
}

/** Uma ou mais pessoas pela UI; no aparelho local os rivais são os bots normais do Worker. */
export async function jogarAteFim(paginas: Page[]): Promise<void> {
  try {
    await executarAteFim(paginas);
  } catch (erro) {
    const diagnosticos = [];
    for (const pagina of paginas)
      diagnosticos.push((await anexarDiagnostico(pagina, erro)).message);
    throw new Error(diagnosticos.join('\n'), { cause: erro });
  }
}

async function executarAteFim(paginas: Page[]): Promise<void> {
  // As máquinas da automação são bem mais lentas que um computador de mesa.
  const minutos = process.env.CI ? 30 : 15;
  test.setTimeout((minutos + 1) * 60_000);
  const prazo = Date.now() + minutos * 60_000;
  let comandos = 0;
  while (Date.now() < prazo && comandos < 2500) {
    const estados = await Promise.all(paginas.map(diagnosticoMesa));
    if (estados.every((estado) => estado.fase === 'fim')) {
      for (const pagina of paginas) await verificarSemRolagem(pagina);
      return;
    }
    let agiu = false;
    for (const pagina of paginas) {
      if (await jogarUmaAcao(pagina)) {
        comandos++;
        agiu = true;
        await verificarSemRolagem(pagina);
      }
    }
    if (!agiu)
      await aguardarProgresso(
        paginas,
        estados.map((estado) => estado.evento),
      );
  }
  const estados = await Promise.all(paginas.map(diagnosticoMesa));
  throw new Error(
    `Partida sem desfecho após ${comandos} comandos pelos controles: ${JSON.stringify(estados)}`,
  );
}
