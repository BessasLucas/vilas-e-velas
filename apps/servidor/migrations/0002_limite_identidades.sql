-- Contadores transitórios. A chave resume IP e janela; nunca contém o endereço bruto.
CREATE TABLE limites_identidades (
  chave TEXT PRIMARY KEY,
  quantidade INTEGER NOT NULL CHECK (quantidade > 0),
  expira_em INTEGER NOT NULL
);
CREATE INDEX limites_identidades_expiracao ON limites_identidades(expira_em);
