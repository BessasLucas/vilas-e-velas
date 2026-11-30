CREATE TABLE usuarios (
  id TEXT PRIMARY KEY,
  provedor TEXT NOT NULL,
  sujeito TEXT NOT NULL,
  email TEXT NOT NULL,
  nome TEXT NOT NULL,
  criado_em INTEGER NOT NULL,
  visto_em INTEGER NOT NULL,
  UNIQUE (provedor, sujeito)
);

CREATE TABLE partidas (
  id TEXT PRIMARY KEY,
  codigo TEXT NOT NULL UNIQUE,
  estado TEXT NOT NULL CHECK (estado IN ('sala', 'em_jogo', 'encerrada', 'abandonada')),
  regras_id TEXT NOT NULL,
  regras_versao INTEGER NOT NULL,
  modulos TEXT NOT NULL,
  opcoes TEXT NOT NULL,
  anfitriao TEXT NOT NULL REFERENCES usuarios(id),
  criada_em INTEGER NOT NULL,
  iniciada_em INTEGER,
  encerrada_em INTEGER,
  vencedor TEXT REFERENCES usuarios(id)
);
CREATE INDEX partidas_do_anfitriao ON partidas(anfitriao, estado);

CREATE TABLE partida_jogadores (
  partida TEXT NOT NULL REFERENCES partidas(id) ON DELETE CASCADE,
  assento INTEGER NOT NULL,
  usuario TEXT REFERENCES usuarios(id),
  nome TEXT NOT NULL,
  cor TEXT NOT NULL,
  pontos INTEGER,
  resultado TEXT,
  PRIMARY KEY (partida, assento)
);
CREATE INDEX partidas_do_usuario ON partida_jogadores(usuario, partida);

CREATE TABLE partida_arquivo (
  partida TEXT PRIMARY KEY REFERENCES partidas(id) ON DELETE CASCADE,
  versao_esquema INTEGER NOT NULL,
  config TEXT NOT NULL,
  sementes TEXT NOT NULL,
  comandos TEXT NOT NULL
);
