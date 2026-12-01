import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repositorio = JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).repository;
const urlCanonica = typeof repositorio === 'string' ? repositorio : repositorio.url;

function executar(diretorio, ambiente, comando, argumentos, opcoes = {}) {
  const resultado = spawnSync(comando, argumentos, {
    cwd: diretorio,
    env: ambiente,
    encoding: 'utf8',
    timeout: 30_000,
    windowsHide: true,
    ...opcoes,
  });
  resultado.saida = `${resultado.stdout ?? ''}${resultado.stderr ?? ''}`;
  return resultado;
}

function exigirSucesso(resultado) {
  assert.ifError(resultado.error);
  assert.equal(resultado.status, 0, resultado.saida);
  return resultado.stdout.trim();
}

function prepararAmbiente(t) {
  const temporario = mkdtempSync(join(tmpdir(), 'vivelas ganchos '));
  t.after(() => rmSync(temporario, { recursive: true, force: true, maxRetries: 3 }));
  const ambiente = { ...process.env };
  for (const nome of Object.keys(ambiente)) {
    if (/^(GIT_|GH_|GITHUB_|VIVELAS_|npm_config_)/i.test(nome) || nome.toUpperCase() === 'CI') {
      delete ambiente[nome];
    }
  }
  const ferramentas = join(temporario, 'ferramentas');
  const configuracaoGh = join(temporario, 'configuracao gh');
  mkdirSync(ferramentas);
  mkdirSync(configuracaoGh);
  // Só o serviço externo é substituído: Git, instalação, commits e pushes são reais.
  writeFileSync(join(ferramentas, 'gh'), '#!/bin/sh\nexit 1\n');
  chmodSync(join(ferramentas, 'gh'), 0o755);
  writeFileSync(join(ferramentas, 'gh.cmd'), '@exit /b 1\r\n');
  const chavePath = Object.keys(ambiente).find((nome) => nome.toUpperCase() === 'PATH') ?? 'PATH';
  ambiente[chavePath] = `${ferramentas}${delimiter}${ambiente[chavePath] ?? ''}`;
  const configuracaoGit = join(temporario, 'gitconfig');
  writeFileSync(configuracaoGit, '');
  const configuracaoNpm = join(temporario, 'npmrc');
  const configuracaoGlobalNpm = join(temporario, 'npmrc-global');
  writeFileSync(configuracaoNpm, '');
  writeFileSync(configuracaoGlobalNpm, '');
  Object.assign(ambiente, {
    XDG_CONFIG_HOME: temporario,
    GH_CONFIG_DIR: configuracaoGh,
    GH_PROMPT_DISABLED: '1',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: configuracaoGit,
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: 'file',
    npm_config_userconfig: configuracaoNpm,
    npm_config_globalconfig: configuracaoGlobalNpm,
    npm_config_cache: join(temporario, 'cache npm'),
    npm_config_update_notifier: 'false',
  });
  return { temporario, ambiente, chavePath };
}

function copiarProjeto(diretorio) {
  mkdirSync(join(diretorio, 'scripts'), { recursive: true });
  for (const arquivo of ['instalar-ganchos.mjs', 'sincronia.mjs']) {
    cpSync(join(raiz, 'scripts', arquivo), join(diretorio, 'scripts', arquivo));
  }
  cpSync(join(raiz, '.githooks'), join(diretorio, '.githooks'), { recursive: true });
  mkdirSync(join(diretorio, '.claude'), { recursive: true });
  cpSync(join(raiz, '.claude/settings.json'), join(diretorio, '.claude/settings.json'));
  writeFileSync(join(diretorio, '.gitignore'), '.vivelas-local/\nnode_modules/\n');
  const pacote = {
    name: 'teste-dos-ganchos',
    version: '1.0.0',
    private: true,
    repository: repositorio,
    scripts: { prepare: 'node scripts/instalar-ganchos.mjs' },
  };
  writeFileSync(join(diretorio, 'package.json'), JSON.stringify(pacote, null, 2));
  writeFileSync(
    join(diretorio, 'package-lock.json'),
    JSON.stringify({
      name: pacote.name,
      version: pacote.version,
      lockfileVersion: 3,
      requires: true,
      packages: {
        '': { name: pacote.name, version: pacote.version, hasInstallScript: true },
      },
    }),
  );
}

function git(diretorio, ambiente, ...argumentos) {
  return executar(diretorio, ambiente, 'git', argumentos);
}

function configurarPessoa(diretorio, ambiente) {
  exigirSucesso(git(diretorio, ambiente, 'config', 'user.name', 'Pessoa do teste'));
  exigirSucesso(git(diretorio, ambiente, 'config', 'user.email', 'teste@example.invalid'));
  exigirSucesso(git(diretorio, ambiente, 'config', 'commit.gpgsign', 'false'));
}

function instalar(diretorio, ambiente) {
  const argumentos = ['ci', '--offline', '--no-audit', '--no-fund'];
  // npm_execpath evita depender de npm.cmd quando a suíte é chamada por npm no Windows.
  if (process.env.npm_execpath) {
    return executar(diretorio, ambiente, process.execPath, [
      process.env.npm_execpath,
      ...argumentos,
    ]);
  }
  return executar(
    diretorio,
    ambiente,
    process.platform === 'win32' ? 'npm.cmd' : 'npm',
    argumentos,
    {
      shell: process.platform === 'win32',
    },
  );
}

function criarRepositorio(t, { comInstalacao = true } = {}) {
  const contexto = prepararAmbiente(t);
  const { temporario, ambiente } = contexto;
  const remoto = join(temporario, 'remoto.git');
  const primeiro = join(temporario, 'primeiro clone com espacos');
  const segundo = join(temporario, 'segundo clone');
  exigirSucesso(git(temporario, ambiente, 'init', '--bare', '--initial-branch=main', remoto));
  exigirSucesso(git(remoto, ambiente, 'config', 'receive.denyDeleteCurrent', 'ignore'));
  exigirSucesso(git(temporario, ambiente, 'clone', remoto, primeiro));
  configurarPessoa(primeiro, ambiente);
  copiarProjeto(primeiro);
  exigirSucesso(git(primeiro, ambiente, 'add', '.'));
  exigirSucesso(git(primeiro, ambiente, 'commit', '-m', 'Criar base dos testes'));
  exigirSucesso(git(primeiro, ambiente, 'push', 'origin', 'main'));
  exigirSucesso(git(temporario, ambiente, 'clone', remoto, segundo));
  configurarPessoa(segundo, ambiente);
  for (const clone of [primeiro, segundo]) {
    exigirSucesso(git(clone, ambiente, 'config', 'remote.origin.url', urlCanonica));
    exigirSucesso(
      git(clone, ambiente, 'config', `url.${pathToFileURL(remoto).href}.insteadOf`, urlCanonica),
    );
  }
  if (comInstalacao) exigirSucesso(instalar(primeiro, ambiente));
  return { ...contexto, remoto, primeiro, segundo };
}

function referencia(diretorio, ambiente, ref = 'HEAD') {
  return exigirSucesso(git(diretorio, ambiente, 'rev-parse', ref));
}

function mudarArquivo(diretorio, ambiente, conteudo = 'Mudança de teste\n') {
  writeFileSync(join(diretorio, 'mudanca.txt'), conteudo);
  exigirSucesso(git(diretorio, ambiente, 'add', 'mudanca.txt'));
}

function criarFeature(contexto) {
  const { primeiro, ambiente } = contexto;
  exigirSucesso(git(primeiro, ambiente, 'switch', '-c', 'vj/teste'));
  mudarArquivo(primeiro, ambiente);
  exigirSucesso(git(primeiro, ambiente, 'commit', '-m', 'Adicionar mudança da tarefa'));
}

function exigirBloqueio(resultado) {
  assert.ifError(resultado.error);
  assert.notEqual(resultado.status, 0, resultado.saida);
}

test('npm ci instala ganchos que recusam commit na main limpa e com alterações', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t);
  assert.equal(
    exigirSucesso(git(primeiro, ambiente, 'config', '--local', 'core.hooksPath')),
    '.githooks',
  );
  assert.equal(exigirSucesso(git(primeiro, ambiente, 'status', '--porcelain')), '');
  const antes = referencia(primeiro, ambiente);
  const vazio = git(
    primeiro,
    ambiente,
    'commit',
    '--allow-empty',
    '-m',
    'Tentar commit vazio na main',
  );
  exigirBloqueio(vazio);
  assert.match(vazio.saida, /main/i);
  assert.equal(referencia(primeiro, ambiente), antes);

  mudarArquivo(primeiro, ambiente);
  const alterado = git(primeiro, ambiente, 'commit', '-m', 'Tentar commit na main');
  exigirBloqueio(alterado);
  assert.match(alterado.saida, /main/i);
  assert.equal(referencia(primeiro, ambiente), antes);
  assert.match(
    exigirSucesso(git(primeiro, ambiente, 'diff', '--cached', '--name-only')),
    /mudanca.txt/,
  );
});

test('commit e push reais passam numa feature em dia', (t) => {
  const contexto = criarRepositorio(t);
  const { primeiro, remoto, ambiente } = contexto;
  criarFeature(contexto);
  exigirSucesso(git(primeiro, ambiente, 'push', '-u', 'origin', 'vj/teste'));
  assert.equal(referencia(remoto, ambiente, 'refs/heads/vj/teste'), referencia(primeiro, ambiente));
});

test('pre-push recusa destinos main, incluindo feature:main e exclusão', (t) => {
  const contexto = criarRepositorio(t);
  const { primeiro, remoto, ambiente } = contexto;
  const antes = referencia(remoto, ambiente, 'refs/heads/main');
  criarFeature(contexto);
  for (const destino of ['vj/teste:main', ':main']) {
    const resultado = git(primeiro, ambiente, 'push', 'origin', destino);
    exigirBloqueio(resultado);
    assert.match(resultado.saida, /abra um pull request/i);
    assert.equal(referencia(remoto, ambiente, 'refs/heads/main'), antes);
  }
  exigirSucesso(git(primeiro, ambiente, 'switch', 'main'));
  exigirSucesso(
    git(
      primeiro,
      { ...ambiente, VIVELAS_SEM_CHECK: '1' },
      'commit',
      '--allow-empty',
      '-m',
      'Preparar push direto',
    ),
  );
  const direto = git(primeiro, ambiente, 'push', 'origin', 'main');
  exigirBloqueio(direto);
  assert.match(direto.saida, /abra um pull request/i);
  assert.equal(referencia(remoto, ambiente, 'refs/heads/main'), antes);
});

test('feature atrasada permite guardar commit, mas o push consulta a main e preserva a referência remota', (t) => {
  const contexto = criarRepositorio(t);
  const { primeiro, segundo, remoto, ambiente } = contexto;
  criarFeature(contexto);
  exigirSucesso(git(primeiro, ambiente, 'push', '-u', 'origin', 'vj/teste'));
  const antes = referencia(remoto, ambiente, 'refs/heads/vj/teste');
  mudarArquivo(primeiro, ambiente, 'Segunda mudança da tarefa\n');
  exigirSucesso(git(primeiro, ambiente, 'commit', '-m', 'Preparar mudança seguinte'));

  writeFileSync(join(segundo, 'mudanca-da-main.txt'), 'Mudança feita por outra pessoa\n');
  exigirSucesso(git(segundo, ambiente, 'add', 'mudanca-da-main.txt'));
  exigirSucesso(git(segundo, ambiente, 'commit', '-m', 'Atualizar base por outro clone'));
  exigirSucesso(git(segundo, ambiente, 'push', 'origin', 'main'));

  mudarArquivo(primeiro, ambiente, 'Guardar trabalho antes de integrar a main\n');
  exigirSucesso(
    git(primeiro, ambiente, 'commit', '-m', 'Preservar trabalho antes de integrar a main'),
  );

  const resultado = git(primeiro, ambiente, 'push', 'origin', 'vj/teste');
  exigirBloqueio(resultado);
  assert.match(resultado.saida, /main/i);
  assert.equal(referencia(remoto, ambiente, 'refs/heads/vj/teste'), antes);

  const ignorado = git(
    primeiro,
    { ...ambiente, VIVELAS_SEM_CHECK: '1' },
    'push',
    'origin',
    'vj/teste',
  );
  exigirSucesso(ignorado);
  assert.match(ignorado.saida, /VIVELAS_SEM_CHECK|bypass|ignorad|desativad/i);
  assert.equal(referencia(remoto, ambiente, 'refs/heads/vj/teste'), referencia(primeiro, ambiente));
});

test('pre-push verifica a ponta enviada mesmo quando a branch atual está em dia', (t) => {
  const contexto = criarRepositorio(t);
  const { primeiro, segundo, remoto, ambiente } = contexto;
  criarFeature(contexto);
  exigirSucesso(git(primeiro, ambiente, 'push', '-u', 'origin', 'vj/teste'));
  const antes = referencia(remoto, ambiente, 'refs/heads/vj/teste');
  mudarArquivo(primeiro, ambiente, 'Mudança que ainda será enviada\n');
  exigirSucesso(git(primeiro, ambiente, 'commit', '-m', 'Preparar outra ponta para enviar'));

  exigirSucesso(
    git(segundo, ambiente, 'commit', '--allow-empty', '-m', 'Avançar a main no outro clone'),
  );
  exigirSucesso(git(segundo, ambiente, 'push', 'origin', 'main'));
  exigirSucesso(git(primeiro, ambiente, 'fetch', 'origin'));
  exigirSucesso(git(primeiro, ambiente, 'switch', '-c', 'vj/atualizada', 'origin/main'));
  assert.equal(referencia(primeiro, ambiente), referencia(remoto, ambiente, 'refs/heads/main'));

  const resultado = git(primeiro, ambiente, 'push', 'origin', 'vj/teste');
  exigirBloqueio(resultado);
  assert.match(resultado.saida, /main/i);
  assert.equal(referencia(remoto, ambiente, 'refs/heads/vj/teste'), antes);
});

test('bypass explícito permite commit na main e avisa no gancho', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t);
  const antes = referencia(primeiro, ambiente);
  const resultado = git(
    primeiro,
    { ...ambiente, VIVELAS_SEM_CHECK: '1' },
    'commit',
    '--allow-empty',
    '-m',
    'Usar exceção explícita do teste',
  );
  exigirSucesso(resultado);
  assert.match(resultado.saida, /VIVELAS_SEM_CHECK|bypass|ignorad|desativad/i);
  assert.notEqual(referencia(primeiro, ambiente), antes);
});

test('npm ci fora de Git continua funcionando', (t) => {
  const { temporario, ambiente } = prepararAmbiente(t);
  const diretorio = join(temporario, 'copia sem git');
  copiarProjeto(diretorio);
  exigirSucesso(instalar(diretorio, ambiente));
  assert.equal(existsSync(join(diretorio, '.git')), false);
});

test('prepare em CI não instala nem substitui ganchos locais', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t, { comInstalacao: false });
  exigirSucesso(git(primeiro, ambiente, 'config', 'core.hooksPath', 'ganchos-da-pessoa'));
  exigirSucesso(instalar(primeiro, { ...ambiente, CI: 'true' }));
  assert.equal(
    exigirSucesso(git(primeiro, ambiente, 'config', '--local', 'core.hooksPath')),
    'ganchos-da-pessoa',
  );
});

test('CI=false e CI=0 permitem instalar pelo prepare', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t, { comInstalacao: false });
  for (const ci of ['false', '0']) {
    exigirSucesso(instalar(primeiro, { ...ambiente, CI: ci }));
    assert.equal(
      exigirSucesso(git(primeiro, ambiente, 'config', '--local', 'core.hooksPath')),
      '.githooks',
    );
    exigirSucesso(git(primeiro, ambiente, 'config', '--unset', 'core.hooksPath'));
  }
});

test('instalador sem Git no PATH termina com sucesso sem alterar configuração', (t) => {
  const { primeiro, ambiente, chavePath } = criarRepositorio(t, { comInstalacao: false });
  exigirSucesso(
    executar(primeiro, { ...ambiente, [chavePath]: '' }, process.execPath, [
      'scripts/instalar-ganchos.mjs',
    ]),
  );
  assert.equal(git(primeiro, ambiente, 'config', '--local', '--get', 'core.hooksPath').status, 1);
});

test('configuração Git bloqueada não faz npm ci falhar', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t, { comInstalacao: false });
  writeFileSync(join(primeiro, '.git/config.lock'), 'Bloqueio de teste\n');
  exigirSucesso(instalar(primeiro, ambiente));
  assert.equal(git(primeiro, ambiente, 'config', '--local', '--get', 'core.hooksPath').status, 1);
});

test('prepare de uma cópia ZIP dentro de outro Git não altera o repositório pai', (t) => {
  const { primeiro, ambiente } = criarRepositorio(t, { comInstalacao: false });
  exigirSucesso(git(primeiro, ambiente, 'config', 'core.hooksPath', 'ganchos-do-pai'));
  const copia = join(primeiro, 'copia zip');
  copiarProjeto(copia);
  exigirSucesso(instalar(copia, ambiente));
  assert.equal(
    exigirSucesso(git(primeiro, ambiente, 'config', '--local', 'core.hooksPath')),
    'ganchos-do-pai',
  );
  assert.equal(existsSync(join(copia, '.git')), false);
});

test('instalador resolve a raiz pelo script e funciona em worktree', (t) => {
  const { primeiro, temporario, ambiente } = criarRepositorio(t, { comInstalacao: false });
  const worktree = join(temporario, 'arvore de trabalho');
  exigirSucesso(git(primeiro, ambiente, 'worktree', 'add', '-b', 'vj/worktree', worktree));
  const subpasta = join(worktree, 'pasta com espacos');
  mkdirSync(subpasta);
  exigirSucesso(
    executar(subpasta, ambiente, process.execPath, [
      join(worktree, 'scripts/instalar-ganchos.mjs'),
    ]),
  );
  assert.equal(
    exigirSucesso(git(worktree, ambiente, 'config', '--local', 'core.hooksPath')),
    '.githooks',
  );
  exigirSucesso(
    git(worktree, ambiente, 'commit', '--allow-empty', '-m', 'Validar gancho na worktree'),
  );
});

test('ganchos de sessão executam da subpasta com espaços e link simbólico no caminho do projeto', (t) => {
  const contexto = criarRepositorio(t);
  const { primeiro, temporario, ambiente } = contexto;
  const shell = executar(primeiro, ambiente, 'sh', ['-c', 'exit 0']);
  if (shell.error?.code === 'ENOENT') {
    t.skip('O teste dos comandos de sessão precisa de sh, incluído no Git Bash para Windows.');
    return;
  }
  exigirSucesso(shell);
  criarFeature(contexto);
  const subpasta = join(primeiro, 'subpasta com espacos');
  mkdirSync(subpasta);
  const atalho = join(temporario, 'atalho do projeto');
  symlinkSync(primeiro, atalho, 'junction');
  const configuracao = JSON.parse(readFileSync(join(primeiro, '.claude/settings.json'), 'utf8'));
  for (const evento of ['SessionStart', 'UserPromptSubmit']) {
    const comandos = configuracao.hooks[evento].flatMap((grupo) => grupo.hooks);
    assert.ok(comandos.length > 0, `${evento} precisa ter um gancho executável`);
    for (const gancho of comandos) {
      assert.equal(gancho.type, 'command');
      const resultado = executar(
        subpasta,
        { ...ambiente, CLAUDE_PROJECT_DIR: atalho },
        'sh',
        ['-c', gancho.command],
        {
          input: '{}',
        },
      );
      exigirSucesso(resultado);
      if (evento === 'SessionStart') {
        assert.match(resultado.saida, /SINCRONIA: EM DIA/);
        assert.match(resultado.saida, /Branch: "vj\/teste"/);
      } else {
        assert.equal(resultado.saida, '');
      }
    }
  }
});
