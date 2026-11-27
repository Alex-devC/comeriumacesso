# Relatório de validação — Etapa 02

## Correções da validação final — 27/11/2026

Esta seção registra a execução atual; as demais seções preservam o histórico da
entrega anterior. Não houve alteração de contratos, adaptadores, configuração
central, regras de saúde/prontidão ou funcionalidades da Etapa 01.

### Arquivos modificados nesta revisão

| Arquivo                                 | Motivo                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api/tests/production.smoke.cjs`        | Separar vivacidade 200, prontidão 200 com PostgreSQL real e prontidão 503 sem banco. O cenário positivo exige `DB_NAME` explícito terminado em `_test`; os negativos substituem a conexão herdada por loopback/porta livre fechada e credenciais fictícias. Verificar headers, corpos HTTP e logs sem credenciais, preservando JSON, CORS, 404 e ambiente inválido. |
| `api/tests/database.postgresql-spec.ts` | Preservar a proteção `_test`, orientar a disponibilização do banco quando necessário e confirmar via catálogo que o schema temporário foi removido no encerramento. Continuam dez cenários.                                                                                                                                                                         |
| `app/package.json`                      | Encaminhar `typecheck`, `lint`, `format:check`, `test:smoke` e `test:postgresql` à API, permitindo executar a validação a partir de `app/`, sem duplicar implementação/configuração.                                                                                                                                                                                |
| `api/README.md`, `app/README.md`        | Documentar os quatro smoke tests, o banco isolado obrigatório e os comandos de validação.                                                                                                                                                                                                                                                                           |
| `api/ETAPA-02-VALIDACAO.md`             | Registrar os resultados reais desta revisão.                                                                                                                                                                                                                                                                                                                        |

O build também regenerou `app/Build/`, `app/dist/` e `api/dist/` (artefatos
ignorados). Auxiliares e registros locais de validação ficam em `checks/`,
ignorado, sem persistir credenciais. Não foram adicionadas dependências nem
tabelas funcionais. Não foi feito push; alterações aguardam revisão.

### Resultados desta execução

Ambiente confirmado: Node.js 24.20.0, npm 11.12.0, PostgreSQL real 17.5.
As credenciais locais existentes foram injetadas apenas no ambiente dos processos
de validação, com `DB_NAME=comerium_acesso_test`; nenhum carregamento automático
de `.env` foi adicionado às suítes ou à aplicação.

| Comando                          | Resultado real                                                                                                        |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `npm run build` em `api/`        | Aprovado, saída 0.                                                                                                    |
| `npm run typecheck`              | Aprovado, saída 0.                                                                                                    |
| `npm run lint`                   | Aprovado, saída 0, zero avisos; reexecutado pela entrada de `app/`.                                                   |
| `npm run format:check`           | Aprovado, saída 0.                                                                                                    |
| `npm test`                       | 51 testes aprovados em quatro suítes, nenhum ignorado.                                                                |
| `npm run test:smoke`             | Quatro testes aprovados, nenhum ignorado; processo compilado em produção e prontidão positiva contra PostgreSQL real. |
| `npm run test:postgresql`        | Dez testes aprovados contra PostgreSQL real, nenhum ignorado.                                                         |
| `npm run build` em `app/`        | Aprovado, executável Windows reconstruído.                                                                            |
| `npm run test:package` em `app/` | Sete testes aprovados, nenhum ignorado.                                                                               |
| `rebuild_check`                  | Build e captura 1120×740 aprovados: “This would pass”.                                                                |

Também foram executados dois testes negativos da nova proteção do smoke:
`DB_NAME` ausente e `DB_NAME=comerium_acesso`. Ambos falharam com saída 1,
conforme esperado, antes de iniciar o processo HTTP do cenário positivo.
A primeira passagem de lint incluiu um auxiliar local de validação em `api/tmp/`
e apontou três erros nesse auxiliar. Ele foi movido para `checks/`; o lint foi
reexecutado e aprovado, sem relaxar regras ou alterar a configuração.

Os dez cenários de integração executados foram: conexão/instância/consulta real;
conexão recusada; credenciais incorretas (inclusive senha vazia); banco inexistente;
timeout com PostgreSQL real por proxy; commit; rollback; migração temporária,
status e reversão controlada; queda/recuperação da conexão no mesmo pool e
encerramento; HTTP ativo e prontidão 503 segura sem banco.

### Isolamento e limpeza confirmados

A consulta inicial de catálogo confirmou que `comerium_acesso_test` já existia.
Nenhum banco foi criado, apagado ou recriado. O banco `comerium_acesso` não existe
nesta instância; não houve conexão com ele nem alteração de seus dados.

Antes e depois dos testes e do build do pacote, o catálogo do banco de testes
apresentou zero schemas `test_<uuid>` e as mesmas duas tabelas técnicas
preexistentes em `public`: `kysely_migration` e `kysely_migration_lock`. Todos os
objetos temporários ficaram no schema com UUID; o encerramento removeu esse
schema e a consulta adicional da suíte confirmou sua ausência. As pastas de
migração temporárias também foram removidas. Nenhuma tabela funcional foi criada.

## Histórico da entrega anterior

Data: 27/11/2026. Ambiente: Windows, Node.js 24.20.0, npm 11.12.0 e PostgreSQL
17.5 local em localhost:5432. Não foi usado SQLite ou banco simulado para aprovar
integração PostgreSQL.

## Entrega e arquitetura

Contratos em `src/database/contracts/`; adaptador PostgreSQL real em
`src/database/adapters/postgresql/`, configuração central validada, instância
Kysely e pool `pg` compartilhados, transações, disponibilidade e hooks NestJS.
`mysql/` e `sqlserver/` contêm somente reservas. Schema funcional permanece vazio.

A prontidão exige bootstrap, adaptador inicializado e consulta real. Falha no
banco mantém HTTP ativo e produz 503 seguro em `/health/ready`; `/health` permanece 200. A integração verificou falha e retorno da rede na mesma aplicação/pool.
Logs técnicos não recebem credenciais, SQL, parâmetros ou erro bruto do driver.

Adicionados `kysely@0.28.20` (tipagem, dialeto, Migrator, CommonJS compatível com
configuração existente), `pg@8.23.1` (driver/pool) e `@types/pg@8.23.1` (dev).
Sem ORM adicional. Lockfile atualizado; instalação reportou zero vulnerabilidades.

CLI `db:migrate`, `db:migrate:status`, `db:migrate:down` com Migrator do Kysely.
Reversão exige development e `--confirm`. Migrações futuras serão versionadas em
pastas independentes por provedor. Não há migrações de negócio nem execução no
bootstrap. Uma migração temporária foi aplicada, consultada e revertida no banco
isolado; arquivo e tabela foram removidos ao final.

## Resultados reais

| Verificação                                   | Resultado                                                         |
| --------------------------------------------- | ----------------------------------------------------------------- |
| `npm run build` (API)                         | Aprovado                                                          |
| `npm run typecheck`                           | Aprovado                                                          |
| `npm run lint`                                | Aprovado, zero avisos                                             |
| `npm run format:check`                        | Aprovado                                                          |
| `npm test`                                    | 51 testes aprovados em 4 suítes; cenários da Etapa 01 preservados |
| `npm run test:smoke`                          | 3 testes aprovados em processo compilado de produção              |
| `npm run test:postgresql`                     | 10 testes aprovados contra PostgreSQL 17.5 real                   |
| `db:migrate:status`, `db:migrate`             | Executados no banco de teste; lista vazia, saída 0                |
| `db:migrate:down -- --confirm` em test        | Recusado como esperado, saída 1                                   |
| `db:migrate:down -- --confirm` em development | Executado no banco de teste, saída 0; sem migrações permanentes   |
| Build `app/`                                  | Executável Windows recompilado                                    |
| Testes do pacote e `rebuild_check`            | Aprovado                                                          |

O pacote Windows passou seus **7 testes**: endpoints reais sem Node no PATH,
ambiente inválido, captura com 120 frames, argumentos inválidos, captura com
banco indisponível, captura com porta ocupada e destino de imagem não gravável.
O teste de janela também passou: PNG 1120×740, 216 cores amostradas, janela
visível atrás das demais, sem receber foco e sem alterar a janela ativa.

O `rebuild_check` final aprovou **build** e **app-screenshot (1120×740)**,
com retorno “This would pass”. A imagem foi inspecionada: vivacidade 200 e
prontidão 503 aparecem corretamente, sem credenciais. Não há original em
`capture/` ou `reference/`, portanto semelhança visual com original não foi
verificada nem declarada aprovada.

Os 15 cenários obrigatórios estão cobertos pelos 10 testes de integração,
agrupando operações relacionadas: conexão válida, falha de conexão, senha
incorreta, banco ausente, timeout, disponibilidade, ciclo do pool, consulta,
commit, rollback, aplicação de migração, status, reversão controlada e health
com/sem banco. Timeout e interrupção são injetados por proxy TCP conectado ao
PostgreSQL real, sem interromper o serviço compartilhado da máquina.

Os testes unitários/HTTP usam dublê somente do contrato de disponibilidade; sua
aprovação não é apresentada como evidência de conectividade PostgreSQL. A suíte
real exige `DB_NAME` explícito com sufixo `_test` e falha sem banco acessível.

## Banco local, limpeza e pendências

O PostgreSQL respondeu com a credencial local fornecida no pedido. A consulta
em `pg_database` confirmou que `comerium_acesso` não existe. Ele não foi criado
automaticamente: o README contém o procedimento e
`CREATE DATABASE comerium_acesso;`. Até sua criação, a configuração padrão deve
retornar 503 na prontidão. Nenhum banco existente foi apagado ou recriado.

Foi criado uma vez o banco separado `comerium_acesso_test`, autorizado para a
integração. Schemas com UUID, tabelas de teste e arquivos temporários foram
removidos. Consulta final confirmou nenhum schema `test_<uuid>` residual. Somente
as duas tabelas técnicas do Kysely permanecem no banco de teste após a execução
explícita da CLI vazia. Não há tabelas de teste no desenvolvimento.

O `.env` local foi configurado com os valores solicitados e a senha validada;
`git check-ignore` confirmou sua proteção. O `.env.example` deixa a senha vazia.
Testes e produção continuam ignorando arquivos de ambiente.

O primeiro build do pacote encontrou EBUSY: uma instância antiga do executável,
iniciada antes desta tarefa, mantinha o arquivo aberto. Ela foi preservada; o
arquivo antigo foi movido para `app/shots/previous-comerium-acesso.bin` (ignorado)
e o novo build foi gerado no destino original. Reinicie instâncias antigas para
carregar a nova versão. Nenhum processo externo foi encerrado.

O primeiro `rebuild_check` aprovou o build, mas encontrou a porta 3000 ocupada
pela instância antiga. O modo de captura passou a escolher uma porta local livre
somente nessa situação, usando sua própria API real. O teste dedicado e o novo
`rebuild_check` passaram. A inicialização normal não recebeu fallback de porta.

## Arquivos criados ou alterados

- `api/package.json`, `api/package-lock.json`, `api/.env.example` e `.env` local
  ignorado.
- `api/src/config/environment.ts`, `environment.spec.ts`.
- `api/src/database/contracts/database.ts`, `database-unavailable.exception.ts`.
- `api/src/database/adapters/postgresql/postgresql.config.ts`,
  `postgresql.adapter.ts`, `postgresql.migrations.ts`.
- `api/src/database/database.module.ts`, `migrate.ts`.
- Reservas `.gitkeep` em `api/src/database/adapters/mysql/`, `sqlserver/` e
  `api/migrations/postgresql/`, `mysql/`, `sqlserver/`.
- `api/src/health/health.service.ts`, `health.controller.ts`, `health.module.ts`,
  `health.service.spec.ts`.
- `api/src/common/http-exception.filter.ts`.
- `api/tests/health.e2e-spec.ts`, `production.smoke.cjs`,
  `database.postgresql-spec.ts` e `api/jest.postgresql.config.cjs`.
- `api/README.md`, `api/src/database/README.md` e este relatório.
- `app/src/main.cjs` e `app/README.md`: captura independente quando a porta está
  ocupada e documentação do diagnóstico com PostgreSQL.
- `app/src/StatusWindow.cs`: diagnóstico existente aceita HTTP 503 real, indica
  falha visualmente e continua capturando; nenhum controle de negócio adicionado.
- `app/scripts/package.smoke.cjs`: preserva os testes existentes e acrescenta
  captura com banco indisponível e porta ocupada. Build regenerado em `app/Build/`
  e `app/dist/`.

Nenhuma funcionalidade ou tabela de negócio foi criada. Cliente, agente e UX não
foram modificados. Configurações TypeScript strict, ESLint, Prettier e política
de carregamento de ambientes foram preservadas. Etapa 03 não foi iniciada.

## Revalidação para versionamento

Os testes do pacote agora configuram explicitamente um banco local indisponível
e credenciais de teste: verificam `/health` com 200 e `/health/ready` com 503,
sem depender de credenciais herdadas da máquina. A conexão PostgreSQL válida
continua sendo verificada pela suíte de integração real.

Foi reproduzida uma conexão SASL rejeitada por senha vazia que deixava um socket
fora do controle do pool e impedia o encerramento natural do processo. O cliente
do adaptador agora encerra conexões rejeitadas usando a API pública do driver.
O cenário de senha vazia foi incluído no teste de credenciais incorretas. Um
processo separado confirmou a indisponibilidade e o encerramento natural após
`close()`, sem forçar sua saída.

Build, typecheck, lint, formatação, 51 testes da API e os 10 testes com PostgreSQL
real foram executados novamente e aprovados. O `.gitignore` da raiz também
protege caches, ambientes e registros locais do Craft Anything.
