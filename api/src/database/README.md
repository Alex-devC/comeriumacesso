# Persistência — contratos e adaptadores

A Etapa 02 implementa somente PostgreSQL real com Kysely e `pg`. Os diretórios
`adapters/mysql/` e `adapters/sqlserver/` contêm apenas `.gitkeep`.

## Contratos e composição

`contracts/database.ts` define identificação (`DatabaseProvider`), configuração
básica genérica por provedor (`ConnectionConfiguration<P>`), disponibilidade
(`DatabaseAvailability`) e persistência (`DatabaseAdapter<Schema>`):

- `initialize()` cria os recursos uma vez e verifica conectividade.
- `isInitialized` informa que os recursos foram criados e não foram encerrados;
  não significa que o servidor está disponível.
- `isAvailable()` sonda a conexão real e retorna booleano.
- `getPersistence()` entrega o Kysely tipado compartilhado.
- `transaction(callback)` confirma ou reverte usando o callback do Kysely.
- `close()` libera recursos e é idempotente; uma instância encerrada não reinicia.

`DatabaseSchema` está vazio até existir especificação funcional. A configuração
específica de PostgreSQL acrescenta pool, SSL e timeouts. O contrato não promete
igualdade de recursos, tipos ou níveis de isolamento entre provedores. Não há
repositório genérico e nenhuma opção exclusiva de PostgreSQL é exigida de outro
banco. Acesso ao Kysely permite uma base de consulta tipada; não torna SQL e DDL
automaticamente portáveis.

`database.module.ts` é o ponto de composição: uma factory lê a configuração
central validada, escolhe o adaptador implementado e exporta `DATABASE_ADAPTER`.
O ciclo NestJS chama `initialize`/`close`. Saúde conhece somente disponibilidade;
controllers não conhecem `pg` nem contêm SQL. Módulos funcionais futuros definirão
seus próprios contratos e terão implementações nas pastas dos adaptadores.

## PostgreSQL e falhas

`postgresql.config.ts` é o único mapeamento da configuração validada para o
adaptador. `postgresql.adapter.ts` mantém um pool `pg` e um Kysely por aplicação.
O pool abre conexões sob demanda, mantém o mínimo ocioso quando há conexões e
respeita o máximo. Não é criada conexão por requisição. Transações reservam a
mesma conexão até commit/rollback e a devolvem ao pool.

O bootstrap aguarda uma sondagem limitada pelo timeout. Uma falha externa é
registrada como indisponibilidade e não impede HTTP. Cada `/health/ready` faz
sondagem, compartilhando consultas simultâneas em andamento. A próxima sondagem
pode reconectar após falhas sem substituir o adaptador. `/health` é independente.
O início do encerramento invalida o adaptador e o pool é fechado, mesmo se só
foram executadas sondagens e o driver Kysely ainda não abriu conexão.

Logs usam eventos fixos (`database_initialized`, `database_available`,
`database_unavailable`, `database_closed`) e provedor, com emissão de mudanças de
estado para evitar repetição. Objetos de erro do driver, configuração, SQL,
parâmetros, nomes de usuário e senhas não são registrados. O filtro HTTP conhece
somente a exceção segura de indisponibilidade e preserva o envelope central.

`DB_CONNECTION_TIMEOUT_MS` limita conexão/aquisição e consultas; o PostgreSQL
recebe também `statement_timeout` e `idle_in_transaction_session_timeout`.
Considere cada fase separadamente ao estabelecer limites de HTTP. SSL verdadeiro
exige validação do certificado, sem `rejectUnauthorized: false`. Adaptações
futuras de CA, timeouts longos ou níveis de isolamento devem ser específicas.

## Operação e migrações

As instruções completas, variáveis e comandos de criação estão no
[README da API](../../README.md). O banco de desenvolvimento é `comerium_acesso`;
verifique sua existência com `pg_database`. Se ausente, crie manualmente com
`CREATE DATABASE comerium_acesso;`. A API não administra criação/remoção de bancos.

`postgresql.migrations.ts` usa `Migrator` e `FileMigrationProvider` do Kysely.
`migrate.ts` carrega somente o módulo de configuração e não inicia HTTP:

```sh
npm run db:migrate:status
npm run db:migrate
npm run db:migrate:down -- --confirm
```

A última operação exige `NODE_ENV=development`; test/production são recusados
mesmo com confirmação. Validação ocorre antes da conexão. `down` reverte somente
uma migração. Não há migração no bootstrap nem tabelas funcionais nesta entrega.
O retorno `error` do Migrator é tratado e resulta em saída 1 sanitizada, nunca em
sucesso falso. Recursos da CLI são liberados no `finally`.

Migrações PostgreSQL futuras ficam em `api/migrations/postgresql/`, exportam
`up`/`down` e usam nomes crescentes. A CLI TypeScript lê `.ts` ou `.js`, sem
depender do diretório de chamada. Os metadados padrão são `kysely_migration` e
`kysely_migration_lock`. O status não exige que já existam. O executor aceita
schema de metadados separado para testes isolados, sem mudar o ambiente normal.

## Testes reais e isolamento

`npm run test:postgresql` exige banco existente explicitamente em `DB_NAME`, com
sufixo `_test`; não usa `.env` e não aceita o banco de desenvolvimento. Sem
conexão real a suíte falha. Um schema com UUID reúne tabelas temporárias e
metadados; arquivos temporários e schema são removidos ao final. Nenhum banco é
apagado, recriado ou substituído por SQLite.

A suíte cobre conexão válida, recusa de conexão, senha errada, banco ausente,
timeout de handshake via proxy TCP com PostgreSQL real, sondagem, consultas,
commit, rollback, inicialização, reuso e encerramento do pool. Exercita o executor
com migração temporária, estados pending/applied, reversão recusada e explícita,
remoção da tabela, além de health 200/503 e recuperação da mesma aplicação por
proxy TCP. Testes HTTP sem banco da Etapa 01 usam dublê apenas do contrato de
saúde e não constituem evidência de PostgreSQL operacional.

## Inclusão futura de outro adaptador

1. Definir a configuração Zod e a versão efetivamente suportada do banco.
2. Implementar o contrato de ciclo/persistência no diretório correspondente com
   driver e dialeto próprios. Não criar classe que declare suporte sem funcionar.
3. Registrar o provedor no ponto de composição e liberá-lo na validação central.
   Os módulos funcionais continuam usando seus próprios contratos de persistência.
4. Manter SQL, repositórios e migrações específicos no adaptador/provedor. Criar
   executor e testes reais isolados, incluindo saúde, falhas e encerramento.
5. Documentar limitações e só declarar suporte após validação no servidor real.

Diferenças que precisam de decisão e testes específicos:

| Área                  | Exemplos                                                      |
| --------------------- | ------------------------------------------------------------- |
| Tipos e identificação | serial/identity/sequências, UUID, bigint/decimal e retorno JS |
| JSON e datas          | JSONB/JSON/texto, precisão, timezone e serialização           |
| Identificadores       | schemas, catálogos, quoting, case sensitivity e collations    |
| DML                   | returning/output, upsert, parâmetros, paginação e limites     |
| Transações            | isolamento, locks, deadlocks, savepoints e DDL transacional   |
| Estruturas            | índices parciais/filtrados, constraints e recursos por versão |
| Operação              | autenticação, TLS, pool, timeout, códigos de erro e shutdown  |
| Migrações             | locks, atomicidade e capacidade de reversão de cada DDL       |

MySQL e MariaDB também divergem entre si e entre versões. Não prometer equivalência
por compartilharem um dialeto. Não inserir SQL específico em serviços de negócio.
