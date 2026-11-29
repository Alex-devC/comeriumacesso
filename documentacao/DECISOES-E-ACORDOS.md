# Decisões e acordos

Somente decisões confirmadas ficam aqui. Propostas não aprovadas ficam em `REQUISITOS-E-IDEIAS.md`.

## Diretórios e fluxo
- API em `api/`; React em `cliente/`; agente Windows em `agente/`.
- Documentação em `documentacao/`; referências em `UX/`.
- Preservar `app/`; inspecionar finalidade e obter autorização antes de alterar.
- Craft Anything não decide arquitetura ou diretórios.
- Docker não é dependência obrigatória.
- Não editar arquivos manualmente enquanto uma rodada do Craft estiver em andamento.

## Arquitetura e dados
- API Node.js/TypeScript/NestJS; cliente React/TypeScript/Vite.
- PostgreSQL inicial com Kysely.
- Adaptadores independentes planejados para PostgreSQL, MySQL/MariaDB e SQL Server. Não declarar suporte antes de implementação e testes reais.
- Regras de negócio independentes de SQL PostgreSQL.
- Segredos em `.env`, nunca no Git/logs.
- PostgreSQL: verificar/criar DB_NAME via conexão de manutenção antes do pool; preservar bancos existentes; falha segura sem permissão. Credencial administrativa opcional separada somente por ambiente. Criação automática de outros provedores não implementada.
- Migrações pendentes na inicialização; advisory lock; falha de migração bloqueia startup; nunca executar `down` automaticamente.
- Banco operacional local identificado: `comerium_acesso`. Banco isolado de teste: `comerium_acesso_test`.

## Multiempresa, unidades e permissões
- Usuários têm vínculos explícitos; não existe acesso global implícito.
- Administrador da plataforma é exceção global, sem vínculo artificial.
- Administrador da empresa fica restrito à organização.
- Perfil, vínculo organizacional e compartilhamento são conceitos independentes.
- Compartilhamento distingue consulta e alteração.
- Dados operacionais, movimentações, ocorrências, câmeras e observações internas são privados por padrão.
- Restrição local explícita prevalece.

## Perfis
Perfis básicos: Administrador da empresa, Administração, Síndico, Porteiro e Consulta.
- Administrador não precisa de perfil de negócio; possui acesso administrativo completo dentro do escopo.
- Matriz por módulo: Consultar, Criar, Editar, Excluir, Executar e Administrar.
- Perfis editáveis e exportáveis/importáveis.
- Perfil não concede vínculo nem compartilhamento automaticamente.

## Agentes e equipamentos
- Agentes são comunicadores locais, não proprietários exclusivos dos equipamentos.
- Cada unidade física deve ter ao menos um agente local.
- Cliente local envia comandos diretamente ao agente; cliente remoto solicita à API, que encaminha a agente online/compatível.
- Controlar concorrência quando vários agentes acessam o mesmo equipamento.
- Serviço Windows inicia sem usuário logado; System Tray para estado/diagnóstico.
- Comunicação preferencial agente→API por WebSocket seguro de saída.
- Módulos declaram capacidades reais por modelo, firmware e SDK.
- Isolar SDKs nativos/32-bit/COM problemáticos quando necessário.
- Solicitação, envio ao equipamento e confirmação física são estados distintos.

## UX
- Microsoft Fluent Design; temas claro/escuro.
- Dashboard sem menu lateral; menu principal horizontal e Ribbon.
- Movimentações Recentes na coluna esquerda da área de trabalho.
- Dashboard sem dados fictícios; estados vazios até integração real.
- Design System compartilhado e reutilizável.
- Login por usuário e senha; sem email, crachá ou Windows SSO.
- Rodapé “Desenvolvido por Alex T.I.”.

## Atalhos globais
- Criar mecanismo/helper central reutilizável.
- Cada módulo registra suas ações; evitar listeners duplicados.
- Considerar foco em campos de texto, modais, permissões e conflitos.
- Atalhos acordados: F2 Novo, F3 Pesquisar, F4 Salvar, F5 Atualizar.
- Helper implementado em cliente/src/shortcuts; [registro de comandos](ATALHOS.md). A dashboard registra F5; F2–F4 aguardam módulos com essas ações.
- Esc para fechar modal/cancelar foi sugerido, mas ainda requer confirmação.

## Git
- Cada etapa concluída, revisada e aprovada deve ter seu próprio commit e push.
- Conferir arquivos alterados; excluir segredos.
- Não fazer commit/push sem autorização explícita.
- Confirmar hash remoto e árvore limpa antes da próxima etapa.
- Relatório do agente não substitui inspeção independente.