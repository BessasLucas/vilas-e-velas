import { execFileSync } from 'node:child_process';
import {
  closeSync,
  openSync,
  readFileSync,
  realpathSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const modosAutomaticos = new Set([
  '--inicio',
  '--exigir',
  '--lembrete',
  '--pre-commit',
  '--pre-push',
]);
const intervaloLembrete = 10 * 60 * 1000;
const pacotePadrao = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');

/** Compara a identidade do repositório sem confundir HTTPS, SSH ou o sufixo .git. */
export function normalizarRepositorio(endereco) {
  if (typeof endereco !== 'string') return null;
  const texto = endereco.trim().replace(/^git\+/, '');
  const sshCurto = /^(?:git@)?github\.com:([^\s]+)$/i.exec(texto);
  let caminho;
  if (sshCurto) caminho = sshCurto[1];
  else {
    try {
      const url = new URL(texto);
      if (
        !['https:', 'ssh:'].includes(url.protocol) ||
        url.hostname.toLowerCase() !== 'github.com'
      ) {
        return null;
      }
      if (url.port || url.search || url.hash) return null;
      caminho = url.pathname.replace(/^\//, '');
    } catch {
      return null;
    }
  }
  caminho = caminho.replace(/\/$/, '').replace(/\.git$/i, '');
  if (!/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(caminho)) return null;
  return `github.com/${caminho.toLowerCase()}`;
}

/** -z preserva espaços, quebras de linha e os dois nomes de um arquivo renomeado. */
export function lerStatus(saida) {
  const registros = saida.split('\0');
  const arquivos = [];
  for (let indice = 0; indice < registros.length; indice += 1) {
    const registro = registros[indice];
    if (!registro) continue;
    arquivos.push(registro.slice(3));
    if (/[RC]/.test(registro.slice(0, 2)) && registros[indice + 1]) {
      arquivos.push(registros[++indice]);
    }
  }
  return { sujo: arquivos.length > 0, arquivos: [...new Set(arquivos)].sort() };
}

export function lerAtualizacoesPush(entrada) {
  return entrada
    .split(/\r?\n/)
    .filter((linha) => linha.trim())
    .map((linha) => {
      const [referenciaLocal, hashLocal, referenciaRemota, hashRemoto] = linha.trim().split(/\s+/);
      return { referenciaLocal, hashLocal, referenciaRemota, hashRemoto };
    });
}

export function decidirVeredito({
  irregularidades = [],
  atras = 0,
  enviosAtrasados = [],
  conferida = false,
}) {
  if (irregularidades.length > 0) return 'IRREGULAR';
  if (atras > 0 || enviosAtrasados.length > 0) return 'ATRASADA';
  return conferida ? 'EM DIA' : 'NÃO CONFERIDA';
}

export function codigoDeSaida(relatorio) {
  if (relatorio.pulada || ['--inicio', '--lembrete'].includes(relatorio.modo)) return 0;
  const veredito = decidirVeredito(relatorio);
  // Na feature, um commit pode ser necessário para guardar trabalho antes de integrar a main.
  if (relatorio.modo === '--pre-commit' && veredito === 'ATRASADA') return 0;
  return ['IRREGULAR', 'ATRASADA'].includes(veredito) ? 1 : 0;
}

function listarArquivos(arquivos) {
  return arquivos.map((arquivo) => JSON.stringify(arquivo)).join(', ');
}

export function formatarRelatorio(relatorio) {
  const veredito = decidirVeredito(relatorio);
  if (
    relatorio.modo === '--lembrete' &&
    !relatorio.pulada &&
    ['EM DIA', 'NÃO CONFERIDA'].includes(veredito)
  )
    return '';

  let detalhe = '';
  if (veredito === 'IRREGULAR') detalhe = ` (${relatorio.irregularidades.join('; ')})`;
  if (veredito === 'ATRASADA') {
    if (relatorio.atras > 0) {
      detalhe = ` (a main tem ${relatorio.atras} entregas que esta cópia não tem)`;
    } else {
      const envio = relatorio.enviosAtrasados[0];
      detalhe = ` (a branch enviada ${JSON.stringify(envio.branch)} está ${envio.atras} entregas atrás de origin/main)`;
    }
  }
  if (
    ['IRREGULAR', 'ATRASADA'].includes(veredito) &&
    relatorio.consultaRemota &&
    !relatorio.conferida
  ) {
    detalhe = `${detalhe.slice(0, -1)}; sem acesso ao GitHub; referência local)`;
  }
  if (veredito === 'NÃO CONFERIDA') {
    detalhe = relatorio.pulada
      ? ' (checagem pulada por VIVELAS_SEM_CHECK=1)'
      : ' (sem acesso ao GitHub)';
  }
  const linhas = [`SINCRONIA: ${veredito}${detalhe}`];
  if (relatorio.modo !== '--lembrete' && relatorio.branch) {
    linhas.push(
      `Branch: ${JSON.stringify(relatorio.branch)}; trabalho local: ${relatorio.arquivos.length} arquivo(s); commits: ${relatorio.aFrente} à frente, ${relatorio.atras} atrás de origin/main.`,
    );
  }
  if (relatorio.modo !== '--lembrete' && relatorio.arquivos.length) {
    linhas.push(`Arquivos sem commit: ${listarArquivos(relatorio.arquivos)}.`);
  }
  for (const envio of relatorio.enviosAtrasados ?? []) {
    linhas.push(
      `Envio atrasado: ${JSON.stringify(envio.branch)}; ${envio.atras} entregas atrás de origin/main.`,
    );
  }
  if (relatorio.modo !== '--lembrete' && relatorio.coincidencias.length) {
    linhas.push(
      `Arquivos coincidentes com mudanças da main: ${listarArquivos(relatorio.coincidencias)}.`,
    );
  }
  if (relatorio.modo !== '--lembrete' && relatorio.consultouPrs) {
    if (relatorio.prs.length === 0) linhas.push('PRs abertos: nenhum.');
    for (const pr of relatorio.prs) {
      linhas.push(
        `PR #${pr.numero}: ${JSON.stringify(pr.titulo)}; autor: ${pr.autor}; rascunho: ${pr.rascunho ? 'sim' : 'não'}; arquivos coincidentes: ${pr.coincidencias.length ? listarArquivos(pr.coincidencias) : 'nenhum'}.`,
      );
    }
  }
  for (const aviso of relatorio.avisos) linhas.push(`Aviso: ${aviso}`);
  for (const comando of relatorio.comandos) linhas.push(comando);
  if (relatorio.modo === '--inicio') {
    if (veredito === 'IRREGULAR') {
      linhas.push(
        `IA: antes de alterar qualquer arquivo, corrija a irregularidade sem apagar trabalho local. ${relatorio.comandos[0] ?? 'Confira o estado com: git status'}`,
      );
    } else if (veredito === 'ATRASADA') {
      linhas.push(
        `IA: antes de alterar qualquer arquivo, preserve o trabalho local e atualize: ${relatorio.branch === 'main' ? 'git pull --ff-only origin main' : 'git merge origin/main'}`,
      );
    } else if (veredito === 'NÃO CONFERIDA') {
      linhas.push('IA: informe que a sincronia não foi conferida; não declare esta cópia em dia.');
    } else {
      linhas.push(
        'IA: leia AGENTS.md e docs/arquitetura.md; trabalhe numa branch e preserve o trabalho local.',
      );
    }
  }
  return linhas.join('\n');
}

function lerCache(caminho) {
  try {
    return JSON.parse(readFileSync(caminho, 'utf8'));
  } catch {
    return null;
  }
}

function gravarCache(caminho, dados) {
  const temporario = `${caminho}.${process.pid}.tmp`;
  try {
    writeFileSync(temporario, `${JSON.stringify(dados)}\n`);
    renameSync(temporario, caminho);
    return true;
  } catch {
    // O cache é uma otimização; a falta de permissão não impede o diagnóstico.
    return false;
  } finally {
    try {
      unlinkSync(temporario);
    } catch {
      /* Rename já removeu o temporário, ou não havia permissão. */
    }
  }
}

function cacheRecente(cache, origem, agora) {
  const idade = agora - cache?.tentadoEm;
  return (
    cache?.origem === origem && Number.isFinite(idade) && idade >= 0 && idade < intervaloLembrete
  );
}

// Só uma sessão pode reservar a consulta. O bloqueio cobre apenas a gravação,
// não a rede; uma sessão interrompida não deixa as demais esperando pelo Git.
function reservarLembrete(caminho, origem, agora) {
  const bloqueio = `${caminho}.lock`;
  let descritor;
  try {
    // Ao recuperar um bloqueio abandonado, reservar o intervalo antes de removê-lo.
    // Assim duas recuperações simultâneas nunca liberam uma segunda consulta.
    try {
      if (agora - statSync(bloqueio).mtimeMs >= intervaloLembrete) {
        if (gravarCache(caminho, { origem, tentadoEm: agora, confirmada: false })) {
          try {
            unlinkSync(bloqueio);
          } catch {
            /* Outra sessão já o removeu. */
          }
        }
        return { consultar: false, cache: lerCache(caminho) };
      }
    } catch {
      /* Sem bloqueio anterior ou outra sessão já o removeu. */
    }
    descritor = openSync(bloqueio, 'wx');
    const cache = lerCache(caminho);
    if (cacheRecente(cache, origem, agora)) return { consultar: false, cache };
    const consultar = gravarCache(caminho, { origem, tentadoEm: agora, confirmada: false });
    return { consultar, cache: null };
  } catch {
    // Outra sessão consulta, ou não há como guardar a reserva: não repetir fetch.
    return { consultar: false, cache: lerCache(caminho) };
  } finally {
    if (descritor !== undefined) {
      closeSync(descritor);
      try {
        unlinkSync(bloqueio);
      } catch {
        /* O diagnóstico não depende da limpeza. */
      }
    }
  }
}

/** I/O isolado: os testes usam Git real e substituem apenas a consulta opcional ao gh. */
export function conferirSincronia({
  cwd = process.cwd(),
  modo = '',
  destinoPush = [],
  entradaPush = '',
  ambiente = process.env,
  caminhoPacote = pacotePadrao,
  executar = execFileSync,
  agora = Date.now(),
} = {}) {
  const relatorio = {
    modo,
    conferida: false,
    consultaRemota: false,
    pulada: false,
    irregularidades: [],
    avisos: [],
    comandos: [],
    branch: null,
    arquivos: [],
    aFrente: 0,
    atras: 0,
    enviosAtrasados: [],
    coincidencias: [],
    consultouPrs: false,
    prs: [],
  };
  if (ambiente.VIVELAS_SEM_CHECK === '1' && modosAutomaticos.has(modo)) {
    relatorio.pulada = true;
    relatorio.avisos.push('VIVELAS_SEM_CHECK=1 desativou esta checagem e suas proteções.');
    return relatorio;
  }

  const prazo = modo === '--lembrete' ? Date.now() + 4000 : Infinity;
  const chamar = (programa, argumentos, limite = 5000) => {
    const restante = prazo - Date.now();
    if (restante <= 0) throw new Error('Tempo da checagem esgotado.');
    return executar(programa, argumentos, {
      cwd,
      env: {
        ...ambiente,
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'never',
        GH_PROMPT_DISABLED: '1',
      },
      encoding: 'utf8',
      timeout: Math.max(1, Math.min(limite, restante)),
      killSignal: 'SIGKILL',
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  };
  const git = (argumentos, limite) => chamar('git', argumentos, limite);
  const opcional = (argumentos) => {
    try {
      return git(argumentos).trim();
    } catch {
      return null;
    }
  };

  let diretorioGit;
  try {
    if (git(['rev-parse', '--is-inside-work-tree']).trim() !== 'true') throw new Error();
    diretorioGit = resolve(cwd, git(['rev-parse', '--git-dir']).trim());
  } catch {
    relatorio.irregularidades.push('esta pasta não é uma cópia de trabalho Git acessível');
    relatorio.comandos.push('Entre na pasta do projeto e rode: npm run sincronia');
    return relatorio;
  }

  let urlEsperada;
  try {
    const pacote = JSON.parse(readFileSync(caminhoPacote, 'utf8'));
    urlEsperada =
      typeof pacote.repository === 'string' ? pacote.repository : pacote.repository?.url;
  } catch {
    // O diagnóstico abaixo também cobre package.json ausente ou inválido.
  }
  const repositorio = normalizarRepositorio(urlEsperada);
  if (!repositorio) {
    relatorio.irregularidades.push('package.json não informa um repositório GitHub válido');
    return relatorio;
  }
  // get-url expande insteadOf. A identidade deve ser lida antes dessa reescrita de transporte.
  const origem = opcional(['config', '--get', 'remote.origin.url']);
  if (normalizarRepositorio(origem) !== repositorio) {
    relatorio.irregularidades.push(
      origem ? 'origin aponta para outro repositório' : 'origin não está configurado',
    );
    if (origem) {
      relatorio.comandos.push(
        `Antes da correção, se quiser guardar o remoto anterior como antigo: git remote rename origin antigo; depois: git remote add origin ${urlEsperada}`,
      );
    }
    relatorio.comandos.push(
      `Corrija com: git remote ${origem ? 'set-url' : 'add'} origin ${urlEsperada}`,
    );
    return relatorio;
  }

  const caminhoCache = join(diretorioGit, 'vivelas-sincronia.json');
  relatorio.consultaRemota = true;
  const cache = lerCache(caminhoCache);
  const reserva =
    modo !== '--lembrete'
      ? { consultar: true }
      : cacheRecente(cache, origem, agora)
        ? { consultar: false, cache }
        : reservarLembrete(caminhoCache, origem, agora);
  if (!reserva.consultar) {
    relatorio.conferida =
      cacheRecente(reserva.cache, origem, agora) && reserva.cache.confirmada === true;
  } else {
    const tentativa = { origem, tentadoEm: agora, confirmada: false };
    // Registrar antes do fetch também evita repetições se o processo for interrompido.
    if (modo !== '--lembrete') gravarCache(caminhoCache, tentativa);
    try {
      git(['fetch', 'origin', '--prune'], modo === '--lembrete' ? 1800 : 15000);
      relatorio.conferida = true;
      gravarCache(caminhoCache, { ...tentativa, confirmada: true });
    } catch {
      relatorio.conferida = false;
    }
  }
  if (!relatorio.conferida) {
    relatorio.avisos.push(
      'Sem acesso ao GitHub; o diagnóstico usa a última referência local de origin/main.',
    );
  }

  try {
    relatorio.branch = opcional(['symbolic-ref', '--quiet', '--short', 'HEAD']);
    if (!relatorio.branch) {
      relatorio.irregularidades.push('HEAD está sem branch');
      relatorio.comandos.push('Guarde o trabalho numa branch: git switch -c vj/minha-mudanca');
    }
    const status = lerStatus(git(['status', '--porcelain=v1', '-z', '--untracked-files=all']));
    relatorio.arquivos = status.arquivos;
    if (relatorio.branch === 'main' && (status.sujo || modo === '--pre-commit')) {
      relatorio.irregularidades.push(
        modo === '--pre-commit'
          ? 'commit direto na main não é permitido'
          : 'há trabalho local na main',
      );
      relatorio.comandos.push('Mova o trabalho para uma branch: git switch -c vj/minha-mudanca');
    }

    if (modo === '--pre-push') {
      const [remoto = 'origin', destino = opcional(['remote', 'get-url', '--push', remoto])] =
        destinoPush;
      let mesmoRepositorio = normalizarRepositorio(destino) === repositorio;
      if (!normalizarRepositorio(destino) && remoto && destino) {
        const configurado =
          opcional(['config', '--get', `remote.${remoto}.pushurl`]) ??
          opcional(['config', '--get', `remote.${remoto}.url`]);
        const efetivo = opcional(['remote', 'get-url', '--push', remoto]);
        mesmoRepositorio =
          destino === efetivo && normalizarRepositorio(configurado) === repositorio;
      }
      if (
        mesmoRepositorio &&
        lerAtualizacoesPush(entradaPush).some(
          ({ referenciaRemota }) => referenciaRemota === 'refs/heads/main',
        )
      ) {
        relatorio.irregularidades.push('push direto para main não é permitido');
        relatorio.comandos.push('Envie sua branch e abra um pull request.');
      }
    }

    if (!opcional(['rev-parse', '--verify', 'refs/remotes/origin/main'])) {
      if (relatorio.conferida) relatorio.irregularidades.push('origin/main não foi encontrada');
      relatorio.avisos.push('Não há referência local de origin/main para comparar.');
      return relatorio;
    }
    const contagens = git([
      'rev-list',
      '--left-right',
      '--count',
      'HEAD...refs/remotes/origin/main',
    ])
      .trim()
      .split(/\s+/)
      .map(Number);
    if (contagens.length !== 2 || !contagens.every(Number.isSafeInteger)) throw new Error();
    [relatorio.aFrente, relatorio.atras] = contagens;
    if (relatorio.branch === 'main' && relatorio.aFrente > 0) {
      relatorio.irregularidades.push('há commits locais na main');
      if (!relatorio.comandos.some((comando) => comando.includes('git switch -c'))) {
        relatorio.comandos.push('Mova os commits para uma branch: git switch -c vj/minha-mudanca');
      }
    }

    if (modo === '--pre-push') {
      for (const envio of lerAtualizacoesPush(entradaPush)) {
        if (!envio.referenciaRemota?.startsWith('refs/heads/') || /^0+$/.test(envio.hashLocal))
          continue;
        if (!/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i.test(envio.hashLocal)) {
          relatorio.irregularidades.push('a entrada do push contém uma ponta local inválida');
          continue;
        }
        const atras = Number(
          git(['rev-list', '--count', `${envio.hashLocal}..refs/remotes/origin/main`, '--']).trim(),
        );
        if (atras > 0) {
          const branch =
            envio.referenciaLocal?.replace(/^refs\/heads\//, '') || envio.referenciaRemota;
          relatorio.enviosAtrasados.push({ branch, atras });
          relatorio.comandos.push(
            `Na branch enviada ${JSON.stringify(branch)}, guarde o trabalho e rode: git merge origin/main`,
          );
        }
      }
    }

    const base = opcional(['merge-base', 'HEAD', 'refs/remotes/origin/main']);
    if (!base) {
      relatorio.irregularidades.push('a branch e origin/main não têm ancestral comum disponível');
      return relatorio;
    }
    const arquivosDoDiff = (destino) =>
      git(['diff', '--name-only', '--no-renames', '-z', base, destino, '--'])
        .split('\0')
        .filter(Boolean);
    const arquivosLocais = new Set([...arquivosDoDiff('HEAD'), ...relatorio.arquivos]);
    relatorio.coincidencias = [...new Set(arquivosDoDiff('refs/remotes/origin/main'))]
      .filter((arquivo) => arquivosLocais.has(arquivo))
      .sort();

    if (relatorio.atras > 0) {
      const comando =
        relatorio.branch === 'main' && !status.sujo && relatorio.aFrente === 0
          ? 'git pull --ff-only origin main'
          : 'git merge origin/main';
      relatorio.comandos.push(
        `Depois de guardar o trabalho local numa branch, atualize com: ${comando}`,
      );
    }

    if (modo !== '--lembrete') {
      try {
        chamar('gh', ['auth', 'status', '--hostname', 'github.com'], 5000);
        const prs = JSON.parse(
          chamar(
            'gh',
            [
              'pr',
              'list',
              '--repo',
              repositorio,
              '--state',
              'open',
              '--limit',
              '100',
              '--json',
              'number,title,author,isDraft,files,changedFiles',
            ],
            7000,
          ),
        );
        relatorio.prs = prs.map((pr) => ({
          numero: pr.number,
          titulo: pr.title,
          autor: pr.author?.login ?? 'conta indisponível',
          rascunho: pr.isDraft === true,
          coincidencias: [...new Set((pr.files ?? []).map((arquivo) => arquivo.path))]
            .filter((arquivo) => arquivosLocais.has(arquivo))
            .sort(),
        }));
        relatorio.consultouPrs = true;
        if (prs.length === 100)
          relatorio.avisos.push('A consulta de PRs está limitada aos primeiros 100 resultados.');
        for (const pr of prs) {
          if (pr.changedFiles > (pr.files ?? []).length) {
            relatorio.avisos.push(
              `PR #${pr.number}: o GitHub retornou apenas parte dos arquivos; a lista de coincidências pode estar incompleta.`,
            );
          }
        }
      } catch {
        relatorio.avisos.push(
          'PRs não consultados: gh indisponível, sem autenticação ou sem acesso.',
        );
      }
    }
  } catch {
    relatorio.irregularidades.push('não foi possível ler o estado local do Git');
    relatorio.comandos.push('Confira o estado local com: git status');
  }
  return relatorio;
}

function executadoDiretamente() {
  try {
    return (
      process.argv[1] &&
      realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
    );
  } catch {
    return false;
  }
}

if (executadoDiretamente()) {
  const [modo = '', ...destinoPush] = process.argv.slice(2);
  let entradaPush = '';
  if (modo === '--pre-push' && process.env.VIVELAS_SEM_CHECK !== '1') {
    try {
      entradaPush = readFileSync(0, 'utf8');
    } catch {
      /* Sem atualizações na entrada. */
    }
  }
  const relatorio = conferirSincronia({ modo, destinoPush, entradaPush });
  const texto = formatarRelatorio(relatorio);
  if (texto) process.stdout.write(`${texto}\n`);
  process.exitCode = codigoDeSaida(relatorio);
}
