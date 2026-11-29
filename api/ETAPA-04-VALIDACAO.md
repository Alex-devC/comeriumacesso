# Etapa 04 — revisão, entrega e validação

Data: 28/11/2026. Implementação preserva NestJS, TypeScript strict, Kysely e PostgreSQL. Escopo de fontes: exclusivamente api/. A frase final genérica sobre app/ conflita com a regra detalhada; foi seguido o limite explícito da etapa. Sem commit, push ou início da Etapa 05.

## 1. Correções da implementação anterior

- Plataforma agora é reconhecida por is_platform_admin, com acesso global independente de perfil/vínculo. Antes dependia das associações para operações organizacionais.
- O papel legado admin/member foi preservado para compatibilidade e deixa de conceder autorização sozinho; permissões persistidas substituem verificações fixas.
- Cadastro comum exige perfil e unidade ativos da empresa em uma transação, eliminando usuários novos incompletos.
- linkUnit verifica administração da empresa e a unidade de destino, sem exigir acesso pessoal do concedente à unidade. Cruzamento de empresas continua recusado.
- Identidade/status global de usuário multiempresa ou plataforma fica restrito à plataforma. Administradores de empresa gerenciam seus usuários locais e vínculos.
- Adicionados troca obrigatória de senha, verificação obrigatória de issuer/audience e revogação na mudança de privilégio. A última plataforma ativa é protegida.
- Startup passa a aguardar migrações e recusar inicialização sem banco; os testes antigos que esperavam HTTP nesse cenário foram atualizados à decisão nova, preservando diagnóstico após perda de conexão durante execução.
- Seletores de contexto retornam identificação mínima, sem expor cadastro completo por ausência de permissão de leitura.

## 2. Funcionalidades implementadas

Módulo de perfis, catálogo extensível de módulos/operações, matriz persistida, modelos iniciais idempotentes, administração de perfis, associações por empresa/unidade, autorização reutilizável, políticas de compartilhamento por categoria, JSON versionado com validação/importação transacional, provisionamento seguro e startup obrigatório. Endpoints e DTOs estão em [HTTP-ETAPA-04.md](docs/HTTP-ETAPA-04.md). Modelo e integridade: [MODELO-ETAPA-04.md](docs/MODELO-ETAPA-04.md).

## 3. Perfis e permissões finais

Módulos: companies, units, users, profiles, sharing. Operações: read, create, update, delete, execute, admin. Identificadores estáveis e relações persistidas permitem acrescentar operações/categorias sem reconstrução do modelo.

A matriz administrativa concede 19 acoes organizacionais implementadas, sem criacao global ou permissoes futuras indiscriminadas. Cinco modelos com origin/basic_key e cópias editáveis por empresa: Administrador da empresa, Administração, Síndico, Porteiro, Consulta. A matriz inicial e suas justificativas estão no README. Porteiro/Consulta começam conservadores, sem atribuição de ações operacionais inexistentes. Permissões de modelos são dados de instalação, não regras fixas do autorizador. Reexecutar migrações não duplica nem restaura configurações editadas. Não há exclusão física de perfis.

## 4. Administrador da plataforma

Flag específica protegida, sem necessidade de perfil/unidade. Pode operar em qualquer empresa. Cadastro comum rejeita a flag. PATCH /users/:id/platform-admin é exclusivo da plataforma e revoga sessões. Rebaixar exige outra plataforma ativa e os vínculos obrigatórios do usuário comum. Inativar a última plataforma ativa é recusado. Provisionamento inicial não cria um segundo administrador se já existir um.

## 5. Administrador da empresa

Usuário comum, associação organizacional e permissões administrativas próprias do perfil. Pode administrar unidades/vínculos de sua empresa sem participar pessoalmente de todas. Não administra outra empresa nem transforma perfis em privilégios de plataforma. Seleção de contexto de unidade e dados privados continuam exigindo vínculo pessoal. Usuários multiempresa têm identidade/status global protegidos pela plataforma.

## 6. Vínculos de usuários e unidades

Criação comum exige pelo menos unidade e perfil, ambos ativos e da empresa. Associação de perfil com unit_id nulo vale no alcance da empresa e apenas nas unidades vinculadas; com unit_id preenchido vale exclusivamente naquela unidade. Substituição de bindings permite associar/remover perfis e unidades atomicamente. Remover a última organização válida não pode deixar um usuário comum sem perfil/unidade. FKs compostas impedem inconsistência entre empresas, perfis e unidades.

A migração converte papéis legados para perfis, preserva todas as identidades/vínculos e não inventa unidades. Usuário legado incompleto precisa ser regularizado pela plataforma antes de autenticar. Alteração de perfil/status afeta a próxima requisição: permissões não ficam em cache no JWT.

## 7. Compartilhamento

Política por empresa/categoria independente de perfis. Participantes explícitos, enabled, can_read/can_update independentes. Compartilhamento exige permissão do usuário e configuração correspondente. As seis categorias previstas estão registradas. Contrato permite somente registration, sempre recusando operational, inclusive para plataforma. Não há pessoas/históricos implementados nesta etapa: os testes comprovam o limite do contrato e não alegam consultar dados inexistentes.

## 8. Exportação/importação

Pacote versionado com metadados separados de configuration.profiles. Exportação por lista explícita de campos não inclui usuários, hashes, tokens, dados pessoais, IDs organizacionais ou histórico. Valida formato/versão, campos extras, catálogo, duplicidades e permissões antes de gravar. Estratégias reject/skip/replace são explícitas; validação e HTTP 409 identificam chaves conflitantes. Toda aplicação é transacional, inclusive falha SQL tardia. Pacote completo de configurações não foi implementado; a expansão por versões/seções e exclusão permanente de dados sensíveis está documentada.

## 9. Provisionamento inicial

CLI lê dados por stdin; scripts/provision.ps1 verifica administrador existente antes de solicitar nome/username e senha oculta. Senha não entra em argumentos, arquivos de credencial ou saída. Advisory lock protege concorrência e a CLI não substitui administrador existente. Hash Argon2id, must_change_password=true e nenhum vínculo obrigatório para plataforma. Troca exige senha atual e diferente, revoga todas as sessões e exige novo login; enquanto pendente só me/password/logout são permitidos.

A CLI real foi validada por subprocesso em instalação vazia de teste, com senhas efêmeras via stdin, confirmação explícita e segundo provisionamento sem alteração. A credencial local indicada no pedido também foi validada por validate-initial-local.cjs, enviada por stdin com eco desativado, sem argumentos ou arquivo de senha. A CLI real criou a plataforma no schema de teste e validou hash, login e troca obrigatória; o segundo provisionamento não substituiu o usuário e o schema foi removido ao final. A credencial não aparece em fontes, documentos ou logs. Provisionamento persistente operacional fica para implantação após revisão.

## 10. Migrações no startup

DatabaseLifecycle aguarda StartupMigrations antes de bootstrap de saúde e HTTP. Reutiliza FileMigrationProvider/Migrator e o advisory lock do adaptador PostgreSQL do Kysely, na mesma conexão dedicada, com releitura de histórico sob lock. Aplica somente versionadas em ordem, libera lock e registra resultado sanitizado. Falha encerra inicialização e fecha recursos. Sem down, criação/limpeza de banco ou rollback de migrações previamente confirmadas. A tentativa com erro é transacional; corrigir e iniciar novo processo permite nova tentativa.

## 11. Arquivos criados/alterados nesta revisão

Criados:

- migrations/postgresql/005_profiles.js.
- src/profiles/model.ts, dto.ts, authorization.service.ts, authorization.spec.ts, import-conflict.exception.ts, profiles.service.ts, profiles.controller.ts, profiles.module.ts.
- src/database/adapters/postgresql/policy.repository.ts e src/database/startup-migrations.ts.
- scripts/provision.ps1, scripts/test-isolated.cjs e scripts/validate-initial-local.cjs.
- tests/policy.stub.ts, profiles.postgresql-spec.ts e startup.postgresql-spec.ts.

Atualizados, preservando a implementação anterior:

- src/access/access.repository.ts, access.service.ts, access.controller.ts, access.module.ts, model.ts, dto.ts, auth.service.ts, jwt.guard.ts, provision.ts, access.spec.ts.
- src/database/adapters/postgresql/access.repository.ts, contracts/database.ts, database.module.ts, README.md.
- src/common/http-exception.filter.ts e request-logging.middleware.ts; src/application.ts.
- src/config/environment.ts e environment.spec.ts; .env.example; package.json.
- tests/repository.stub.ts, access.e2e-spec.ts, access.postgresql-spec.ts, database.postgresql-spec.ts, health.e2e-spec.ts, production.smoke.cjs.
- README.md, docs/HTTP-ETAPA-04.md, docs/MODELO-ETAPA-04.md e este relatório.

004_organization.js e infraestrutura de pool/migração existentes foram preservados. O Git ainda exibe arquivos da implementação anterior sem commit; não foram descartados. Nenhuma dependência nova foi necessária nesta revisão.

## 12. Migrações e situação de execução

| Migração            | Situação                                                                                 |
| ------------------- | ---------------------------------------------------------------------------------------- |
| 004_organization    | Preservada; aplicada em schemas próprios de testes e validada com reaplicação sem efeito |
| 005_profiles        | Nova, aditiva; aplicada e validada somente em schemas de comerium_acesso_test            |
| 001–005 temporárias | Fixtures exclusivas dos testes de startup; arquivos e schemas removidos                  |

Nenhuma migração foi aplicada ao banco operacional. Catálogo public do banco de testes conserva somente as duas tabelas técnicas que já existiam. As migrações funcionais recusam down. O teste legado de reversão executa somente a migração temporária no schema de sua própria suíte, sem chamar db:migrate:down.

## 13. Resultados dos testes e verificações

| Verificação                                  | Resultado                                                    |
| -------------------------------------------- | ------------------------------------------------------------ |
| npm run build                                | Aprovado, saída 0                                            |
| npm run typecheck                            | Aprovado, strict preservado, saída 0                         |
| npm run lint                                 | Aprovado, zero erros/avisos                                  |
| npm run format:check                         | Aprovado                                                     |
| npm test                                     | 73 testes em 7 suítes, nenhum ignorado                       |
| PostgreSQL real                              | 51 testes em 4 suítes, nenhum ignorado                       |
| Smoke do processo compilado                  | 4 testes aprovados, nenhum ignorado                          |
| rebuild_check no projeto raiz                | build e app-screenshot 1120×740 aprovados, “This would pass” |
| Runner sem DB_NAME e com DB_NAME operacional | Ambos recusados com saída 1 antes de conexão                 |
| git diff --check                             | Aprovado                                                     |

Total: 128 testes automatizados positivos, mais uma verificação privada de provisionamento com a credencial solicitada e as verificações negativas de proteção do banco. O rebuild_check verifica empacotamento/programa existente e não substitui evidência HTTP/PostgreSQL.

Resultados detalhados por suíte:

- Configuração, logs, saúde, contratos/criptografia e HTTP anteriores: 64 testes preservados e aprovados. Expectativas antigas de startup indisponível, perfis obrigatórios, exposição da flag de troca e poderes de administrador foram ajustadas às regras novas, sem remover testes ou reduzir cobertura configurada.
- AuthorizationService/contratos: 9 testes novos, incluindo papel admin sem privilégio implícito, ausência de perfil/vínculo, usuário/empresa/unidade inativos, senha pendente, plataforma sem vínculo, concessão acima da própria permissão e formato estrito.
- access.postgresql-spec: 19 testes aprovados de CRUD, unicidade, JWT, escopo, vínculos/FKs, empresa/unidade inativa, revogação, reset obrigatório, CLI sem substituição e logs.
- database.postgresql-spec: 10 testes aprovados de consulta/pool, falhas de conexão/credenciais/banco, timeout real por proxy, commit/rollback, migrator, recuperação após perda de conexão e startup recusado sem banco.
- profiles.postgresql-spec: 15 testes aprovados. Cobrem senha inicial, provisionamento idempotente/concorrente, plataforma sem vínculo, seed/matriz, cadastro inválido, administrador empresarial, linkUnit sem acesso pessoal, porteiro isolado, perfis distintos por unidade e efeito imediato, compartilhamento com leitura/escrita independentes e históricos negados, exportação sem sensíveis, conflitos/validação/importação, rollback tardio, duplicação/inativação/último contexto, privilégio protegido e CLI real em instalação vazia.
- startup.postgresql-spec: 7 testes aprovados. Uma pendente, nenhuma pendente e histórico idêntico, várias ordenadas, duas aplicações iniciando simultaneamente, falha sem HTTP com histórico preservado/correção em novo processo, banco indisponível e transformação de dados legados sem inventar unidade.
- Smoke: 4 testes aprovados sobre produção compilada: endpoints/log JSON sanitizado/CORS, prontidão com PostgreSQL, ambiente inválido sanitizado e processo encerrado sem abrir porta quando falta banco. Sucessos usam schemas UUID próprios.

Comandos reproduzíveis estão no README. O runner local injeta apenas conexão privada ausente do ambiente e exige nome de banco _test explícito; não imprime configuração. Falhas intermediárias de expectativas/testes foram corrigidas, incluindo cache de fixture na simulação de nova inicialização, sem mascarar falha real de banco.

## 14. Banco utilizado

Exclusivamente comerium_acesso_test, PostgreSQL real. Nenhum banco foi criado, apagado, recriado ou renomeado. Cada suíte utiliza schema test_<UUID>, removido em finally. Uma execução inicial interrompida deixou uma fixture: ela foi identificada por nome exato, timestamps e usuários sintéticos da execução, e somente esse schema próprio foi removido após conferência. Não houve limpeza genérica por prefixo ou de schemas alheios.

## 15. Proteção do ambiente operacional e segredos

Nenhum teste ou provisionamento conectou ao banco comerium_acesso. Nenhuma escrita/migração/provisionamento operacional ocorreu. A conexão privada existente foi usada somente para alcançar o banco isolado explicitamente selecionado. Fontes cliente/, app/, agente/ e UX/ foram preservadas. Artefatos ignorados do rebuild_check são gerados pela ferramenta solicitada.

Segredos não foram adicionados a fontes, documentos ou arquivos versionáveis. .env permanece ignorado. Tokens/chaves de teste são efêmeros; logs e respostas foram verificados nos testes. A conferência examinou 85 arquivos de fonte/configuração/documentação sem cópias da chave JWT operacional. Catálogo final confirmou zero schemas test_<UUID> residuais e PostgreSQL 17.5. Nenhum commit/push foi realizado.

## 16. Limitações e pendências conhecidas

- Provisionamento persistente e aplicação operacional ficam para implantação após revisão. A credencial local solicitada foi validada sem persistência fora do schema temporário de testes.
- Cadastros/históricos de pessoas não existem nesta etapa; compartilhamento implementa configuração e autorização, sem interface completa ou Etapa 05.
- Rate limit é em memória por processo; implantação com múltiplas instâncias requer armazenamento compartilhado para limite agregado. Locks de migração/provisionamento já são compartilhados no PostgreSQL.
- Sem refresh token, MFA, recuperação de senha, SSO ou limpeza agendada de sessões expiradas.
- Perfis são listados integralmente por empresa; pacotes aceitam até 100 perfis e o limite padrão de corpo HTTP. Importados ficam ativos; inative explicitamente quando necessário. Não há assinatura digital de pacote.
- Os modelos Porteiro e Consulta terão diferenciação operacional somente quando existirem módulos autorizados para tal; a matriz pode ser editada agora.
- Testes preservam e transformam o modelo anterior conhecido; migrações Kysely não fazem checksum de alterações em arquivos já aplicados. Migrações publicadas devem permanecer imutáveis.
- Cliente e empacotador não foram integrados à nova API nesta tarefa.

## 17. Git status

Estado consultado sem alterar configuração global do Git. cliente/ já estava não rastreado ao início e foi preservado. Alterações de código/documentação desta revisão estão em api/. O estado completo resumido segue abaixo; arquivos sem commit da implementação anterior continuam presentes.

```text
 M api/.env.example
 M api/README.md
 M api/eslint.config.mjs
 M api/jest.config.cjs
 M api/package-lock.json
 M api/package.json
 M api/src/app.module.ts
 M api/src/application.ts
 M api/src/common/http-exception.filter.ts
 M api/src/common/request-logging.middleware.ts
 M api/src/config/environment.spec.ts
 M api/src/config/environment.ts
 M api/src/database/README.md
 M api/src/database/adapters/postgresql/postgresql.migrations.ts
 M api/src/database/contracts/database.ts
 M api/src/database/database.module.ts
 M api/tests/database.postgresql-spec.ts
 M api/tests/health.e2e-spec.ts
 M api/tests/production.smoke.cjs
?? api/ETAPA-04-VALIDACAO.md
?? api/docs/
?? api/migrations/postgresql/004_organization.js
?? api/migrations/postgresql/005_profiles.js
?? api/scripts/
?? api/src/access/
?? api/src/database/adapters/postgresql/access.repository.ts
?? api/src/database/adapters/postgresql/policy.repository.ts
?? api/src/database/startup-migrations.ts
?? api/src/profiles/
?? api/tests/access.e2e-spec.ts
?? api/tests/access.postgresql-spec.ts
?? api/tests/policy.stub.ts
?? api/tests/profiles.postgresql-spec.ts
?? api/tests/repository.stub.ts
?? api/tests/setup.cjs
?? api/tests/startup.postgresql-spec.ts
?? cliente/
```

Aguardando revisao do responsavel; sem prosseguimento automatico.
