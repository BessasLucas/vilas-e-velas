import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import test from 'node:test';
import {
  codigoDeSaida,
  conferirSincronia,
  decidirVeredito,
  formatarRelatorio,
  lerAtualizacoesPush,
  lerStatus,
  normalizarRepositorio,
} from './sincronia.mjs';

const urlRepositorio = 'https://github.com/BessasLucas/vilas-e-velas.git';
const script = fileURLToPath(new URL('./sincronia.mjs', import.meta.url));

// Cada cenário tem um remoto bare e duas cópias reais. A rede e a configuração
// pessoal ficam fora dos testes; somente o transporte file é permitido ao Git.
function criarCenario(t) {
  const pasta = mkdtempSync(join(tmpdir(), 'vivelas sincronia '));
  t.after(() => rmSync(pasta, { recursive: true, force: true }));
  const ambiente = Object.fromEntries(
    Object.entries(process.env).filter(([nome]) => !/^(GIT_|GH_|GITHUB_|VIVELAS_)/.test(nome)),
  );
  Object.assign(ambiente, {
    GIT_CONFIG_GLOBAL: join(pasta, 'git global vazio'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'file',
    GH_CONFIG_DIR: join(pasta, 'gh vazio'),
  });
  writeFileSync(ambiente.GIT_CONFIG_GLOBAL, '');
  mkdirSync(ambiente.GH_CONFIG_DIR);
  const git = (cwd, ...argumentos) =>
    execFileSync('git', argumentos, {
      cwd,
      env: ambiente,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  const remoto = join(pasta, 'remoto central.git');
  const autora = join(pasta, 'copia da autora');
  const copia = join(pasta, 'copia de trabalho');
  git(pasta, 'init', '--bare', '--initial-branch=main', remoto);
  git(pasta, 'clone', remoto, autora);
  const configurar = (cwd) => {
    git(cwd, 'config', 'user.name', 'Pessoa de teste');
    git(cwd, 'config', 'user.email', 'pessoa@example.test');
    git(cwd, 'config', 'commit.gpgsign', 'false');
    git(cwd, 'config', 'core.autocrlf', 'false');
    git(cwd, 'config', 'core.hooksPath', join(pasta, 'sem ganchos'));
  };
  configurar(autora);
  mkdirSync(join(autora, 'scripts'));
  copyFileSync(script, join(autora, 'scripts', 'sincronia.mjs'));
  writeFileSync(
    join(autora, 'package.json'),
    `${JSON.stringify({
      type: 'module',
      repository: { type: 'git', url: urlRepositorio },
    })}\r\n`,
  );
  for (const arquivo of ['comum.txt', 'renomear.txt', 'somente remoto.txt']) {
    writeFileSync(join(autora, arquivo), 'conteúdo inicial\r\n');
  }
  const entregar = (cwd, mensagem = 'Mudança de teste') => {
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-m', mensagem);
  };
  entregar(autora, 'Base para os testes');
  git(autora, 'push', 'origin', 'main');
  git(pasta, 'clone', remoto, copia);
  configurar(copia);
  for (const cwd of [autora, copia]) {
    git(cwd, 'remote', 'set-url', 'origin', urlRepositorio);
    git(cwd, 'config', `url.${pathToFileURL(remoto).href}.insteadOf`, urlRepositorio);
  }
  const chamadas = [];
  const consultar = (opcoes = {}) =>
    conferirSincronia({
      cwd: copia,
      caminhoPacote: join(copia, 'package.json'),
      ambiente,
      executar(programa, argumentos, configuracao) {
        chamadas.push({ programa, argumentos, configuracao });
        if (programa === 'gh') throw new Error('gh não instalado no cenário');
        return execFileSync(programa, argumentos, configuracao);
      },
      ...opcoes,
    });
  const avancarMain = (arquivos = { 'comum.txt': 'entrega remota\n' }) => {
    for (const [nome, conteudo] of Object.entries(arquivos))
      writeFileSync(join(autora, nome), conteudo);
    entregar(autora, 'Entrega na main');
    git(autora, 'push', 'origin', 'main');
  };
  const cortarRede = () => {
    git(copia, 'config', '--unset', `url.${pathToFileURL(remoto).href}.insteadOf`);
    git(
      copia,
      'config',
      `url.${pathToFileURL(join(pasta, 'remoto inexistente')).href}.insteadOf`,
      urlRepositorio,
    );
  };
  return {
    pasta,
    ambiente,
    remoto,
    autora,
    copia,
    git,
    entregar,
    chamadas,
    consultar,
    avancarMain,
    cortarRede,
  };
}

test('normaliza a identidade HTTPS e SSH, com ou sem .git e CRLF', () => {
  for (const endereco of [
    urlRepositorio,
    'https://github.com/bessaslucas/vilas-e-velas',
    'git@github.com:BessasLucas/vilas-e-velas.git\r\n',
    'ssh://git@github.com/BessasLucas/vilas-e-velas',
    'git+https://github.com/BessasLucas/vilas-e-velas.git',
  ])
    assert.equal(normalizarRepositorio(endereco), 'github.com/bessaslucas/vilas-e-velas');
  for (const endereco of [
    undefined,
    '/tmp/remoto.git',
    'https://github.com/outra/pasta/extra',
    'https://github.com.evil.test/BessasLucas/vilas-e-velas',
    'https://github.com/a/b?repo=c',
  ]) {
    assert.equal(normalizarRepositorio(endereco), null);
  }
  assert.notEqual(
    normalizarRepositorio('git@github.com:outra/pasta.git'),
    normalizarRepositorio(urlRepositorio),
  );
});

test('interpreta status sem perder espaços, renomeações e arquivos não rastreados', () => {
  assert.deepEqual(
    lerStatus('R  nome novo.txt\0nome antigo.txt\0 M texto com espaço\0?? solto.txt\0'),
    {
      sujo: true,
      arquivos: ['nome antigo.txt', 'nome novo.txt', 'solto.txt', 'texto com espaço'],
    },
  );
  assert.deepEqual(lerStatus('?? nome\ncom quebra\0'), {
    sujo: true,
    arquivos: ['nome\ncom quebra'],
  });
  assert.deepEqual(lerStatus(''), { sujo: false, arquivos: [] });
});

test('interpreta as referências de push com CRLF, inclusive exclusão de main', () => {
  const atualizacoes = lerAtualizacoesPush(
    'refs/heads/assunto abc refs/heads/main def\r\n(delete) 000 refs/heads/main abc\r\n',
  );
  assert.equal(atualizacoes.length, 2);
  assert.equal(atualizacoes[0].referenciaRemota, 'refs/heads/main');
  assert.equal(atualizacoes[1].referenciaLocal, '(delete)');
});

test('o veredito prioriza bloqueios conhecidos mesmo sem conexão', () => {
  assert.equal(decidirVeredito({ irregularidades: ['main suja'], atras: 2 }), 'IRREGULAR');
  assert.equal(decidirVeredito({ atras: 2, conferida: false }), 'ATRASADA');
  assert.equal(decidirVeredito({ conferida: false }), 'NÃO CONFERIDA');
  assert.equal(decidirVeredito({ conferida: true }), 'EM DIA');
  for (const modo of ['', '--exigir', '--pre-push']) {
    assert.equal(codigoDeSaida({ modo, atras: 1 }), 1);
    assert.equal(codigoDeSaida({ modo, conferida: false }), 0);
  }
  assert.equal(codigoDeSaida({ modo: '--pre-commit', atras: 1 }), 0);
  assert.equal(codigoDeSaida({ modo: '--pre-commit', irregularidades: ['main'] }), 1);
  for (const modo of ['--inicio', '--lembrete']) {
    assert.equal(codigoDeSaida({ modo, irregularidades: ['bloqueio'] }), 0);
  }
});

test('cópia real em dia; estar à frente numa branch é permitido', (t) => {
  const c = criarCenario(t);
  let resultado = c.consultar();
  assert.equal(decidirVeredito(resultado), 'EM DIA');
  assert.equal(codigoDeSaida(resultado), 0);
  assert.match(formatarRelatorio(resultado), /^SINCRONIA: EM DIA\nBranch: "main"/);
  assert.ok(resultado.avisos.some((aviso) => aviso.includes('gh indisponível')));
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  writeFileSync(join(c.copia, 'local.txt'), 'trabalho local\n');
  c.entregar(c.copia);
  resultado = c.consultar();
  assert.equal(decidirVeredito(resultado), 'EM DIA');
  assert.equal(resultado.aFrente, 1);
  assert.equal(resultado.atras, 0);
  assert.deepEqual(c.chamadas.find((chamada) => chamada.argumentos[0] === 'fetch').argumentos, [
    'fetch',
    'origin',
    '--prune',
  ]);
});

test('cópia atrasada bloqueia; início orienta a IA sem impedir a sessão', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  c.avancarMain();
  const resultado = c.consultar({ modo: '--exigir' });
  assert.equal(resultado.atras, 1);
  assert.equal(codigoDeSaida(resultado), 1);
  assert.match(
    formatarRelatorio(resultado),
    /^SINCRONIA: ATRASADA \(a main tem 1 entregas que esta cópia não tem\)/,
  );
  assert.match(formatarRelatorio(resultado), /git merge origin\/main/);
  const inicio = c.consultar({ modo: '--inicio' });
  assert.equal(codigoDeSaida(inicio), 0);
  assert.match(
    formatarRelatorio(inicio),
    /IA: antes de alterar qualquer arquivo, preserve o trabalho local e atualize: git merge origin\/main$/,
  );
  assert.equal(codigoDeSaida(c.consultar({ modo: '--pre-commit' })), 0);
});

test('trabalho não rastreado ou commits na main são irregulares; pré-commit bloqueia até main limpa', (t) => {
  const c = criarCenario(t);
  const antes = c.git(c.copia, 'rev-parse', 'HEAD');
  assert.equal(codigoDeSaida(c.consultar({ modo: '--pre-commit' })), 1);
  writeFileSync(join(c.copia, 'sem rastreio.txt'), 'trabalho\n');
  let resultado = c.consultar();
  assert.equal(decidirVeredito(resultado), 'IRREGULAR');
  assert.match(formatarRelatorio(resultado), /git switch -c vj\/minha-mudanca/);
  assert.equal(c.git(c.copia, 'rev-parse', 'HEAD'), antes);
  assert.equal(readFileSync(join(c.copia, 'sem rastreio.txt'), 'utf8'), 'trabalho\n');
  c.entregar(c.copia);
  resultado = c.consultar();
  assert.equal(resultado.aFrente, 1);
  assert.ok(resultado.irregularidades.includes('há commits locais na main'));
});

test('compara a main com commits, índice, alterações de trabalho, não rastreados e renomeações', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  writeFileSync(join(c.copia, 'comum.txt'), 'commit da branch\n');
  c.entregar(c.copia);
  c.git(c.copia, 'mv', 'renomear.txt', 'novo nome.txt');
  writeFileSync(join(c.copia, 'somente remoto.txt'), 'índice\n');
  c.git(c.copia, 'add', 'somente remoto.txt');
  writeFileSync(join(c.copia, 'sem rastreio.txt'), 'não rastreado\n');
  writeFileSync(
    join(c.copia, 'package.json'),
    `${readFileSync(join(c.copia, 'package.json'), 'utf8')}\n`,
  );
  c.avancarMain({
    'comum.txt': 'commit remoto\n',
    'renomear.txt': 'renomeação concorrente\n',
    'novo nome.txt': 'novo nome remoto\n',
    'somente remoto.txt': 'mudança remota\n',
    'sem rastreio.txt': 'arquivo agora remoto\n',
    'package.json': `${readFileSync(join(c.autora, 'package.json'), 'utf8')}\n`,
  });
  const resultado = c.consultar();
  assert.deepEqual(resultado.coincidencias, [
    'comum.txt',
    'novo nome.txt',
    'package.json',
    'renomear.txt',
    'sem rastreio.txt',
    'somente remoto.txt',
  ]);
  assert.equal(resultado.aFrente, 1);
  assert.equal(resultado.atras, 1);
});

test('renomeação já commitada considera os nomes antigo e novo', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/renomeacao');
  c.git(c.copia, 'mv', 'renomear.txt', 'arquivo novo.txt');
  c.entregar(c.copia);
  c.avancarMain({ 'renomear.txt': 'mudou\n', 'arquivo novo.txt': 'criado na main\n' });
  assert.deepEqual(c.consultar().coincidencias, ['arquivo novo.txt', 'renomear.txt']);
});

test('origin errado é recusado antes de fetch e oferece preservá-lo como antigo', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'remote', 'set-url', 'origin', 'https://github.com/outra/pasta.git');
  const resultado = c.consultar();
  assert.equal(codigoDeSaida(resultado), 1);
  assert.match(
    formatarRelatorio(resultado),
    /git remote set-url origin https:\/\/github.com\/BessasLucas\/vilas-e-velas.git/,
  );
  assert.match(formatarRelatorio(resultado), /git remote rename origin antigo/);
  assert.equal(
    c.chamadas.some((chamada) => chamada.argumentos[0] === 'fetch'),
    false,
  );
});

test('sem Git ou sem referência origin/main o diagnóstico permanece explícito', (t) => {
  const c = criarCenario(t);
  assert.equal(decidirVeredito(c.consultar({ cwd: c.pasta })), 'IRREGULAR');
  c.git(c.copia, 'update-ref', '-d', 'refs/remotes/origin/main');
  c.cortarRede();
  const resultado = c.consultar();
  assert.equal(decidirVeredito(resultado), 'NÃO CONFERIDA');
  assert.equal(codigoDeSaida(resultado), 0);
  assert.match(formatarRelatorio(resultado), /Não há referência local/);
});

test('sem rede avisa e permite trabalho em dia, mas mantém atrasos e irregularidades conhecidos', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  c.cortarRede();
  let resultado = c.consultar();
  assert.equal(codigoDeSaida(resultado), 0);
  assert.match(formatarRelatorio(resultado), /^SINCRONIA: NÃO CONFERIDA \(sem acesso ao GitHub\)/);
  c.avancarMain();
  // Atualizar a referência local não depende da rede nem altera a árvore de trabalho.
  c.git(c.copia, 'fetch', c.remoto, 'main:refs/remotes/origin/main');
  resultado = c.consultar();
  assert.equal(decidirVeredito(resultado), 'ATRASADA');
  assert.equal(codigoDeSaida(resultado), 1);
  assert.match(
    formatarRelatorio(resultado).split('\n')[0],
    /sem acesso ao GitHub; referência local/,
  );
  assert.match(formatarRelatorio(resultado), /última referência local/);
  c.git(c.copia, 'switch', 'main');
  writeFileSync(join(c.copia, 'local.txt'), 'trabalho\n');
  assert.equal(decidirVeredito(c.consultar()), 'IRREGULAR');
});

test('pré-push bloqueia main do repositório único, aceita outro destino e exige sincronia das branches', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  const hash = c.git(c.copia, 'rev-parse', 'HEAD').trim();
  const pushMain = {
    modo: '--pre-push',
    destinoPush: ['origin', urlRepositorio],
    entradaPush: `refs/heads/vj/trabalho ${hash} refs/heads/main ${hash}\r\n`,
  };
  let resultado = c.consultar(pushMain);
  assert.equal(codigoDeSaida(resultado), 1);
  assert.match(formatarRelatorio(resultado), /abra um pull request/);
  assert.equal(codigoDeSaida(c.consultar({ ...pushMain, destinoPush: [] })), 1);
  resultado = c.consultar({ ...pushMain, destinoPush: ['origin', pathToFileURL(c.remoto).href] });
  assert.equal(codigoDeSaida(resultado), 1);
  resultado = c.consultar({
    ...pushMain,
    destinoPush: ['https://github.com/outra/pasta.git', 'https://github.com/outra/pasta.git'],
  });
  assert.equal(codigoDeSaida(resultado), 0);
  c.git(c.copia, 'config', 'remote.origin.pushurl', 'https://github.com/outra/pasta.git');
  assert.equal(
    codigoDeSaida(
      c.consultar({ ...pushMain, destinoPush: ['origin', 'https://github.com/outra/pasta.git'] }),
    ),
    0,
  );
  const pushBranch = {
    ...pushMain,
    entradaPush: `refs/heads/vj/trabalho ${hash} refs/heads/vj/trabalho ${hash}\n`,
  };
  assert.equal(codigoDeSaida(c.consultar(pushBranch)), 0);
  c.avancarMain();
  assert.equal(codigoDeSaida(c.consultar(pushBranch)), 1);
});

test('pré-push confere cada ponta enviada mesmo quando HEAD está em dia', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'branch', 'vj/atrasada');
  const antigo = c.git(c.copia, 'rev-parse', 'vj/atrasada').trim();
  c.avancarMain();
  c.git(c.copia, 'pull', '--ff-only', 'origin', 'main');
  c.git(c.copia, 'switch', '-c', 'vj/atualizada');
  const atual = c.git(c.copia, 'rev-parse', 'HEAD').trim();
  const resultado = c.consultar({
    modo: '--pre-push',
    destinoPush: ['origin', urlRepositorio],
    entradaPush: `refs/heads/vj/atualizada ${atual} refs/heads/vj/atualizada ${atual}\nrefs/heads/vj/atrasada ${antigo} refs/heads/vj/atrasada ${antigo}\n`,
  });
  assert.equal(resultado.atras, 0);
  assert.equal(codigoDeSaida(resultado), 1);
  assert.deepEqual(resultado.enviosAtrasados, [{ branch: 'vj/atrasada', atras: 1 }]);
  assert.match(
    formatarRelatorio(resultado),
    /^SINCRONIA: ATRASADA \(a branch enviada "vj\/atrasada" está 1 entregas atrás/,
  );
  assert.match(
    formatarRelatorio(resultado),
    /Na branch enviada "vj\/atrasada".*git merge origin\/main/,
  );
});

test('bypass é explícito nos modos automáticos e exigir, mas não no comando padrão', (t) => {
  const c = criarCenario(t);
  const ambiente = { ...c.ambiente, VIVELAS_SEM_CHECK: '1' };
  for (const modo of ['--pre-commit', '--pre-push', '--inicio', '--lembrete', '--exigir']) {
    const resultado = c.consultar({ modo, ambiente });
    assert.equal(codigoDeSaida(resultado), 0);
    assert.match(formatarRelatorio(resultado), /^SINCRONIA: NÃO CONFERIDA.*VIVELAS_SEM_CHECK=1/);
    assert.match(formatarRelatorio(resultado), /desativou esta checagem/);
  }
  assert.equal(c.chamadas.length, 0);
  writeFileSync(join(c.copia, 'trabalho.txt'), 'não deve passar\n');
  assert.equal(codigoDeSaida(c.consultar({ ambiente })), 1);
});

test('lembrete fica silencioso em dia, limita cada execução e reutiliza tentativas por dez minutos', (t) => {
  const c = criarCenario(t);
  const agora = Date.now();
  const resultado = c.consultar({ modo: '--lembrete', agora });
  assert.equal(formatarRelatorio(resultado), '');
  assert.equal(
    c.chamadas.some((chamada) => chamada.programa === 'gh'),
    false,
  );
  assert.ok(c.chamadas.every((chamada) => chamada.configuracao.timeout <= 4000));
  const fetches = () => c.chamadas.filter((chamada) => chamada.argumentos[0] === 'fetch').length;
  assert.equal(fetches(), 1);
  c.avancarMain();
  assert.equal(formatarRelatorio(c.consultar({ modo: '--lembrete', agora: agora + 599999 })), '');
  assert.equal(fetches(), 1);
  const atrasada = c.consultar({ modo: '--lembrete', agora: agora + 600001 });
  assert.equal(fetches(), 2);
  assert.equal(codigoDeSaida(atrasada), 0);
  assert.match(formatarRelatorio(atrasada), /^SINCRONIA: ATRASADA/);
  assert.ok(formatarRelatorio(atrasada).split('\n').length <= 3);
});

test('tentativa falha também entra no cache e nunca vira EM DIA', (t) => {
  const c = criarCenario(t);
  c.cortarRede();
  const agora = Date.now();
  c.consultar({ modo: '--lembrete', agora });
  const resultado = c.consultar({ modo: '--lembrete', agora: agora + 100 });
  assert.equal(decidirVeredito(resultado), 'NÃO CONFERIDA');
  assert.equal(formatarRelatorio(resultado), '');
  assert.equal(c.chamadas.filter((chamada) => chamada.argumentos[0] === 'fetch').length, 1);
  const diretorioGit = resolve(c.copia, c.git(c.copia, 'rev-parse', '--git-dir').trim());
  assert.equal(
    JSON.parse(readFileSync(join(diretorioGit, 'vivelas-sincronia.json'), 'utf8')).confirmada,
    false,
  );
});

test('lembrete respeita a reserva de outra sessão e recupera bloqueio abandonado', (t) => {
  const c = criarCenario(t);
  const diretorioGit = resolve(c.copia, c.git(c.copia, 'rev-parse', '--git-dir').trim());
  const caminhoCache = join(diretorioGit, 'vivelas-sincronia.json');
  const bloqueio = `${caminhoCache}.lock`;
  const agora = Date.now();
  writeFileSync(bloqueio, '');
  const duranteReserva = c.consultar({ modo: '--lembrete', agora });
  assert.equal(formatarRelatorio(duranteReserva), '');
  assert.equal(
    c.chamadas.some((chamada) => chamada.argumentos[0] === 'fetch'),
    false,
  );
  unlinkSync(bloqueio);
  assert.equal(decidirVeredito(c.consultar({ modo: '--lembrete', agora })), 'EM DIA');

  // Simula interrupção antes de registrar a tentativa, com bloqueio já vencido.
  unlinkSync(caminhoCache);
  writeFileSync(bloqueio, '');
  const antigo = new Date(agora - 600001);
  utimesSync(bloqueio, antigo, antigo);
  assert.equal(decidirVeredito(c.consultar({ modo: '--lembrete', agora })), 'NÃO CONFERIDA');
  assert.equal(c.chamadas.filter((chamada) => chamada.argumentos[0] === 'fetch').length, 1);
  assert.equal(
    decidirVeredito(c.consultar({ modo: '--lembrete', agora: agora + 600001 })),
    'EM DIA',
  );
  assert.equal(c.chamadas.filter((chamada) => chamada.argumentos[0] === 'fetch').length, 2);
});

test('worktree descobre seu git-dir e mantém cache separado da cópia principal', (t) => {
  const c = criarCenario(t);
  const worktree = join(c.pasta, 'outra arvore com espaços');
  c.git(c.copia, 'worktree', 'add', '-b', 'vj/worktree', worktree);
  c.consultar({ modo: '--lembrete' });
  const resultado = c.consultar({
    cwd: worktree,
    caminhoPacote: join(worktree, 'package.json'),
    modo: '--lembrete',
  });
  assert.equal(decidirVeredito(resultado), 'EM DIA');
  assert.equal(c.chamadas.filter((chamada) => chamada.argumentos[0] === 'fetch').length, 2);
  const diretorioGit = resolve(worktree, c.git(worktree, 'rev-parse', '--git-dir').trim());
  assert.equal(
    JSON.parse(readFileSync(join(diretorioGit, 'vivelas-sincronia.json'), 'utf8')).confirmada,
    true,
  );
});

test('consulta PRs do repositório único com título, autor, rascunho e coincidências', (t) => {
  const c = criarCenario(t);
  c.git(c.copia, 'switch', '-c', 'vj/trabalho');
  writeFileSync(join(c.copia, 'comum.txt'), 'trabalho local\n');
  const chamadasGh = [];
  const resultado = c.consultar({
    executar(programa, argumentos, opcoes) {
      if (programa !== 'gh') return execFileSync(programa, argumentos, opcoes);
      chamadasGh.push(argumentos);
      if (argumentos[0] === 'auth') return '';
      return JSON.stringify([
        {
          number: 12,
          title: 'Melhora a mesa',
          author: { login: 'pessoa' },
          isDraft: true,
          files: [{ path: 'comum.txt' }, { path: 'distinto.txt' }],
        },
      ]);
    },
  });
  assert.deepEqual(resultado.prs[0].coincidencias, ['comum.txt']);
  assert.ok(chamadasGh[1].includes('github.com/bessaslucas/vilas-e-velas'));
  assert.match(
    formatarRelatorio(resultado),
    /PR #12: "Melhora a mesa"; autor: pessoa; rascunho: sim; arquivos coincidentes: "comum.txt"/,
  );
});
