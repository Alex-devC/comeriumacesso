# COMERIUM ACESSO — API

Etapa 02: infraestrutura de persistência PostgreSQL com Kysely e `pg`, sobre a
estrutura NestJS da Etapa 01. Não há módulos funcionais, autenticação ou tabelas
de negócio. Cliente e agente não foram modificados; a Etapa 03 não foi iniciada.

## Instalação e execução

Requisitos: Node.js **24.x**, npm **11.x** e PostgreSQL local (validado com 17.5).
Execute nesta pasta:

```sh
npm ci
```

```powershell
Copy-Item .env.example .env
npm run start:dev
```

Preencha `DB_PASSWORD` no `.env` com a senha instalada, sem registrá-la no
repositório. O exemplo versionável deixa a senha vazia; o código não possui senha
implícita. `.env` é ignorado pelo Git.
A API mantém HTTP acessível se o PostgreSQL estiver indisponível.

`npm start` inicia sem observar arquivos. `npm run build` compila a API;
`npm run start:prod` inicia `dist/main.js` com ambiente de produção. Injete as
variáveis no processo em produção. `npm ci --omit=dev` instala apenas o runtime
após compilar; ferramentas de migração TypeScript exigem as dependências de
desenvolvimento no ambiente operacional que executa as migrações.

## Configuração centralizada

A política da Etapa 01 foi preservada: em desenvolvimento a precedência é
processo, `.env.development.local`, `.env.development`, `.env`. Selecione `NODE_ENV`
no processo. Testes e produção **ignoram arquivos `.env`**. Logs são desativados
em testes; as ferramentas de linha de comando emitem seu resultado técnico.

| Variável                   | Padrão            | Validação/uso                                       |
| -------------------------- | ----------------- | --------------------------------------------------- |
| `NODE_ENV`                 | `development`     | `development`, `test`, `production`                 |
| `HOST`                     | `127.0.0.1`       | IP ou hostname de escuta                            |
| `PORT`                     | `3000`            | Inteiro de 1 a 65535                                |
| `CORS_ORIGINS`             | vazio             | Origens HTTP(S) exatas separadas por vírgula        |
| `CORS_CREDENTIALS`         | `false`           | `true` exige origens explícitas                     |
| `LOG_LEVEL`                | `log`             | `fatal`, `error`, `warn`, `log`, `debug`, `verbose` |
| `DATABASE_PROVIDER`        | `postgresql`      | Único provedor implementado                         |
| `DB_HOST`                  | `localhost`       | Host não vazio                                      |
| `DB_PORT`                  | `5432`            | Inteiro de 1 a 65535                                |
| `DB_NAME`                  | `comerium_acesso` | Nome não vazio                                      |
| `DB_USER`                  | `postgres`        | Usuário não vazio                                   |
| `DB_PASSWORD`              | vazio             | Informada somente no ambiente                       |
| `DB_POOL_MIN`              | `1`               | Inteiro de 0 a 100, menor ou igual ao máximo        |
| `DB_POOL_MAX`              | `10`              | Inteiro de 1 a 100                                  |
| `DB_CONNECTION_TIMEOUT_MS` | `5000`            | Inteiro de 1 a 120000 ms                            |
| `DB_SSL`                   | `false`           | Somente `true`/`false`; true verifica certificado   |

Ambiente inválido impede inicialização com saída 1. São informados apenas nomes
de variáveis; provedor não implementado recebe orientação para usar `postgresql`.
Não há fallback de banco nem leitura de variáveis espalhada nos adaptadores.

`DB_POOL_MIN` é o limite de retenção ociosa do `pg`, sem pré-aquecimento de todas
as conexões. O bootstrap executa uma sondagem real. O timeout limita abertura,
aquisição de conexão e consultas; no PostgreSQL também configura
`statement_timeout` e `idle_in_transaction_session_timeout`. Cada fase tem seu
próprio limite. Operações futuras longas, inclusive migrações, devem ajustar esse
valor explicitamente. Não desative a validação de certificados para habilitar SSL.

## PostgreSQL local e criação do banco

Confirme o servidor, a porta e a senha antes de iniciar. Com `psql` instalado:

```sh
psql -X -h localhost -p 5432 -U postgres -d postgres -c "SELECT datname FROM pg_database WHERE datname = 'comerium_acesso';"
```

Se não retornar uma linha, um operador pode executar **uma vez**:

```sql
CREATE DATABASE comerium_acesso;
```

```sh
psql -X -h localhost -p 5432 -U postgres -d postgres -c "CREATE DATABASE comerium_acesso;"
psql -X -h localhost -p 5432 -U postgres -d comerium_acesso -c "SELECT 1;"
```

A aplicação não cria, apaga ou recria bancos. Nenhum comando `DROP DATABASE` faz
parte da implementação. Na validação desta entrega o PostgreSQL respondeu, mas
`comerium_acesso` não existia; ele foi preservado nesse estado. Até sua criação e
configuração válida, `/health` retorna 200 e `/health/ready` retorna 503.

## Endpoints técnicos, erros e segurança

| Método e rota                 | Resposta                  | Significado                                                          |
| ----------------------------- | ------------------------- | -------------------------------------------------------------------- |
| `GET /health`                 | 200, `{"status":"ok"}`    | HTTP ativo, sem acessar o banco                                      |
| `GET /health/ready`           | 200, `{"status":"ready"}` | Bootstrap concluído, adaptador inicializado e sondagem real aprovada |
| `GET /health/ready` sem banco | 503                       | Aplicação não pronta por indisponibilidade do banco                  |

```sh
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/health/ready
```

O erro de banco mantém o envelope central (`statusCode`, `error`, `message`,
`requestId`, `timestamp`) e a mensagem fixa
`Aplicação não está pronta: banco de dados indisponível.`. O bootstrap e o
encerramento também impedem prontidão. Sondagens simultâneas compartilham a
consulta em andamento; sucessos não são armazenados como substituto de conexão.
O pool continua tentando em novas sondagens após falhas e recupera sem reiniciar
a API. Shutdown destrói Kysely e encerra o pool, incluindo o caso sem consultas
Kysely prévias. `SIGINT`/`SIGTERM` usam os hooks do NestJS quando suportados pelo
sistema operacional; no Windows depende do gerenciador do processo.

O filtro central preserva mensagens genéricas para outros erros e libera somente
a mensagem fixa de indisponibilidade. Logs JSON registram eventos de inicialização,
mudanças de disponibilidade e encerramento com provedor, sem objetos de erro do
driver, SQL, parâmetros ou configuração. Não são registrados senhas, corpos,
queries, cookies ou headers. `X-Request-Id`, correlação, CORS e tratamento de
400/404/500 da Etapa 01 continuam presentes. Rotas de escrita não foram criadas.
CORS não substitui autenticação.

## Arquitetura e estrutura

```text
api/
  src/config/                         # Zod e política de ambiente existente
  src/database/
    contracts/                        # Provedor, conexão, disponibilidade, ciclo de vida, Kysely e transações
    database.module.ts                # Factory e ciclo de vida; exporta DATABASE_ADAPTER
    migrate.ts                        # CLI isolada, não inicia o servidor HTTP
    adapters/
      postgresql/                     # Configuração, pool real e Migrator
      mysql/.gitkeep                  # Reserva, sem implementação
      sqlserver/.gitkeep              # Reserva, sem implementação
  migrations/
    postgresql/.gitkeep               # Pronto para migrações versionadas, sem modelo de negócio
    mysql/.gitkeep
    sqlserver/.gitkeep
  tests/database.postgresql-spec.ts   # Integração real, opt-in e isolada
  jest.postgresql.config.cjs
```

`DATABASE_ADAPTER` injeta um `DatabaseAdapter<DatabaseSchema>` gerenciado pelo
NestJS. Há uma instância por aplicação, compartilhada por consultas e transações.
O schema tipado está vazio deliberadamente. Cada módulo futuro definirá seu
próprio contrato de persistência e implementação dentro do adaptador; não há
repositório genérico nem SQL de PostgreSQL em controllers/serviços de negócio.
A saúde depende somente do contrato de disponibilidade. Veja os detalhes e
limites de portabilidade em [src/database/README.md](src/database/README.md).

## Migrações

```sh
npm run db:migrate:status
npm run db:migrate
```

Para reverter **uma** migração, somente em desenvolvimento, com confirmação
explícita (o script não força a mudança de ambiente):

```powershell
$env:NODE_ENV='development'
npm run db:migrate:down -- --confirm
```

`down` sem confirmação, em `test` ou em `production` falha antes de conectar.
Nenhuma migração é executada no bootstrap. O `Migrator` do Kysely controla ordem,
lock e tabelas técnicas `kysely_migration` e `kysely_migration_lock` quando se
executa migração. `status` pode consultar um banco sem essas tabelas. A pasta de
PostgreSQL está vazia de propósito: nenhuma tabela funcional foi especificada.

Migrações futuras devem ficar em `migrations/postgresql/`, com nomes crescentes
como `202612010001_descricao.ts`, exportando `up` e `down` tipados com Kysely.
Os scripts usam `ts-node` e também aceitam `.js`. A pasta resolve pela localização
do código, sem depender do diretório de chamada. Não remova ou edite migrações já
aplicadas. Cada provedor terá arquivos e decisões de SQL próprios.

## Testes e qualidade

```sh
npm run build
npm run typecheck
npm run lint
npm run format:check
npm test
```

`npm test` preserva os cenários da Etapa 01; a suíte HTTP usa apenas um dublê de
disponibilidade, não declara PostgreSQL aprovado. Os testes reais são separados
e **falham**, sem skip silencioso, quando o banco de teste não está configurado.

Crie um banco isolado uma vez, sem reaproveitar o desenvolvimento:

```sql
CREATE DATABASE comerium_acesso_test;
```

Em PowerShell, injete as credenciais reais apenas na sessão de testes:

```powershell
$env:DB_NAME='comerium_acesso_test'
$env:DB_USER='postgres'
# Preencha DB_PASSWORD no processo com a senha local real.
npm run test:postgresql
npm run test:smoke
Remove-Item Env:DB_NAME
Remove-Item Env:DB_PASSWORD -ErrorAction SilentlyContinue
```

A suíte recusa `DB_NAME` ausente ou sem sufixo `_test` antes de conectar. Usa schema
com UUID, migração em pasta temporária e limpeza em `finally`. Não cria nem apaga
bancos automaticamente. Todos os objetos de teste e os metadados de sua migração
ficam no schema isolado e são removidos; o banco de teste permanece disponível.
Falhas abruptas do processo podem exigir remoção manual do schema `test_<uuid>`
no **banco de teste**, após identificar seu dono.

São cobertos os 15 requisitos: conexão válida, falha de conexão, senha incorreta,
banco inexistente, timeout, disponibilidade, ciclo do pool, consulta, commit,
rollback, migração, status, reversão controlada e HTTP com/sem PostgreSQL.
Timeout e queda/retorno da rede são provocados com proxy TCP para o PostgreSQL
real; não se substitui o servidor por banco simulado nem se interrompe o serviço
compartilhado da máquina. A recuperação ocorre na mesma aplicação e no mesmo pool.

O smoke compila e inicia processos de produção em portas livres. Seus quatro
cenários comprovam separadamente vivacidade 200 sem banco, prontidão 200 com
PostgreSQL real, prontidão 503 sem banco e rejeição segura de ambiente inválido.
Respostas HTTP e logs são verificados contra exposição de credenciais. O cenário
positivo exige `DB_NAME` explícito terminado em `_test` e as credenciais desse
banco já existente; falha antes de iniciar sem essa proteção. Os cenários sem
banco usam somente loopback, porta indisponível e credenciais fictícias, sem
herdar a conexão local. Nenhum banco é criado automaticamente; se necessário,
solicite ao responsável a criação de `comerium_acesso_test`. Processos são
encerrados ao final. A integração também confirma a ausência do schema após
removê-lo.
Continuam disponíveis `test:unit`, `test:e2e` e `test:cov`.

## Dependências adicionadas

| Dependência       | Motivo                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| `kysely` 0.28.x   | Query builder tipado, dialeto e Migrator; linha com CommonJS compatível com TypeScript/Jest existentes |
| `pg` 8.x          | Driver PostgreSQL e pool oficial                                                                       |
| `@types/pg` (dev) | Tipos do driver, sem relaxar TypeScript strict                                                         |

As versões exatas estão no lockfile. A linha 0.29 de Kysely é ESM-only; manteve-se
a linha 0.28 para preservar CommonJS e os testes, sem substituir configurações.
Não foi instalado ORM adicional. Zod, ESLint, Prettier, NestJS e o tratamento
centralizado foram mantidos. A instalação reportou zero vulnerabilidades.

## Relatório da Etapa 02

A lista de arquivos alterados e os resultados finais estão em
[ETAPA-02-VALIDACAO.md](ETAPA-02-VALIDACAO.md). A implementação está em `api/`;
`app/` continua compilando e empacotando a mesma API. Seu painel técnico foi
ajustado apenas para exibir o HTTP 503 legítimo da prontidão na captura, sem
substituir a resposta real. Não foram modificados cliente, agente ou referências
UX. Não foram criados módulos ou tabelas de negócio. MySQL/MariaDB e SQL Server
permanecem reservas sem adaptadores fictícios. Etapa 03 aguarda autorização.
