# COMERIUM ACESSO

<p align="center"><strong>Plataforma multimarca de controle de acesso</strong><br>Gestão integrada de empresas, unidades, pessoas, autorizações e equipamentos.</p>

<p align="center">
<img alt="Status" src="https://img.shields.io/badge/status-em%20desenvolvimento-blue">
<img alt="API" src="https://img.shields.io/badge/API-NestJS%20%2B%20TypeScript-red">
<img alt="Cliente" src="https://img.shields.io/badge/Cliente-React%20%2B%20TypeScript-61DAFB">
<img alt="Banco" src="https://img.shields.io/badge/Banco-PostgreSQL-4169E1">
</p>

---

## Visão do produto
O **COMERIUM ACESSO** é um sistema multimarca de controle de acesso. Separa regras de negócio, interface web e comunicação local com equipamentos para integrar fabricantes diferentes sem acoplar o domínio a SDKs específicos.

## Componentes

| Componente | Diretório | Responsabilidade |
|---|---|---|
| API | `api/` | Regras de negócio, autenticação, autorização e persistência |
| Cliente web | `cliente/` | Interface React para operação e administração |
| Agente Windows | `agente/` | Comunicação local com equipamentos e SDKs |
| Runtime existente | `app/` | Preservar finalidade; alterar somente após inspeção e autorização |
| Documentação | `documentacao/` | Decisões, requisitos, ideias e histórico |
| Referências UX | `UX/` | Designs e materiais de referência |

**Regra de diretórios:** API somente em `api/`; React somente em `cliente/`; agente somente em `agente/`. O Craft Anything não escolhe arquitetura ou diretórios. Preservar `app/` e não criar nela implementação paralela.

## Tecnologias
- API: Node.js, TypeScript e NestJS.
- Cliente: React, TypeScript e Vite.
- Persistência inicial: PostgreSQL com Kysely.
- Bancos planejados: PostgreSQL, MySQL/MariaDB e SQL Server por adaptadores independentes. Só declarar suporte após implementação e testes reais.
- Agente Windows: C#/.NET previsto; ainda não implementado.
- UX: Microsoft Fluent Design, temas claro e escuro.
- Docker não é dependência obrigatória.

Regras de negócio não devem depender diretamente de SQL específico do PostgreSQL. Segredos ficam em `.env`, nunca no Git/logs. Migrações pendentes devem rodar na inicialização com advisory lock; falha impede a API de ficar pronta; nunca executar rollback automático.

## Interface
Barra institucional, navegação horizontal, Ribbon, contexto organizacional, dashboard sem menu lateral, Movimentações Recentes à esquerda e indicadores/atalhos à direita. Temas claro e escuro mantêm a mesma estrutura.

A dashboard não exibe dados fictícios. Módulos não integrados apresentam estados vazios ou indisponibilidade explícita. Indicadores consultam dados reais conforme os módulos forem implementados.

## Estado do desenvolvimento

| Etapa | Entrega | Situação |
|---|---|---|
| 01 | Fundação da API | Validada; commit registrado |
| 02 | Persistência e PostgreSQL | Validada; commit registrado |
| 03 | Fundação do cliente e login visual | Implementada; aguardando Git |
| 04 | Organização, usuários, perfis e autenticação | Implementada e validada; aguardando Git |
| 05 | Login real, primeiro acesso e dashboard inicial | Implementada e testada; aguardando Git |
| 06 | Refinamento visual e Design System | Revisada; aguardando Git |
| Regularização 03–06 | Criação PostgreSQL, limitador e helper F2–F5 | Implementados e testados; aguardando revisão e Git |

Consulte o [histórico](documentacao/HISTORICO-ETAPAS.md) e o [relatório da regularização](documentacao/REGULARIZACAO-ETAPAS-03-A-06.md) para resultados, limitações e estado do Git.

## Ambiente local
A API usa `api/.env`, criado a partir de `api/.env.example`. Nunca incluir credenciais no Git. Configuração operacional identificada: PostgreSQL em `localhost:5432`, banco `comerium_acesso`. O banco `comerium_acesso_test` é reservado a testes isolados. Confirmar o banco-alvo antes de executar testes ou migrações.

## Regularização das Etapas 03–06

Startup PostgreSQL verifica/cria o banco e executa só migrações pendentes antes de abrir HTTP, com advisory locks e falha segura. Credencial administrativa opcional fica exclusivamente no ambiente. O limitador conta falhas, serializa tentativas concorrentes e informa tempo restante; os contadores são locais à instância e reiniciam com a API. O [helper F2–F5](documentacao/ATALHOS.md) respeita foco, modais e permissões; a dashboard registra F5 para consultar a conexão real.

| Validação desta rodada | Resultado |
|---|---|
| API: build, TypeScript, ESLint, Prettier | Aprovados |
| Jest / PostgreSQL isolado / smoke | 82 / 57 / 4 aprovados |
| Cliente: build, TypeScript, ESLint | Aprovados |
| Vitest / Playwright com API e banco reais | 68 / 20 aprovados; zero ignorados nesta rodada |
| Health / readiness do build atual no banco operacional | HTTP 200 / 200 |
| Craft rebuild_check | Build e inicialização aprovados; verifica o empacotador existente |

Sessão persistente, inatividade, auditoria persistente, proteção distribuída de login e módulos de negócio/equipamentos continuam pendentes. Os 8 Playwright ignorados na revisão anterior não foram contabilizados como aprovados naquela revisão; nesta rodada foram efetivamente executados pelo runner isolado.

## Processo de desenvolvimento e Git
Cada etapa: definir escopo; preparar prompt; executar no Craft; revisar arquivos e caminhos; executar build/testes; corrigir e revalidar; atualizar documentação; após aprovação explícita, criar commit e push; confirmar hash remoto e árvore limpa. Só então iniciar a próxima etapa.

Branch verificada: main; último commit e referência local origin/main: 0898c629ef08155e9fea77108f36d8b122191e02. A árvore contém alterações acumuladas das Etapas 03–06 e desta regularização, sem commits intermediários e sem arquivos no índice. Preparar um registro coerente após revisão, sem inventar snapshots retroativos. Nenhum commit ou push nesta rodada. Excluir do Git .env, segredos, dependências, bancos, logs e saídas temporárias.

## Documentação viva
- [Decisões e acordos](documentacao/DECISOES-E-ACORDOS.md): decisões confirmadas.
- [Requisitos e ideias](documentacao/REQUISITOS-E-IDEIAS.md): requisitos, propostas e pendências.
- [Histórico das etapas](documentacao/HISTORICO-ETAPAS.md): entregas, validações e Git.

Uma ideia discutida não vira decisão automaticamente. Atualizar o histórico ao final de cada etapa e este README quando houver mudanças relevantes.
