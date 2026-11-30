import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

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
      const partes = /^([^:]+):\s*(\d+)$/.exec(rotulo);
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
  if (botao) await botao.tap();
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
    await formulario
      .locator('.quantidade')
      .nth(escolhida.indice)
      .getByRole('button', { name: /^Aumentar / })
      .tap();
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
    const escolhido = await escolherLugar(pagina, valores);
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
    if (indice >= 0) await botoes.nth(indice).tap();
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
    `${mensagem}\nMesa: fase=${depois.fase}; pendência=${JSON.stringify(depois.pendencia)}; último comando=${JSON.stringify(depois.ultimoComando)}. As ações disponíveis estão no anexo diagnostico-mesa.`,
    { cause: erro },
  );
}

async function confirmar(pagina: Page, controle?: Locator): Promise<boolean> {
  const principal = controle ?? pagina.getByTestId('acao-principal');
  if (!(await principal.isEnabled())) return false;
  const evento = await pagina.locator('.mesa').getAttribute('data-evento');
  await principal.tap();
  await expect
    .poll(
      async () => {
        const erro = pagina.locator('.erro-mesa');
        if (await erro.count()) throw new Error(await erro.innerText());
        return await pagina.locator('.mesa').getAttribute('data-evento');
      },
      {
        timeout: 15_000,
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
  if (rotulo === 'Explorar e planejar' || rotulo.startsWith('Vez de ')) return false;
  if (rotulo === 'Escolha Aceitar ou Recusar')
    return confirmar(pagina, pagina.getByRole('button', { name: 'Recusar', exact: true }));
  if (rotulo === 'Rolar os dados') {
    memoria(pagina).ligacoesNoTurno = 0;
    return confirmar(pagina);
  }
  if (rotulo === 'Encerrar turno') {
    const abrir = pagina.getByRole('button', { name: 'Abrir ações', exact: true });
    if ((await abrir.getAttribute('aria-expanded')) !== 'true') await abrir.tap();
    const plano = escolherPlano(
      await acoesVisiveis(pagina),
      await maoVisivel(pagina),
      memoria(pagina),
    );
    if (!plano) return confirmar(pagina);
    await pagina.locator('.lista-acoes [data-acao]').nth(plano.acao.indice).tap();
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

/** Uma ou mais pessoas pela UI; no aparelho local os rivais são os bots normais do Worker. */
export async function jogarAteFim(paginas: Page[]): Promise<void> {
  try {
    await executarAteFim(paginas);
  } catch (erro) {
    for (const pagina of paginas) await anexarDiagnostico(pagina, erro);
    throw erro;
  }
}

async function executarAteFim(paginas: Page[]): Promise<void> {
  test.setTimeout(16 * 60_000);
  const prazo = Date.now() + 15 * 60_000;
  let comandos = 0;
  while (Date.now() < prazo && comandos < 2500) {
    const fases = await Promise.all(
      paginas.map((pagina) => pagina.locator('.mesa').getAttribute('data-fase')),
    );
    if (fases.every((fase) => fase === 'fim')) {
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
    if (!agiu) {
      // A espera é por uma fotografia nova, sem qualquer atalho para o estado da partida.
      await Promise.race(
        paginas.map(async (pagina) => {
          const evento = await pagina.locator('.mesa').getAttribute('data-evento');
          await pagina
            .waitForFunction(
              (anterior) =>
                document.querySelector('.mesa')?.getAttribute('data-evento') !== anterior,
              evento,
              { timeout: 5_000 },
            )
            .catch(() => undefined);
        }),
      );
    }
  }
  const estados = await Promise.all(
    paginas.map(async (pagina) => ({
      fase: await pagina.locator('.mesa').getAttribute('data-fase'),
      evento: await pagina.locator('.mesa').getAttribute('data-evento'),
      principal: await pagina.getByTestId('acao-principal').innerText(),
    })),
  );
  throw new Error(
    `Partida sem desfecho após ${comandos} comandos pelos controles: ${JSON.stringify(estados)}`,
  );
}
