# Reproduções do clássico v1

Gravadas antes de qualquer alteração de produção do T5. `git diff cde6551 HEAD -- packages/motor packages/conteudo` estava vazio; o motor e os dados eram os de `cde6551`.

Cada JSON conserva configuração, sementes, comandos completos, vencedor, turno final e SHA-256 do estado inteiro com chaves ordenadas. O teste remove apenas os acréscimos estruturais do esquema 2 (estilo e estatísticas novas) e volta o marcador de esquema a 1. Nenhum recurso, carta, peça, gerador, contador antigo ou sequência de evento é omitido.

O gerador `gravar.ts` recusa o esquema 2. Ele documenta a origem das amostras e não roda nos testes. Não regenere os arquivos esperados após uma mudança: uma divergência precisa ser investigada.

| Caso                    | Comandos | SHA-256 original                                                   |
| ----------------------- | -------: | ------------------------------------------------------------------ |
| grande-bando-contratos  |      570 | `6d10339a471162ba91401a3309d6672b1539e268422769c1fd4b19a17897da1c` |
| grande-bando            |      580 | `ef22fd3fb03a9b2627d771f68c975411a346d56a72e1773c4756ea5b71441884` |
| grande-base             |      656 | `6df82e56b8b3dd86e6cf75cfebc971602d675fe1e805f7483e628b64c5f6b9a1` |
| grande-contratos        |      461 | `28c7093e321a743491cf30c628116a887a6187c4e69d865fc69e2888d4d02122` |
| medio-bando-contratos   |      414 | `0832887dee121934d889111ee987f4e1e17f9ceea787838b1fb34e95137fd152` |
| medio-bando             |      420 | `ced2af34fd2548ae0663c84ef1efe3c3b04724bb1a2cd75646a6781ed2b26a51` |
| medio-base              |      484 | `05d7c3d4ab36d610150011cb93ad075bb81e259d4fd2211f97d6d8d233a37cac` |
| medio-contratos         |      363 | `eff02438c1dacf8a5368ed7e5911844268a57e838adf7da1a45e4f3cffdab09e` |
| pequeno-bando-contratos |      483 | `c109833bf1dbb06d6a1af58d37e04cbc4e5c33b15541f4f1109f46ed8c9062a4` |
| pequeno-bando           |      719 | `f58b93675bcfb066acfc6ac31c763971fd41cef9477c545681fcb782e5cf7f8c` |
| pequeno-base            |      619 | `1f5c748358fe39afaba92f8ebcd8b85505ff71aa900dbd86ce43ff13e2bcc340` |
| pequeno-contratos       |      642 | `d9234883541ae17483c9ec60ad5f11201dae422f7156e514ae6f579f5602450f` |
