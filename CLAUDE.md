# Vilas e Velas

As regras do repositório estão em @AGENTS.md. Arquitetura em `docs/arquitetura.md`; contrato do motor em `docs/motor.md`.

## Papel do Claude neste projeto

Claude orquestra e revisa; o Codex executa.

- Trabalho importante (motor, servidor, arquitetura, qualquer coisa gráfica ou de interface): `codex exec -m gpt-6-astra -c model_reasoning_effort='"ultra"'`.
- Trabalho menor (andaime, ajustes mecânicos, documentação): `codex exec -m gpt-5.6-sol -c model_reasoning_effort='"medium"'`.
- O plugin `codex:rescue` não aceita o esforço `ultra`; chame o `codex exec` direto, em segundo plano, com a tarefa num arquivo e `-o` para a resposta final.
- Um executor por vez escrevendo no mesmo checkout.
- Toda entrega é revisada: ler o diff, rodar `npm run verificar`, e para interface abrir em 375×812 antes de aceitar.
