# Histórico das etapas

Atualizar ao concluir cada etapa. Relatórios do agente e revisão independente devem permanecer distinguíveis.

| Etapa | Entrega | Situação | Git |
|---|---|---|---|
| 01 | Fundação API NestJS | Validada | Commit registrado |
| 02 | Kysely e PostgreSQL | Validada | Commit registrado |
| 03 | Cliente React e login visual | Implementada | Sem commit próprio |
| 04 | Organização, usuários, perfis e autenticação | Implementada e validada | Sem commit próprio |
| 05 | Login real, primeiro acesso e dashboard inicial | Testada operacionalmente | Sem commit próprio |
| 06 | Refinamento visual e Design System | Revisada | Sem commit próprio |

## Etapa 01 — Fundação API
NestJS/TypeScript, estrutura modular, configuração validada, logs, CORS, tratamento de erros e endpoints de saúde. Relato: 33 testes Jest e 2 smoke tests.

## Etapa 02 — Persistência
Kysely e PostgreSQL implementados; contratos para futuros adaptadores sem declarar esses bancos suportados. Health readiness dependente do banco. Testes reportados: 51 Jest, 10 PostgreSQL reais, pacote Windows e 7 testes adicionais.

Commit: `0898c629ef08155e9fea77108f36d8b122191e02`
Mensagem: `feat: estrutura inicial do COMERIUM ACESSO e infraestrutura da API`
Push para `origin/main` confirmado na ocasião.

## Etapa 03 — Cliente e login visual
React/TypeScript/Vite em `cliente/`; login Stitch, temas e indicador de conectividade. Login não simulava autenticação real antes da integração API. Relato: build/typecheck, 34 Vitest e 5 Playwright. Sem commit próprio.

## Etapa 04 — Organização, usuários, perfis e autenticação
Empresas, unidades, usuários, vínculos, JWT, autorização inicial, perfis e matriz de permissões. Migrações `004_organization` e `005_profiles`. Provisionador inicial. Relato inicial: build, typecheck, lint, format, 64 Jest, 29 PostgreSQL e 4 smoke. Revisão final posterior: 73 Jest, 51 PostgreSQL reais, build/typecheck/lint/format e 4 smoke. Banco operacional local `comerium_acesso` criado posteriormente; migrações 004/005 aplicadas; administrador inicial provisionado e login testado. Sem commit próprio.

## Etapa 05 — Login real e dashboard inicial
Integração do cliente com autenticação real, primeiro acesso, troca obrigatória de senha e dashboard inicial. Usuário confirmou login, troca de senha e acesso. Cliente reportado: build, TypeScript, ESLint e 49 Vitest. API: build, TypeScript, ESLint, Prettier e 73 Jest. Sessão persistente e inatividade continuam pendentes. Sem commit próprio.

## Etapa 06 — Refinamento visual e Design System
Dashboard alinhada ao Stitch: sem menu lateral, navegação horizontal, Ribbon, Movimentações Recentes à esquerda, indicadores e atalhos à direita. Temas com estrutura idêntica, tokens, tipografia, componentes reutilizáveis e rodapé/rolagem tratados. Estados vazios sem dados fictícios. Design System em `cliente/DESIGN-SYSTEM.md`; relatório em `cliente/ETAPA-06-VALIDACAO.md`.

Revisão independente: build, ESLint, 52 Vitest; Playwright 12 aprovados e 8 ignorados; health/readiness HTTP 200 na revisão. O relatório da etapa registrou 502 no proxy em consulta real anterior; revisão posterior iniciou serviços e obteve 200. Sem commit próprio.

## Git acumulado e regularização
Último commit conhecido: `0898c62` (Etapa 02). A inspeção encontrou alterações acumuladas em `api/` e `cliente/`, incluindo etapas 03–06. Não foi feito commit/push dessas etapas.

Antes de novos commits, revisar o conjunto acumulado e preparar uma regularização coerente. Não há snapshots intermediários das Etapas 03–06: não simular separação retroativa nem sobrescrever arquivos. A partir da regularização, cada etapa deve ser revisada, documentada, commitada e enviada ao remoto antes da próxima.

## Regularização/correções das Etapas 03–06 — 29/11/2026

Inspecionados os componentes existentes. Implementada verificação/criação PostgreSQL antes do pool, com credencial administrativa opcional, nome protegido, advisory lock e falha segura. Migrações seguem obrigatórias e bloqueadas por lock. Limitador passou a contar falhas, serializar concorrência e informar segundos restantes. Helper central F2–F5 implementado com registro/remoção, foco, modais e permissões; F5 na dashboard. Sem funcionalidades de negócio e sem dados fictícios.

API build/TypeScript/ESLint/Prettier aprovados; 82 Jest, 57 PostgreSQL reais e 4 smoke. Cliente build/TypeScript/ESLint aprovados; 68 Vitest e 20 Playwright aprovados, zero ignorados. Health/readiness do build atual no banco operacional: 200/200. Rebuild_check aprovado para o empacotador existente; React validado separadamente por build, testes e navegador. [Relatório completo](REGULARIZACAO-ETAPAS-03-A-06.md).

Branch main, HEAD e referência local origin/main em 0898c629ef08155e9fea77108f36d8b122191e02; árvore com alterações acumuladas, sem staging. Nenhum commit ou push executado; nenhum commit retroativo inventado. Aguardando revisão independente e autorização explícita. Sessão persistente, inatividade, auditoria e módulos de negócio continuam pendentes.

## Modelo para novos registros
Para cada etapa: objetivo/escopo; decisões novas; arquivos relevantes; comandos executados; resultados; limitações; pendências; commit e hash remoto somente após confirmação real.