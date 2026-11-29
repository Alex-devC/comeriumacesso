# Persistência e migrações

PostgreSQL é o único provedor funcional. DatabaseAdapter preserva inicialização, disponibilidade, Kysely tipado, transações e encerramento. Domínio usa AccessRepository e PolicyRepository; SQL/locks ficam nos adaptadores. Schema tipado combina AccessSchema e PolicySchema. Não há suporte simulado a outros provedores.

DatabaseLifecycle aguarda StartupMigrations antes do bootstrap de saúde/HTTP. Falha de conexão/migração fecha recursos e aborta startup. Após iniciar, perda de conexão mantém diagnóstico e produz 503 na prontidão; recuperação reutiliza pool.

FileMigrationProvider/Migrator Kysely usa advisory lock PostgreSQL em conexão dedicada, verifica histórico sob lock, aplica arquivos ordenados e libera lock. Tentativa é transacional; migrações já confirmadas não são revertidas/repetidas. Antes do pool, ensurePostgresqlDatabase verifica/cria somente o PostgreSQL configurado por conexão de manutenção, com identificadores validados/delimitados e advisory lock próprio. Não remove nem recria bancos existentes e não chama down. DB_ADMIN_DATABASE tem padrão postgres; DB_ADMIN_USER/DB_ADMIN_PASSWORD opcionais separam a credencial de criação da aplicação. Erros de conexão/permissão abortam startup com mensagem segura. Metadados kysely_migration/kysely_migration_lock ficam no schema atual; testes usuais usam schemas UUID próprios em comerium_acesso_test; a suíte bootstrap cria um banco UUID descartável terminado em _test após confirmar ausência. Consulte o relatório de regularização.

Comandos db:migrate:status e db:migrate continuam disponíveis. db:migrate:down permanece restrito a development com confirmação explícita, nunca é chamado no startup, e 004/005 recusam exclusão de histórico. O teste legado de reversão usa somente migração temporária no próprio schema e não chama esse comando automaticamente.

Pool, TLS, timeouts e sanitização foram preservados. Driver/SQL/parâmetros/credenciais não entram nos logs. Consulte [README](../../README.md) e [relatório](../../ETAPA-04-VALIDACAO.md).
