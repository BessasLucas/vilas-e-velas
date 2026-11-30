CREATE TABLE IF NOT EXISTS salas (
    codigo TEXT PRIMARY KEY,
    formato TEXT NOT NULL,
    revisao INTEGER NOT NULL,
    fundador_hash TEXT,
    assentos TEXT NOT NULL,
    estado TEXT,
    expira INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS salas_por_fundador ON salas(fundador_hash);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS salas_por_expiracao ON salas(expira);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS comandos (
    codigo TEXT NOT NULL REFERENCES salas(codigo) ON DELETE CASCADE,
    assento INTEGER NOT NULL,
    id TEXT NOT NULL,
    assinatura TEXT NOT NULL,
    revisao INTEGER NOT NULL,
    PRIMARY KEY (codigo, assento, id),
    UNIQUE (codigo, revisao)
);
