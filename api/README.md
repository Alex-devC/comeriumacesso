# COMERIUM ACESSO — API / Etapa 04 revisada

API NestJS 11, TypeScript strict, Zod, Kysely e PostgreSQL real. Requer Node 24, npm 11 e PostgreSQL 15+ (validado em 17). Não há suporte funcional a outros bancos.

## Instalação e execução

Execute em api/. Configure o .env ignorado a partir de .env.example; não versione credenciais. O startup verifica o catálogo por conexão administrativa, cria DB_NAME se ausente e só abre HTTP após as migrações. Bancos existentes são preservados. Criação automática somente para PostgreSQL.

```powershell
npm ci
npm run build
npm run start:dev
# Em outro terminal, após readiness 200, provisionar somente se necessário:
powershell -NoProfile -File scripts/provision.ps1
```

O startup também aplica obrigatoriamente as migrações antes de abrir HTTP. Na primeira instalação, aguarde o startup terminar antes de provisionar. Os comandos db:migrate não criam bancos. Produção e testes recebem ambiente do processo e não leem .env automaticamente. Produção: npm run start:prod após build.

## Ambiente central

| Variável                                              | Regra                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| NODE_ENV                                              | development, test, production; padrão development                   |
| HOST / PORT                                           | padrões 127.0.0.1 / 3000                                            |
| DATABASE_PROVIDER                                     | somente postgresql                                                  |
| DB_HOST / DB_PORT / DB_NAME / DB_USER                 | conexão da aplicação; nome ASCII de até 63 caracteres               |
| DB_ADMIN_DATABASE / DB_ADMIN_USER / DB_ADMIN_PASSWORD | manutenção (padrão postgres); credencial opcional definida em par   |
| DB_PASSWORD                                           | sem senha implícita; ambiente privado                               |
| DB_POOL_MIN / DB_POOL_MAX                             | padrões 1 / 10; mínimo não supera máximo                            |
| DB_CONNECTION_TIMEOUT_MS                              | padrão 5000; limita aquisição, consultas e espera por lock          |
| DB_SSL                                                | true exige certificado válido; padrão false                         |
| JWT_SECRET                                            | obrigatório, 43–512 caracteres; gere localmente 48 bytes aleatórios |
| JWT_TTL_SECONDS                                       | padrão 900; entre 60 e 86400                                        |
| JWT_ISSUER / JWT_AUDIENCE                             | não vazios; padrões comerium-acesso / comerium-acesso-api           |
| AUTH_LOGIN_MAX_ATTEMPTS / AUTH_LOGIN_WINDOW_SECONDS   | padrões 5 falhas por usuário / janela de 300 segundos               |
| AUTH_LOGIN_IP_MAX_ATTEMPTS                            | padrão 25 falhas por IP; mínimo igual ao limite por usuário         |
| CORS_ORIGINS / CORS_CREDENTIALS                       | origens HTTP(S) exatas, sem curinga; vazio desativa CORS            |
| LOG_LEVEL                                             | log, error, warn, debug, verbose ou fatal                           |

## Identidade e autorização

is_platform_admin é a exceção global: dispensa perfil, empresa e unidade. Cadastro comum rejeita esse campo. Provisionamento inicial e operação específica exclusiva da plataforma podem atribuí-lo. Rebaixamento preserva um administrador ativo e os vínculos obrigatórios do usuário; mudanças revogam sessões.

Usuário comum exige nome, username normalizado único, hash Argon2id, status, unidade e perfil. Cadastro grava tudo atomicamente. Associações pertencem à mesma empresa. Perfil com unit_id nulo vale na empresa e nas unidades explicitamente vinculadas; perfil com unit_id vale somente naquela unidade. Ausência de vínculo/perfil não concede acesso.

Administrador da empresa é um usuário comum associado à organização e a permissões administrativas. Gerencia unidades e vínculos de sua empresa sem precisar estar pessoalmente vinculado a cada uma; não administra outra empresa. Seleção de contexto de unidade continua exigindo vínculo pessoal. Identidade/status global de usuário multiempresa ou da plataforma exige administrador da plataforma.

company_memberships.role foi preservado por compatibilidade e não concede permissões sozinho. O upgrade associa administradores antigos ao modelo administrativo e membros a Consulta. Não inventa unidades: cadastros legados incompletos precisam de regularização para autenticar.

JWT HS256 valida assinatura, expiração, issuer, audience, sessão e usuário ativo em cada chamada. Não confia em organização/permissões do cliente. AuthorizationService recarrega perfis e permissões atuais: mudanças valem na próxima requisição. Empresa, unidade, perfil e módulo inativos bloqueiam seu contexto. Logout revoga uma sessão; troca de senha/inativação revoga todas. O limitador conta somente falhas 400/401, incluindo formato inválido. Padrão: 5 falhas por usuário normalizado e 25 por IP (AUTH_LOGIN_IP_MAX_ATTEMPTS), em janela fixa de 300 segundos iniciada na primeira falha. O limite IP deve ser maior ou igual ao de usuário. Sucesso não consome e limpa falhas da conta, preservando o orçamento agregado do IP. Após atingir um limite, novas tentativas, inclusive com senha correta, aguardam sua expiração; tentativas bloqueadas não prolongam a janela. HTTP 429 inclui Retry-After e retryAfterSeconds, sem indicar se a conta existe. Solicitações concorrentes que compartilham conta/IP são serializadas. Logs técnicos guardam eventos e hashes dos identificadores, nunca senhas. Contadores locais à instância somem no restart: não há proteção distribuída nem auditoria persistente.

## Perfis e matriz

Catálogo persistido: companies, units, users, profiles e sharing. Operações persistidas: read, create, update, delete, execute e admin (Consultar, Criar, Editar, Excluir, Executar, Administrar). Novas operações são novas linhas. Permissão de exclusão não cria uma rota de exclusão física inexistente.

| Modelo                   | Permissões iniciais e finalidade                                                                            |
| ------------------------ | ----------------------------------------------------------------------------------------------------------- |
| Administrador da empresa | 19 permissoes organizacionais implementadas; sem criacao global, exclusao ou execucao futura                |
| Administracao            | Consultar/editar empresa; consultar/criar/editar unidades e usuarios; sem gestao de perfis/compartilhamento |
| Síndico                  | Consulta nos cinco módulos e edição dos dados da própria empresa                                            |
| Porteiro                 | Consulta de empresa e unidades vinculadas, sem gestão                                                       |
| Consulta                 | Consulta de empresa e unidades vinculadas, sem gestão                                                       |

Porteiro e Consulta começam iguais porque os módulos operacionais não pertencem a esta etapa. Criar empresas é uma operação global exclusiva da plataforma. Editar perfis exige profiles.admin além da operação correspondente. Conceder perfis não transfere permissões superiores às próprias.

A migração instala cinco modelos globais e cópias por empresa; empresas novas recebem cópias transacionais. origin e basic_key identificam a origem. As cópias são editáveis, duplicáveis e inativáveis. Reexecutar a instalação não duplica nem restaura permissões editadas. Não existe exclusão física de perfil.

## Provisionamento e senha obrigatória

scripts/provision.ps1 verifica a existência de plataforma antes de solicitar dados. Se existir, termina sem alteração. Caso contrário solicita nome, username e senha oculta e envia JSON por stdin ao comando user:provision. Não usa arquivos de senha ou argumentos. Automações podem fornecer o mesmo contrato por pipe privado, sem imprimir payload.

O modo `node --require ts-node/register src/access/provision.ts --check` retorna 0 se já existe administrador, 2 se precisa provisionar e 1 em falha. Advisory lock transacional impede duplicação concorrente. Não há provisionamento público HTTP ou credenciais automáticas.

O usuário inicial recebe must_change_password=true e Argon2id (64 MiB, três iterações, paralelismo um), sem vínculos obrigatórios. Senhas aceitam 8–128 caracteres; use senha longa e exclusiva. Nunca documente credenciais temporárias.

Com troca pendente, somente /auth/me, /auth/password e /auth/logout funcionam. A troca valida senha atual, exige senha diferente, limpa a flag e revoga todas as sessões. É necessário novo login. Reset administrativo exige nova troca.

## Compartilhamento

Configuração por empresa/categoria, separada de perfis. Categorias iniciais: residents, employees, visitors, contractors, couriers, credentials. Cada política possui enabled e participantes explícitos com can_read/can_update independentes. Ausência de política ou participação nega acesso.

Destino exige vínculo ativo e sharing.read/update. Origem deve ser unidade ativa da mesma empresa e participante. sharedAccess aceita somente registration; operational sempre é negado, inclusive para a plataforma. Movimentações, ocorrências, observações internas, câmeras e históricos continuam privados. Não existem cadastros operacionais nesta etapa: são contratos para integração futura, sem desenvolver Etapa 05.

## Exportação e importação

JSON tem package (id, kind, version=1, exported_at, catalog) e configuration.profiles (key, name, description, permissions). Usa lista explícita de campos: não exporta usuários, hashes, tokens, dados pessoais, IDs organizacionais ou históricos.

POST /profiles/export retorna o pacote. Envie `{package: objetoExportado, strategy: 'reject'}` para validar/importar. Estratégias obrigatórias: reject (recusa conflitos), skip (preserva existentes), replace (substitui explicitamente). Conflitos são identificados por key na empresa de destino; UUIDs de origem não são transportados. Validação não grava; importação revalida e confirma tudo numa transação. Versão, campos extras, duplicidades e permissões desconhecidas são recusados. HTTP 409 inclui conflicts.

A versão 1 permanece estrita. Novos tipos/versões poderão acrescentar seções de configuration com validadores próprios para parâmetros gerais, compartilhamento e configurações operacionais. O recurso completo não foi implementado. Dados sensíveis e operacionais devem permanecer fora: não adicionar usuários, visitantes, senhas ou históricos a pacotes de configuração.

## Migrações no startup

DatabaseLifecycle aguarda StartupMigrations antes do bootstrap de saúde e da abertura HTTP. O Migrator PostgreSQL do Kysely adquire advisory lock na mesma conexão dedicada, relê histórico sob lock, executa arquivos versionados em ordem e libera o lock. A transação protege DDL/metadados. Migrações já confirmadas não são revertidas; a tentativa que falha não fica parcialmente aplicada.

Falha de banco/migração aborta inicialização, fecha recursos e registra evento sanitizado. Não há down, limpeza, recriação ou exclusão de banco no startup, nem opção de desabilitar a migração. Antes do pool, a conexão de manutenção usa DB_ADMIN_DATABASE (postgres por padrão) no mesmo servidor. Sem DB_ADMIN_USER/DB_ADMIN_PASSWORD, usa DB_USER/DB_PASSWORD. Quando separados, a credencial administrativa precisa conectar ao banco de manutenção, ter CREATEDB e poder atribuir DB_USER como proprietário; a aplicação usa somente DB_USER no pool. Sem permissão, falha com mensagem sanitizada e não abre HTTP. A credencial normal precisa das permissões de migração no próprio banco. Identificadores são validados e delimitados; catálogo consultado com parâmetros. Um advisory lock na manutenção coordena criadores; o lock de migração permanece no banco da aplicação. Esperas respeitam DB_CONNECTION_TIMEOUT_MS. Os comandos administrativos existentes permanecem. As migrações funcionais 004 e 005 recusam down.

## Verificação

```powershell
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
$env:DB_NAME = 'comerium_acesso_test'
node scripts/test-isolated.cjs
node scripts/test-isolated.cjs smoke
```

O runner exige DB_NAME explícito terminado em _test e só lê campos de conexão ausentes do .env privado, nunca seu nome operacional. Com ambiente completo injetado, test:postgresql e test:smoke originais continuam disponíveis. Suítes reais e smoke usam schemas UUID próprios no banco isolado existente. A suíte bootstrap exige exatamente comerium_acesso_test como opt-in e cria/remove somente seu banco comerium_bootstrap_<UUID>_test e uma role temporária sem CREATEDB, após confirmar ausência no catálogo. Nenhum banco existente é apagado/recriado. Startup com NODE_ENV=test recusa DB_NAME sem sufixo _test. Sem PostgreSQL real os testes falham. O teste legado de reversão usa exclusivamente uma migração temporária no seu schema; não chama db:migrate:down automaticamente.

Contratos: [HTTP-ETAPA-04.md](docs/HTTP-ETAPA-04.md). Modelo: [MODELO-ETAPA-04.md](docs/MODELO-ETAPA-04.md). Relatório e limites: [ETAPA-04-VALIDACAO.md](ETAPA-04-VALIDACAO.md).

A verificacao privada opcional scripts/validate-initial-local.cjs exige DB_NAME de teste e recebe nome/username/senha por stdin sem eco. Usa CLI real, verifica hash/login/troca e idempotencia, e remove somente seu schema UUID. Nao preserva a conta nem imprime a credencial; nao substitui o provisionamento persistente da instalacao.
Matriz administrativa inicial: companies read/update/admin; units e users read/create/update/admin; profiles read/create/update/execute/admin; sharing read/update/admin. Nenhum modelo recebe criacao global de empresas ou exclusoes e execucoes futuras indiscriminadas. Essas escolhas sao dados de instalacao editaveis no banco.
