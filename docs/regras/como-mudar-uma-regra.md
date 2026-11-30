# Como mudar uma regra

## 1. Antes de começar

Confirme com o dono do jogo, em linguagem de jogo, o comportamento atual e o desejado. Feche exemplos concretos: quanto custa, quando vale, quem pode fazer e o que acontece nos limites.

Leia `docs/motor.md` e use seu vocabulário. O código herdado (`js/`, `expedicao/`, `online/` e `testes/`) está congelado: não o adapte à regra nova. Pela regra 4 do `AGENTS.md`, qualquer mudança de regra ou número publica uma edição nova. Nunca altere uma edição já publicada.

## 2. Mudar um número ou uma regra

Crie `packages/conteudo/src/regras/classico-v<N+1>.ts` a partir da edição atual. Sobrescreva só os dados que mudam. `classico-v2.ts`, por exemplo, preserva a edição anterior e troca os custos:

```ts
export const classicoV2: ConjuntoRegras = congelar({
  ...classicoV1,
  versao: 2,
  definicoes: {
    ...classicoV1.definicoes,
    base: { ...classicoV1.definicoes.base, tecnologias: { /* novos custos */ } },
  },
});
```

Em `packages/conteudo/src/index.ts`, exporte e importe o novo conjunto e acrescente-o a `registroRegras`, sem retirar os anteriores: `classico: { 1: classicoV1, 2: classicoV2, 3: classicoV3 }`. `resolverRegrasAtuais('classico')` escolhe a maior chave desse registro; é assim que partidas novas passam à edição nova. Acrescente também os testes do registro em `packages/conteudo/src/index.test.ts`.

Uma partida em andamento conserva `estado.regras.versao` e continua resolvida por `resolverRegras({ id, versao })`. Ela não muda de edição.

## 3. Proteger a edição com testes

A paridade compara o motor novo com o jogo herdado. Como o herdado não receberá outra edição, o arnês fica preso à edição 2: `packages/motor/test/paridade/partidas.ts` cria explicitamente `{ id: 'classico', versao: 2, modulos }`. Não passe a paridade para a edição 3 e não altere o herdado para fazê-la passar.

Proteja a edição nova de duas formas:

1. Escreva casos legíveis em `packages/motor/test/regras/`, cobrindo a diferença e a preservação das edições antigas. Use `edicao2.test.ts` como modelo.
2. Faça a edição nova passar pelos testes de contrato e propriedade existentes, em especial `packages/motor/test/contrato.test.ts`; estenda a parametrização quando o teste ainda usar uma versão fixa.

Antes de uma edição perder outra proteção, grave partidas completas e imutáveis com configuração, sementes, comandos e SHA-256 final. O modelo está em `packages/motor/test/reproducao-v1/` e é conferido por `packages/motor/test/reproducao-v1.test.ts`. Uma divergência deve ser investigada: nunca regenere o resultado esperado apenas para o teste passar.

## 4. Quando a mudança exige comportamento novo

Se não bastar trocar dados, implemente o comportamento no módulo correspondente de `packages/motor/src/modulos/`. O motor continua puro, e números continuam em `packages/conteudo`.

Ligue o caminho novo por um dado em `definicoes` da edição nova. O módulo deve consultar esse dado; edições antigas precisam seguir pelo caminho anterior e produzir resultados idênticos. Registre toda diferença intencional em relação ao herdado em `docs/regras/desvios-do-legado.md`, com o motivo e o tratamento de teste.

## 5. Mudar o mapa

Parâmetros de mapa ficam em `packages/conteudo/src/mapas/`. Um estilo real de `estilos-v1.ts` é:

```ts
terraFirme: { ...comuns, id: 'terraFirme', principal: 3.4 },
```

Confira que todos os jogadores conseguem concluir a fundação nos formatos `pequeno`, `medio` e `grande`. `packages/motor/test/regras/preparacao-estilos.test.ts` cobre quatro jogadores, seis estilos, três formatos e vinte sementes por combinação; estenda-o para os dados novos. Nome e descrição mostrados ao jogador ficam em `apps/web/src/textos/`, hoje em `index.ts`, nunca no conteúdo ou no motor.

## 6. Mudar um bot

Trabalhe em `packages/bots`. Existem os níveis `facil`, `normal` e `dificil`; todos decidem somente com `visao`, ações legais e o sorteio recebido. O bot não pode receber `Estado`, o RNG real nem segredos de rivais.

Meça força com sementes independentes e assentos alternados, e meça CPU antes de escolher um orçamento:

```sh
npm run medir:cpu --workspace @vivelas/bots
CONFRONTO_BOTS=normal INICIO_BOTS=1000 PARTIDAS_BOTS=128 npm run medir:forca --workspace @vivelas/bots
CONFRONTO_BOTS=dificil INICIO_BOTS=2000 PARTIDAS_BOTS=128 npm run medir:forca --workspace @vivelas/bots
```

Os critérios e limites dessas medições estão em `packages/bots/README.md`.

## 7. Se mudou o estado guardado

Uma mudança no formato de `Estado` exige nova `versaoEsquema`. Atualize o estado criado em `packages/motor/src/nucleo.ts`, a validação em `packages/motor/src/migracoes-validacao.ts` e a cadeia de `migrar` em `packages/motor/src/migracoes.ts`. A migração deve avançar uma versão, preservar a edição de regras gravada e não inventar dados que o instantâneo antigo não contém. Cubra a migração, a identidade da versão atual e um instantâneo real da versão anterior em `packages/motor/test/migracoes.test.ts`.

## 8. Fechar a mudança

Execute `npm run verificar`. Rode também a paridade longa quando tocar no motor, no gerador de mapas ou em código compartilhado capaz de alterar a edição 2:

```sh
PARIDADE_PARTIDAS=5000 ./node_modules/.bin/vitest run packages/motor/test/paridade/lote-*.test.ts
```

Uma mudança apenas nos dados da edição 3 não entra nesse arnês; seus testes de exemplo e de contrato são a proteção correta. Mudança de tela é outro trabalho: siga `docs/cliente.md`.
