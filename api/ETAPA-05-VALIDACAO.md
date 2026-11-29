# Etapa 05 — integração e validação

Execução: 28/11/2026, horário de São Paulo. Fontes somente em `api/` e `cliente/`. Sem commit, push ou início da próxima etapa.

## Situação da entrega

Login real, primeiro acesso, proteção de rotas e dashboard visual implementados e integrados. A revisão posterior confirmou que o banco operacional comerium_acesso foi criado, as migrações 004/005 foram aplicadas e o administrador inicial foi provisionado. O responsável confirmou login, troca obrigatória da senha inicial e teste manual integrado de API e cliente. Esses itens substituem a pendência registrada na execução inicial.

Na regularização de 29/11/2026, consulta operacional somente de leitura confirmou ambas as migrações, um administrador ativo e must_change_password=false. O build atual respondeu health/readiness 200 e /auth/me sem token 401. Novos fluxos completos de login, troca, logout e contexto foram executados em banco isolado, sem alterar credenciais operacionais. Sessão persistente e inatividade continuam pendentes; JWT permanece em memória no cliente.

## Inspeção e referências

Lidos `ETAPA-04-VALIDACAO.md`, `docs/HTTP-ETAPA-04.md`, `docs/MODELO-ETAPA-04.md`, relatório e fontes do cliente da Etapa 03. Conferidos DTOs Zod, controladores, JWT guard, serviço de autenticação, repositórios, CLI, hash Argon2id e testes existentes antes das alterações.

Login preserva a estrutura existente e utiliza a referência em `UX/stitch_comerium_acesso/comerium_acesso_tela_de_login_desktop/`. O caminho de dashboard descrito na solicitação não existe literalmente; a referência disponível é `UX/stitch_comerium_acesso/comerium_acesso_dashboard_da_portaria_fiel_refer_ncia/`. Seus `screen.png` e `code.html` foram inspecionados em modo de leitura.

## Arquivos desta etapa

Modificados:

- `api/src/access/access.controller.ts`: acrescenta `is_platform_admin` somente à identidade autenticada de `GET /auth/me`, sem ampliar as respostas de listagem/cadastro de usuários.
- `api/src/access/provision.ts`: confirmação explícita do banco operacional via `PROVISION_DATABASE`, verificação `--check-operational`, recusa de alvo divergente e de username existente antes de calcular hash. Preserva transação, lock e ausência de substituição no repositório.
- `api/scripts/provision.ps1`: pré-verificação exclusiva de `comerium_acesso`, entrada oculta e envio por stdin UTF-8 diretamente ao processo Node, sem senha em argumentos ou arquivos.
- `api/tests/profiles.postgresql-spec.ts`: verifica a identificação da plataforma e ausência de hash/token em `/auth/me`.
- `api/docs/HTTP-ETAPA-04.md`: documenta o campo aditivo em `/auth/me`.
- `cliente/src/App.tsx`: sessão, proteção de navegação, primeiro acesso, contexto, expiração, verificação periódica e logout.
- `cliente/src/features/auth/LoginForm.tsx`: integração, carregamento e mensagens sanitizadas.
- `cliente/src/features/auth/auth.service.ts`: contratos e chamadas reais de autenticação/contexto.
- `cliente/src/services/http.ts`: POST JSON, Bearer, contexto, timeout e resposta 204 explícita para logout, mantendo as validações estritas da saúde.
- `cliente/src/components/ui/Icon.tsx`: ícones vetoriais consistentes com o conjunto existente.
- `cliente/vite.config.ts`: proxy limitado a saúde e endpoints de autenticação utilizados.
- `cliente/playwright.config.ts`: runner isolado, preview compilado e desativação de traces que poderiam capturar credenciais.
- `cliente/src/App.test.tsx`, `cliente/e2e/login.spec.ts`: atualiza expectativas da etapa anterior para a autenticação disponível.
- `cliente/README.md`: execução, sessão, testes e proxy atualizados.

Criados:

- `cliente/src/features/auth/ChangePasswordForm.tsx`.
- `cliente/src/features/auth/ContextPicker.tsx`.
- `cliente/src/features/dashboard/Dashboard.tsx`.
- `cliente/src/styles/dashboard.css`.
- `cliente/src/features/auth/auth.service.test.ts`.
- `cliente/src/features/auth/flow.test.tsx`.
- `cliente/e2e/auth-real.spec.ts`.
- `api/scripts/test-client.cjs`.
- `api/ETAPA-05-VALIDACAO.md`.

Sem novas dependências. `api/src/access/model.ts` foi inspecionado e restaurado ao conteúdo funcional anterior; a flag adicional fica exclusivamente no endpoint de identidade.

## Endpoints utilizados

| Método e endpoint   | Utilização                                                                            |
| ------------------- | ------------------------------------------------------------------------------------- |
| GET /health         | Disponibilidade real da API                                                           |
| GET /health/ready   | Readiness e disponibilidade do banco pelo contrato existente                          |
| POST /auth/login    | username/password; recebe access_token, token_type, expires_in e must_change_password |
| GET /auth/me        | Confirma identidade, obrigação de troca e flag de plataforma                          |
| POST /auth/password | current_password/new_password; recebe changed e reauthenticate                        |
| POST /auth/logout   | Revoga sessão atual; HTTP 204                                                         |
| GET /auth/contexts  | Seletores paginados de empresa/unidade, company_id opcional                           |
| POST /auth/context  | Validação de company_id/unit_id na API                                                |

O proxy também admite `/auth/permissions`, sem implementar módulos administrativos. Empresas, unidades, perfis e usuários usados como fixtures são criados somente pelo teste, diretamente contra a API isolada; não há interface de cadastro no cliente.

## Fluxo de autenticação e sessão

Login valida campos obrigatórios, apresenta carregamento e só libera sessão após `/auth/login` e `/auth/me` válidos. Mensagens internas da API não são exibidas. HTTP 401 conserva a semântica genérica existente para credenciais inválidas, acesso inativo ou falta de vínculo válido, evitando identificação indevida de contas. Há tratamento de 400, 403, 429, falha de rede, timeout e erro de servidor.

JWT, usuário e contexto ficam somente em memória React. Não há token em localStorage/sessionStorage, cookie criado pelo cliente, refresh token ou renovação inventada. A preferência de tema é o único armazenamento local. Atualizar a página exige login. Rotas hash canônicas são corrigidas por estado autenticado; digitar `/inicio` no hash não cria sessão nem evita o primeiro acesso.

Expiração é acompanhada pelo `expires_in` real. A identidade é revalidada a cada 30 segundos e ao retomar o foco, incluindo headers do contexto selecionado. HTTP 401 ou mudança da flag de privilégio/troca encerra a sessão local; autorização/contexto continua sendo responsabilidade da API. Logout usa revogação real; se a rede falhar, informa que o encerramento no servidor não foi confirmado e permite tentar novamente.

Plataforma entra diretamente sem empresa ou unidade artificial. Usuário comum escolhe empresas/unidades retornadas pelos seletores reais, com paginação, e só continua após validação da API. Não é apresentado como porteiro e nenhum perfil organizacional é inventado.

## Troca obrigatória de senha

A API já persistia `must_change_password` e bloqueava todas as rotas funcionais, permitindo somente me/password/logout. Essa proteção foi preservada. O cliente apresenta exclusivamente o primeiro acesso quando indicado pela identidade retornada pela API.

O formulário tem nova senha, confirmação, mostrar/ocultar, indicadores e validação de 8–128 caracteres, diferença da temporária e coincidência. O limite de 8 caracteres é o DTO existente, sem alteração arbitrária de política. A senha temporária fica apenas na sessão em memória durante esse fluxo porque o contrato exige `current_password`; não é gravada em armazenamento do navegador.

A API compara e gera Argon2id pelo serviço existente, altera o hash, remove a obrigação e revoga todas as sessões atomicamente. O retorno exige reautenticação; o cliente faz novo login com a senha nova, descarta as senhas e apresenta o dashboard com feedback. Se a reautenticação falhar, solicita login e informa o sucesso da alteração. A senha temporária anterior é recusada, como comprovado nos testes reais.

## Provisionamento operacional concluído posteriormente

Alvo obrigatório: **comerium_acesso**. Usuário solicitado: **admin**. Nenhuma senha ou hash é reproduzido neste documento.

O mecanismo existente de provisionamento continua exclusivo de CLI e protegido por unicidade e advisory lock. O script Windows verifica o banco antes de solicitar dados. Operação destinada a `comerium_acesso` exige confirmação `PROVISION_DATABASE=comerium_acesso`; `--check-operational` recusa qualquer outro nome. O runner de testes não utiliza esse script operacional: trabalha com usuários sintéticos aleatórios somente em schema UUID de teste, removido ao final.

O banco e o administrador foram disponibilizados após a execução inicial; login e troca da senha foram confirmados pelo responsável. Não repetir provisionamento, substituir identidades ou redefinir senhas. O diagnóstico desta regularização confirmou o estado persistido, sem solicitar ou expor a senha operacional.

## Dashboard e conectividade

Composição Fluent refinada na Etapa 06: navegação horizontal e Ribbon, Movimentações Recentes à esquerda, identidade real e temas claro/escuro. Módulos não implementados têm estados vazios explícitos, sem dados fictícios ou equipamentos simulados.

Os indicadores existentes continuam consultando API e banco de fato, com distinção entre API indisponível, banco indisponível confirmado por readiness e banco não verificado. Com ausência do banco no startup, a API preserva a regra de não abrir HTTP; o cliente apresenta API indisponível/banco não verificado, sem inventar diagnóstico recebido do servidor.

## Testes executados na Etapa 05 — registro histórico

| Local     | Comando                                                            | Resultado                                                                 |
| --------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------- |
| api       | npm run build                                                      | Aprovado                                                                  |
| api       | npm run typecheck                                                  | Aprovado                                                                  |
| api       | npm run lint                                                       | Aprovado, zero avisos                                                     |
| api       | npm run format:check                                               | Aprovado                                                                  |
| api       | npm test                                                           | 73 testes, 7 suítes, aprovados                                            |
| api       | $env:DB_NAME='comerium_acesso_test'; npm run test:postgresql:local | 51 testes, 4 suítes, aprovados                                            |
| api       | $env:DB_NAME='comerium_acesso_test'; npm run test:smoke:local      | 4 testes do processo compilado aprovados                                  |
| cliente   | npm run build                                                      | TypeScript e Vite aprovados                                               |
| cliente   | npm run typecheck                                                  | Aprovado                                                                  |
| cliente   | npm run lint                                                       | Aprovado, zero avisos                                                     |
| cliente   | npm test                                                           | 49 testes, 6 arquivos, aprovados                                          |
| api       | $env:DB_NAME='comerium_acesso_test'; node scripts/test-client.cjs  | 13 testes Edge/Playwright aprovados, sem ignorados, execução final 18,6 s |
| workspace | rebuild_check                                                      | build e app-screenshot 1120×740 aprovados; This would pass                |
| workspace | git diff --check                                                   | Aprovado                                                                  |

**190 testes automatizados aprovados**, sem contar repetição de suítes ou verificações estáticas. Não foram declarados testes aprovados sem executá-los. Falhas intermediárias foram corrigidas: HTTP 204 era aceito indevidamente em saúde; uma asserção antiga recusava exposição da flag de plataforma fora de `/auth/me`; um teste TypeScript usava opção incompatível; o runner foi ajustado para encerrar diretamente seus próprios servidores no Windows.

As suítes da API cobrem login correto/incorreto/inativo, ausência de autenticação, JWT inválido/expirado, primeiro acesso obrigatório, troca, revogação, rejeição da senha antiga e plataforma sem vínculos. Os testes existentes de integridade, perfis, autorização, startup e isolamento também passaram.

Navegador real contra API compilada e PostgreSQL: credenciais incorretas/inativo, primeiro acesso, tentativa de desvio pelo hash, senha alterada e nova sessão, rejeição da temporária, logout, reload sem persistência, identidade de plataforma, contexto real de usuário comum e falha de conexão. Quatro larguras: 1440, 768, 390 e 320 px, temas e menu expandido/retraído, sem overflow horizontal. Testes de layout interceptam saúde/login exclusivamente nas fixtures; o fluxo principal não substitui autenticação.

Capturas em `cliente/test-results/` (ignoradas no Git), incluindo `primeiro-acesso.png`, `dashboard-1440-light.png`, `dashboard-390-dark.png` e demais larguras. Foram inspecionadas visualmente as capturas de primeiro acesso e dashboard desktop/mobile. Traces de autenticação ficam desativados. O rebuild_check examina o empacotador nativo existente; a validação visual do React foi feita separadamente.

## Ambiente e limites da execução original

Todos os testes de escrita usaram **comerium_acesso_test**, em schemas `test_<UUID>` próprios, removidos pelos respectivos runners. Nenhum teste destrutivo utilizou o banco operacional. A conexão de diagnóstico a `postgres` realizou somente leitura do catálogo de bancos.

O servidor React foi iniciado em **http://127.0.0.1:5173/**. A abertura automática do navegador foi recusada pelo ambiente: CUA retornou acesso negado e o lançamento do navegador padrão foi bloqueado por política. Isso não invalida os testes Edge executados, mas a janela interativa não foi entregue aberta ao usuário.

A execução original encontrou um serviço antigo na porta 3000 com saúde 200 e /auth/me 404. Esse registro descreve aquele momento. Na regularização posterior, o build atual foi iniciado em porta temporária própria contra comerium_acesso: health/readiness 200 e /auth/me sem token 401, com encerramento ao terminar. A integração completa foi novamente validada em 3001/5174 contra comerium_acesso_test.

Conferência final de catálogo: zero schemas `test_<UUID>` residuais. O envio UTF-8 por BaseStream foi exercitado no Windows PowerShell com conteúdo Unicode sintético e retornou `UTF8-OK`; a propriedade StandardInputEncoding não existe nesse runtime, portanto não é utilizada.

Fontes de **app/**, **agente/** e **UX/** não foram modificados; nenhuma pasta foi movida ou aplicação duplicada. Não foram alterados manualmente arquivos de controle/configuração do Craft Anything. O rebuild_check solicitado pode gerar saídas ignoradas de build/captura do empacotador existente. Não houve Docker, integração de fabricantes, agente Windows, recuperação de senha ou módulo de negócio.

## Atualização após revisão e regularização

Banco, migrações, administrador, primeiro login e troca inicial deixaram de ser pendências. Sessão persistente, inatividade e auditoria persistente continuam futuras, assim como os módulos de negócio. Os resultados acima são o registro histórico da Etapa 05; a rodada atual aprovou 82 Jest, 57 PostgreSQL, 4 smoke, 68 Vitest e 20 Playwright. Consulte o [relatório da regularização](../documentacao/REGULARIZACAO-ETAPAS-03-A-06.md) para comandos, arquivos e limites atuais. Nenhum commit ou push nesta rodada; aguardar revisão.
