# Desvios intencionais do motor novo

O oráculo permanece em `js/regras.js`, `js/tabuleiro.js` e `online/motor.cjs`, sem alterações. Qualquer diferença fora desta lista é uma regressão. Os casos conhecidos que continuam iguais estão em [achados-do-legado.md](achados-do-legado.md).

| Desvio | Comportamento novo e motivo | Tratamento no arnês |
|---|---|---|
| D1 — fundação sem produção | A Casa inicial precisa tocar ao menos um terreno produtor. Consulta e comando recusam pontos que só tocam Deserto, evitando a partida improdutiva da semente 46 no mapa pequeno. | Teste direto compara a aceitação herdada com a recusa nova. Partidas sorteiam apenas alvos novos. |
| D2 — ilhota na preparação | O comando também recusa ilhota, como já faziam a interface e o servidor antigos. | Teste direto prova a diferença do comando local; nenhum alvo desses entra no sorteio normal. |
| D3 — respostas de troca | Todas começam pendentes. Somente o próprio jogador responde; aceitar sem os recursos pedidos é recusado. Não se deduz a mão alheia pela recusa automática. | Após a proposta antiga, `respostas.fill(null)` reproduz a normalização do servidor herdado. Teste direto conserva evidência do antes/depois. |
| D4 — duas sementes | `mapa` é pública e gera apenas a geografia; `jogo` gera baralho, dados, roubos, sinais e contratos. | Reconstrói o baralho na ordem original de cartas, embaralha com a semente privada, substitui `rng` e regenera os contratos iniciais depois do baralho. Não apenas reembaralha um baralho já misturado. |
| D5 — eventos | Não há frases ou histórico dentro do estado. Cada comando retorna eventos discriminados, com conteúdo público ou restrito. O primeiro evento retornado tem número zero. | Omite `registro`, `diario`, `eventos` da comparação estrutural; cada frase nova exige evento correspondente, com parâmetros e conteúdo conferidos em `paridade/eventos.ts`. |
| D6 — estatísticas | `produzido`, `gasto`, `despejado` pertencem à fatia `estatisticas`, habilitada no clássico. Não integram o jogador do núcleo nem a visão dos rivais. | Traduz esses campos do jogador antigo para a fatia correspondente e compara todos os contadores. |
| D7 — consultas puras | Movimento de Barco considera a origem ignorada como parâmetro de consulta; nunca retira e recoloca uma peça temporariamente. | Testes congelam profundamente os argumentos de todas as consultas e comparam o estado anterior. |
| D8 — ausência e relógio | `pendencias` identifica quem deve agir; `acaoPadrao` retorna a intenção `{tipo:'padrao',jogador}`. O sorteio e sua gravação no gerador só acontecem em `aplicar`. | `padrao` não entra na paridade. Testes de progresso, replay e serialização cobrem esses comandos. |

A ação padrão resolve uma decisão por aplicação. Recusa a troca do rival ou cancela a própria; descarta recursos sorteados; sorteia fundação, ligação, terreno da cavalaria, vítima, recurso ou terreno da Safra; rola dados em `rolar` e encerra em `acoes`. Uma cavalaria com um único alvo executa o roubo automático do legado; com vários, a próxima pendência escolhe a vítima. A sequência mínima passa por `acoes` antes de encerrar.

O comando `padrao` aparece em `acoesLegais` para preservar a promessa de que todo comando aceito está representado na consulta. Os demais comandos mantêm parâmetros nomeados. Nenhuma consulta avança `rng`.
