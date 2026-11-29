# Regularização das Etapas 03 a 06

Execução em 29/11/2026, horário de São Paulo. API em `api/`, React em `cliente/`, documentação em `documentacao/` e README principal. Implementação e integração verificadas; entrega disponível para revisão independente. **Nenhum commit ou push foi realizado.**

## 1. Pendências encontradas inicialmente

- Startup conectava diretamente ao banco da aplicação, sem verificar/criar DB_NAME. Migrações obrigatórias e advisory lock já existiam.
- Limitador em memória consumia toda tentativa antes de validar credenciais; limites implícitos de 5 por conta e 25 por IP em 300 s; HTTP 429 sem tempo restante.
- Não havia gerenciador reutilizável de atalhos F2–F5. A dashboard já usava estados vazios e consultas reais de saúde.
- Relatório 05 ainda indicava banco/administrador pendentes; relatório 06 mantinha diagnóstico anterior 502, superado por revisão com 200. Documentação marcava as três correções como futuras.
- Git em main, alterações acumuladas das Etapas 03–06, sem commits intermediários. Inspecionados fontes, contratos, scripts e relatórios antes das edições; componentes existentes foram reutilizados.

## 2. Correções implementadas

**PostgreSQL:** validação de DB_NAME (identificador ASCII, até 63 caracteres), consulta parametrizada ao catálogo por banco de manutenção e criação somente quando ausente. Identificadores administrativos recebem delimitação segura, inclusive o proprietário DB_USER. O pool normal é aberto depois da confirmação/criação; as migrações pendentes terminam antes de liberar HTTP. Um advisory lock de sessão na manutenção coordena criadores; o lock existente do Migrator Kysely continua protegendo as migrações. Fechamento da conexão libera o lock também em falha. Timeouts impedem espera indefinida. Não há exclusão/recriação de banco, down ou reparo destrutivo no startup. A transação da tentativa de migração pode ser abortada pelo PostgreSQL em erro, sem executar migrações de reversão.

DB_ADMIN_DATABASE tem padrão postgres. DB_ADMIN_USER e DB_ADMIN_PASSWORD são opcionais e definidos juntos; sem eles, a manutenção usa DB_USER/DB_PASSWORD. Para criar, a credencial precisa de CREATEDB e permissão para atribuir DB_USER como proprietário. Falta de permissão ou indisponibilidade interrompe startup com mensagem sanitizada. Credenciais continuam somente no ambiente; `.env.example` não contém segredos. MySQL/MariaDB e SQL Server continuam sem implementação. Startup de teste recusa nomes sem sufixo `_test`.

**Login:** somente falhas 400/401 contam, inclusive formato inválido. Sucesso não consome tentativas e limpa falhas da conta, preservando o contador agregado do IP. Limites explícitos: 5 por usuário normalizado e 25 por IP, janela fixa de 300 segundos desde a primeira falha; configuráveis, com limite IP maior ou igual ao de usuário. Ao atingir um limite, tentativas seguintes aguardam sua expiração, inclusive com credenciais corretas. Tentativas já bloqueadas não estendem a janela. Requisições que compartilham IP ou conta são serializadas durante a validação, evitando excesso por concorrência. HTTP 429 retorna Retry-After e retryAfterSeconds; o cliente mostra os segundos sem refletir mensagens internas. Logs técnicos de sucesso/falha/bloqueio usam hashes dos identificadores, sem senhas e sem revelar existência de conta na resposta.

Os contadores continuam **em memória, locais à instância e reiniciados com a API**. Não existe proteção distribuída, Redis obrigatório ou auditoria persistente nesta entrega.

**Atalhos:** único gerenciador de keydown, com hook de registro/remoção por tela, contexto ativo, permissões obrigatórias, proteção de campos/editores, composição e repetição. Diálogos visíveis bloqueiam a tela de fundo e podem registrar comandos próprios. Ações assíncronas em andamento não se duplicam pelo mesmo registro/tecla. Catálogo F2 Novo, F3 Pesquisar, F4 Salvar e F5 Atualizar; Esc não foi adicionado. A dashboard registra F5 para repetir a conexão real sem reload, com indicação visual e aria-keyshortcuts. F2–F4 foram testados na infraestrutura, sem criar telas de negócio. [Guia de registro](ATALHOS.md).

**Dashboard e relatórios:** preservados temas/Design System e estados vazios; sem números de demonstração, pessoas, movimentações ou equipamentos simulados em produção. Traços indicam módulos não integrados; agente é “não verificado”. Fixtures sintéticas ficam exclusivamente nos testes. Relatórios 05/06 e os cinco documentos solicitados foram atualizados, distinguindo evidência histórica, revisão independente e esta rodada.

## 3. Arquivos criados e modificados nesta rodada

| Grupo | Arquivos |
|---|---|
| Criados — API | `api/src/database/adapters/postgresql/postgresql.bootstrap.ts`, `api/src/access/login-limiter.spec.ts`, `api/tests/bootstrap.postgresql-spec.ts`, `api/scripts/check-operational.cjs`, `api/scripts/review-git.cjs` |
| Modificados — configuração/startup | `api/.env.example`, `api/.prettierignore`, `api/eslint.config.mjs`, `api/src/config/environment.ts`, `api/src/config/environment.spec.ts`, `api/src/database/contracts/database.ts`, `api/src/database/database.module.ts`, `api/src/database/adapters/postgresql/postgresql.adapter.ts`, `api/src/database/adapters/postgresql/postgresql.config.ts`, `api/src/main.ts`, `api/src/application.ts` |
| Modificados — login/testes | `api/src/access/login-limiter.ts`, `api/src/access/access.controller.ts`, `api/src/access/access.spec.ts`, `api/src/common/http-exception.filter.ts`, `api/tests/access.e2e-spec.ts`, `api/tests/database.postgresql-spec.ts`, `api/tests/profiles.postgresql-spec.ts`, `api/scripts/test-client.cjs` |
| Criados — cliente | `cliente/src/shortcuts/shortcut-manager.ts`, `cliente/src/shortcuts/useShortcuts.ts`, `cliente/src/shortcuts/shortcuts.test.tsx` |
| Modificados — cliente | `cliente/src/features/dashboard/Dashboard.tsx`, `cliente/src/features/dashboard/Dashboard.test.tsx`, `cliente/src/features/auth/auth.service.ts`, `cliente/src/features/auth/auth.service.test.ts`, `cliente/e2e/auth-real.spec.ts` |
| Criados — documentação | `documentacao/ATALHOS.md`, este relatório |
| Modificados — documentação | `README.md`, `api/README.md`, `api/src/database/README.md`, `api/docs/HTTP-ETAPA-04.md`, `api/ETAPA-05-VALIDACAO.md`, `cliente/README.md`, `cliente/ETAPA-06-VALIDACAO.md`, `documentacao/README.md`, `documentacao/DECISOES-E-ACORDOS.md`, `documentacao/REQUISITOS-E-IDEIAS.md`, `documentacao/HISTORICO-ETAPAS.md` |

Ajustes de lint/Prettier excluem somente o cache local de validação `api/.cache/`, que já é ignorado pelo Git. Nenhuma dependência foi adicionada nesta rodada. Arquivos das etapas anteriores, inclusive seus lockfiles e migrações, permanecem no conjunto acumulado para revisão.

## 4. Testes executados e resultados finais exatos

Comandos npm executados como `npm.cmd` no Windows. Em comandos de banco abaixo, DB_NAME é uma variável do processo, nunca herdada do nome operacional no `.env`.

| Diretório | Comando/verificação | Resultado |
|---|---|---|
| api | `npm run build` | Aprovado |
| api | `npm run typecheck` | Aprovado |
| api | `npm run lint` | Aprovado, zero avisos |
| api | `npm run format:check` | Aprovado |
| api | `npm test` | 82 aprovados, 8 suítes, zero falhas/ignorados |
| api | `DB_NAME=comerium_acesso_test` + `npm run test:postgresql:local` | 57 aprovados, 5 suítes, zero falhas/ignorados; 85,381 s |
| api | `DB_NAME=comerium_acesso_test` + `npm run test:smoke:local` | Build e 4 testes aprovados, zero falhas/ignorados |
| cliente | `npm run build` | TypeScript dos dois projetos e Vite aprovados; 38 módulos |
| cliente | `npm run lint` | Aprovado, zero avisos |
| cliente | `npm test` | 68 aprovados, 8 arquivos, zero falhas/ignorados |
| api | `DB_NAME=comerium_acesso_test` + `node scripts/test-client.cjs` | 20 Playwright/Edge aprovados, zero falhas/ignorados; 36,4 s |
| api | `DB_NAME=comerium_acesso` + `node scripts/check-operational.cjs` | Health 200, readiness 200, identidade sem token 401; processo encerrado |
| raiz | `rebuild_check` | Build aprovado; programa inicia/desenha em 1120 × 740; “This would pass” |
| raiz | `git diff --check` / `node api/scripts/review-git.cjs` | Sem erros de whitespace; conferência de candidatos e segredos aprovada |

**231 testes automatizados aprovados**, sem somar reexecuções, verificações estáticas ou o diagnóstico HTTP. O helper tem 14 casos próprios e um caso adicional da dashboard; a mensagem de bloqueio tem teste específico. Os cinco casos do limitador cobrem sucesso repetido, limpeza de falhas da conta, expiração exata, usuário normalizado, IP, concorrência por IP/conta e falha interna que não consome tentativas. HTTP verifica Retry-After e segundos na resposta genérica.

Os 6 novos PostgreSQL cobrem criação ausente por dois startups concorrentes com migrações, preservação de banco existente/histórico, credencial sem CREATEDB sem HTTP, servidor indisponível sem HTTP, coordenação entre verificadores e recusa de identificador inseguro. A suíte de startup existente cobre pendentes, repetição, múltiplas migrações ordenadas, concorrência, falha de migração sem HTTP e preservação/recuperação. Os testes existentes de autorização, integridade e endpoints também passaram.

Falhas intermediárias foram corrigidas antes dos resultados finais: tipagem/lint dos novos testes; expectativa inicial de cinco migrações em vez das duas existentes (004/005); teste legado que esperava falha para banco ausente, comportamento agora substituído pela criação automática. A primeira execução desse teste legado criou um banco `missing_<UUID>`; o processo foi encerrado e somente esse banco foi removido, após conferir nome exato, OID observado e ausência de conexões. O teste agora usa servidor indisponível e o bootstrap de teste exige sufixo `_test`. O banco operacional e o banco compartilhado de teste não foram apagados/recriados. Uma falha de codificação intermediária nos textos foi corrigida e os documentos foram relidos em UTF-8.

## 5. Testes não executados ou ignorados

Nesta rodada, nenhuma suíte aplicável ficou ignorada ou pendente. Na revisão independente da Etapa 06 houve 12 Playwright aprovados e **8 ignorados, que não foram executados nem aprovados naquela revisão**. Agora os oito foram executados pelo runner isolado e integram os 20 aprovados. Os totais históricos de 49/52 Vitest e os 13 Playwright da Etapa 05 permanecem como registros históricos, sem substituírem os resultados atuais.

Não foi repetido login usando senha do administrador operacional: a senha não foi solicitada, redefinida ou usada em testes. O login operacional e a troca inicial já foram confirmados pelo responsável e estão documentados; a nova integração automatizada usa credenciais aleatórias de teste e API/PostgreSQL reais. Sessão persistente, infraestrutura distribuída, auditoria persistente e outros provedores não são entregas testadas ou declaradas concluídas.

## 6. Banco operacional e banco de teste

`comerium_acesso` existe no PostgreSQL configurado. Consulta somente de leitura confirmou histórico `004_organization` e `005_profiles`, um administrador ativo e troca inicial concluída (`must_change_password=false`). Startup do build atual contra esse banco terminou com saúde/prontidão 200. Não houve seed demonstrativo, redefinição de senha ou provisionamento duplicado. Dados existentes foram preservados.

`comerium_acesso_test` já existia e foi mantido. Scripts foram inspecionados antes da execução: os runners usuais exigem opt-in `_test` e usam schemas UUID; o runner do navegador exige o nome exato. A suíte nova exige o nome exato como opt-in, verifica previamente ausência no catálogo e só cria/remove seu banco UUID descartável e sua role temporária. Conferência final: zero bancos UUID descartáveis residuais, zero roles temporárias e zero schemas test_<UUID> no banco de teste. O banco do teste legado também foi removido. A limpeza não usa DROP FORCE nem atinge bancos preexistentes. Os nomes descartáveis e a role recebem finalidade explícita no código.

## 7. Validação integrada e encerramento

O runner iniciou a API compilada em 3001, aguardou readiness 200 depois das migrações e iniciou o frontend de produção em 5174 com proxy para essa API. Provisionou administrador sintético somente no schema isolado. Playwright executou credenciais inválidas/inativo, login válido, primeiro acesso, troca, revogação, logout, navegação protegida, contexto autorizado e responsividade/temas. F5 foi exercitado contra readiness real, mantendo dashboard e JWT em memória. A interface refletiu saúde/banco reais e tratou indisponibilidade de login sem criar sessão. Casos de erro visual controlado ficam nas fixtures, sem contaminar produção.

O runner encerrou seus dois processos e removeu seu schema ao terminar. Smoke tests e diagnóstico operacional encerraram seus próprios processos. Portas 3001/5174 foram conferidas ao final. Nenhum serviço preexistente foi encerrado para liberar portas. `rebuild_check` verifica o empacotador existente, não substitui a validação do React. Captura React desktop claro foi inspecionada visualmente; capturas das demais resoluções/temas foram geradas pelos testes e comparadas pelas asserções de layout.

## 8. Segurança dos candidatos e limites de diretórios

`api/.env` está ignorado e não rastreado. Inspecionados `git status`, diff/stat/name-status, arquivos não rastreados, ignorados e índice. Scanner local verifica nomes sensíveis/saídas geradas, padrões de chaves privadas/tokens/URLs com credenciais e correspondência com segredos do `.env`, sem imprimir valores. Para senhas curtas que também podem ser nomes técnicos, compara atribuições de credencial; segredos longos são comparados integralmente. Nenhuma ocorrência de segredo real foi identificada. Fixtures de teste não são credenciais operacionais. Essa conferência é uma inspeção do conjunto atual, não uma garantia sobre alterações futuras.

Dependências, `.env`, bancos, logs, caches, capturas e builds não estão preparados para Git. Saídas locais permanecem ignoradas. Não executar `git add .`: uma futura seleção deve se limitar a `README.md`, `api/`, `cliente/` e `documentacao/`, após nova conferência. Arquivos temporários `.craft-anything.tmp-*` podem aparecer transitoriamente na raiz por ação da ferramenta; não foram editados, excluídos ou selecionados. O relatório de segurança distingue esses temporários de alterações de fonte fora do escopo.

Nenhuma fonte em `app/`, `agente/` ou `UX/` foi editada. Conferência SHA-256 de 20 arquivos de fontes/referências presentes em app/ e UX/ antes/depois do rebuild manteve todos iguais; agente/ não existe nesta árvore. A ferramenta gera evidências/metadados e pode atualizar saídas ignoradas do empacotador em app/; não foi criada implementação paralela nem alterada configuração global. A exceção de ownership do Git foi aplicada por comando com `-c safe.directory=...`, sem gravar configuração.

## 9. Pendências que permanecem

- Revisão independente e autorização explícita antes de qualquer commit/push.
- Sessão persistente e inatividade; JWT do cliente permanece em memória e reload exige login.
- Auditoria persistente e proteção de login compartilhada entre instâncias.
- Módulos de negócio, indicadores operacionais reais, equipamentos/agentes/câmeras e personalização de atalhos.
- MySQL/MariaDB e SQL Server não implementados. F2–F4 só terão comandos visíveis quando os módulos correspondentes existirem.

## 10. Git e preparação para futura regularização

Branch **main**. HEAD: **0898c629ef08155e9fea77108f36d8b122191e02**, mensagem `feat: estrutura inicial do COMERIUM ACESSO e infraestrutura da API`. Referência local origin/main aponta ao mesmo hash; não houve consulta remota nova, commit ou push nesta execução. A árvore está com alterações acumuladas e arquivos não rastreados das Etapas 03–06, além desta regularização. O índice permanece vazio, sem staging.

Os diffs contra HEAD incluem trabalho anterior; não representam somente esta rodada. A regularização deve registrar o conjunto coerente disponível, após revisão, sem fabricar snapshots retroativos, apagar/reescrever arquivos ou simular commits separados por etapas passadas. Nenhum `git reset`, `rebase`, `clean`, commit ou push foi executado.

## 11. Confirmação final

Correções implementadas e verificadas, integração real executada e documentação atualizada. **Nenhum commit ou push foi realizado.** Trabalho encerrado para revisão independente e autorização explícita; nenhuma próxima etapa do produto foi iniciada.

## Anexo — inventário Git da árvore acumulada

Conferência: 128 arquivos alterados/não rastreados no escopo; 174 arquivos rastreados ou candidatos inspecionados no total; nenhum segredo identificado; zero fontes fora do escopo e índice vazio. O inventário inclui trabalho anterior, não apenas os arquivos editados nesta rodada.

### Diff estatístico contra HEAD (somente já rastreados)

```text
README.md                                          |  89 +++++-
 api/.env.example                                   |  15 +
 api/.prettierignore                                |   1 +
 api/README.md                                      | 306 ++++++---------------
 api/eslint.config.mjs                              |   6 +-
 api/jest.config.cjs                                |   1 +
 api/package-lock.json                              | 206 +++++++++++++-
 api/package.json                                   |   9 +-
 api/src/app.module.ts                              |   3 +-
 api/src/application.ts                             |   5 +-
 api/src/common/http-exception.filter.ts            |  16 +-
 api/src/common/request-logging.middleware.ts       |   3 +
 api/src/config/environment.spec.ts                 |  30 +-
 api/src/config/environment.ts                      |  35 ++-
 api/src/database/README.md                         | 130 +--------
 .../adapters/postgresql/postgresql.adapter.ts      |   5 +
 .../adapters/postgresql/postgresql.config.ts       |   9 +
 .../adapters/postgresql/postgresql.migrations.ts   |   2 +-
 api/src/database/contracts/database.ts             |   5 +-
 api/src/database/database.module.ts                |  14 +-
 api/src/main.ts                                    |   4 +-
 api/tests/database.postgresql-spec.ts              |  40 +--
 api/tests/health.e2e-spec.ts                       |   8 +-
 api/tests/production.smoke.cjs                     | 103 ++++---
 24 files changed, 611 insertions(+), 434 deletions(-)
```

### Arquivos acumulados para futura seleção explícita

```text
README.md
api/.env.example
api/.prettierignore
api/ETAPA-04-VALIDACAO.md
api/ETAPA-05-VALIDACAO.md
api/README.md
api/docs/HTTP-ETAPA-04.md
api/docs/MODELO-ETAPA-04.md
api/eslint.config.mjs
api/jest.config.cjs
api/migrations/postgresql/004_organization.js
api/migrations/postgresql/005_profiles.js
api/package-lock.json
api/package.json
api/scripts/check-operational.cjs
api/scripts/provision.ps1
api/scripts/review-git.cjs
api/scripts/test-client.cjs
api/scripts/test-isolated.cjs
api/scripts/validate-initial-local.cjs
api/src/access/access.controller.ts
api/src/access/access.module.ts
api/src/access/access.repository.ts
api/src/access/access.service.ts
api/src/access/access.spec.ts
api/src/access/auth.service.ts
api/src/access/dto.ts
api/src/access/jwt.guard.ts
api/src/access/login-limiter.spec.ts
api/src/access/login-limiter.ts
api/src/access/model.ts
api/src/access/password.service.ts
api/src/access/provision.ts
api/src/app.module.ts
api/src/application.ts
api/src/common/http-exception.filter.ts
api/src/common/request-logging.middleware.ts
api/src/config/environment.spec.ts
api/src/config/environment.ts
api/src/database/README.md
api/src/database/adapters/postgresql/access.repository.ts
api/src/database/adapters/postgresql/policy.repository.ts
api/src/database/adapters/postgresql/postgresql.adapter.ts
api/src/database/adapters/postgresql/postgresql.bootstrap.ts
api/src/database/adapters/postgresql/postgresql.config.ts
api/src/database/adapters/postgresql/postgresql.migrations.ts
api/src/database/contracts/database.ts
api/src/database/database.module.ts
api/src/database/startup-migrations.ts
api/src/main.ts
api/src/profiles/authorization.service.ts
api/src/profiles/authorization.spec.ts
api/src/profiles/dto.ts
api/src/profiles/import-conflict.exception.ts
api/src/profiles/model.ts
api/src/profiles/profiles.controller.ts
api/src/profiles/profiles.module.ts
api/src/profiles/profiles.service.ts
api/tests/access.e2e-spec.ts
api/tests/access.postgresql-spec.ts
api/tests/bootstrap.postgresql-spec.ts
api/tests/database.postgresql-spec.ts
api/tests/health.e2e-spec.ts
api/tests/policy.stub.ts
api/tests/production.smoke.cjs
api/tests/profiles.postgresql-spec.ts
api/tests/repository.stub.ts
api/tests/setup.cjs
api/tests/startup.postgresql-spec.ts
cliente/.env.example
cliente/.gitignore
cliente/.npmrc
cliente/DESIGN-SYSTEM.md
cliente/ETAPA-03.md
cliente/ETAPA-06-VALIDACAO.md
cliente/README.md
cliente/e2e/auth-real.spec.ts
cliente/e2e/dashboard.spec.ts
cliente/e2e/login.spec.ts
cliente/eslint.config.js
cliente/index.html
cliente/package-lock.json
cliente/package.json
cliente/playwright.config.ts
cliente/src/App.test.tsx
cliente/src/App.tsx
cliente/src/assets/comerium-acesso.png
cliente/src/components/layout/EquipmentDiagram.tsx
cliente/src/components/layout/InstitutionalPanel.tsx
cliente/src/components/ui/ConnectivityStatus.tsx
cliente/src/components/ui/EmptyState.tsx
cliente/src/components/ui/Icon.tsx
cliente/src/components/ui/Panel.tsx
cliente/src/config/environment.ts
cliente/src/config/settings.test.ts
cliente/src/config/settings.ts
cliente/src/features/auth/ChangePasswordForm.tsx
cliente/src/features/auth/ContextPicker.tsx
cliente/src/features/auth/LoginForm.tsx
cliente/src/features/auth/auth.service.test.ts
cliente/src/features/auth/auth.service.ts
cliente/src/features/auth/flow.test.tsx
cliente/src/features/dashboard/Dashboard.test.tsx
cliente/src/features/dashboard/Dashboard.tsx
cliente/src/hooks/useConnectivity.test.ts
cliente/src/hooks/useConnectivity.ts
cliente/src/hooks/useTheme.ts
cliente/src/main.tsx
cliente/src/services/connectivity.test.ts
cliente/src/services/connectivity.ts
cliente/src/services/http.ts
cliente/src/shortcuts/shortcut-manager.ts
cliente/src/shortcuts/shortcuts.test.tsx
cliente/src/shortcuts/useShortcuts.ts
cliente/src/styles/dashboard.css
cliente/src/styles/design-system.css
cliente/src/styles/global.css
cliente/src/test/setup.ts
cliente/src/types/connectivity.ts
cliente/tsconfig.json
cliente/tsconfig.node.json
cliente/vite.config.ts
documentacao/ATALHOS.md
documentacao/DECISOES-E-ACORDOS.md
documentacao/HISTORICO-ETAPAS.md
documentacao/README.md
documentacao/REGULARIZACAO-ETAPAS-03-A-06.md
documentacao/REQUISITOS-E-IDEIAS.md
```

### Ignorados relevantes conferidos

```text
!! .npm-cache/
!! api/.cache/
!! api/.env
!! api/.npm-cache/
!! api/coverage/
!! api/dist/
!! api/node_modules/
!! app/.npm-cache/
!! app/Build/
!! app/dist/
!! app/node_modules/
!! app/shots/
!! build-activity.log
!! capture/
!! checks/
!! cliente/.npm-cache/
!! cliente/dist/
!! cliente/node_modules/
!! cliente/test-results/
!! craft.json
!! feed.json
!! inbox/
!! investigation.cany/
!! pinned/
!! usage.json
```

O detalhamento local reproduzível de status/name-status/stat, índice e scanner fica em api/.cache/git-review.json (ignorado), gerado por node api/scripts/review-git.cjs. Artefatos temporários da ferramenta variam durante a sessão e não integram a seleção pretendida.
