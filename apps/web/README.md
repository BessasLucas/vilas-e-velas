# Cliente de Vilas e Velas

Cliente React/TypeScript, com transporte online por WebSocket e partidas locais em Web Worker. O contrato está em `docs/cliente.md`; o estado da implementação e as lacunas de validação estão em `docs/cliente-notas.md`.

## Desenvolvimento

Na raiz do repositório, em dois terminais:

```sh
npm ci
npm run dev:servidor
npm run dev:web
```

A mesa abre em `http://127.0.0.1:5173`. O Vite encaminha `/api` e WebSocket ao Worker em `127.0.0.1:8787`. A identidade de desenvolvimento é derivada do nome; produção consulta `/api/eu` e usa a sessão do Cloudflare Access. O modo local não precisa do servidor.

```sh
npm run build:web
npm run verificar
npx playwright install chromium
npm run test:e2e
```

Os testes de navegador iniciam Vite e servidor, com migrações D1 locais. A bancada de cenários fica em `/test/cenarios.html?cenario=acoes` durante o desenvolvimento. Ela não entra no build de produção.

## Arte e transferência

```sh
npm run imagens --workspace @vivelas/web
npm run preview --workspace @vivelas/web
node apps/web/scripts/medir-transferencia.mjs
```

A medição usa o preview em `http://127.0.0.1:4173`, cache vazio, tela 375×812 em densidade 2 e rede de 1,6 Mbps/150 ms. Grava `test/transferencia.json` somente depois de renderizar a mesa. `MESA_URL` permite outro endereço. A geração de imagens lê os arquivos herdados sem alterá-los.

## Organização

- `transporte/`: interface comum; autoridade local isolada no Worker; reconexão e idempotência online.
- `armazem/`: fotografias recebidas, fila visual e prioridade de decisões obrigatórias.
- `mesa/`: mapa, gestos, alvos, mão, ações, placar e diário.
- `saguao/`: identidade, criação, convite, presença e histórico.
- `textos/`: catálogo de apresentação, eventos e erros.
- `test/`: partidas pelos controles e bancada determinística; sem atalhos de teste na aplicação publicada.

As referências visuais ainda precisam ser geradas e revisadas em um ambiente com navegador autorizado. Não são substituídas por imagens de exemplo.
