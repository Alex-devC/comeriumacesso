import { Logger } from '@nestjs/common';
import { Kysely, PostgresDialect, type Transaction } from 'kysely';
import { Client, Pool } from 'pg';
import type { DatabaseAdapter, DatabaseSchema } from '../../contracts/database';
import type { PostgreSQLConfiguration } from './postgresql.config';
import { ensurePostgresqlDatabase } from './postgresql.bootstrap';

type ConnectionCallback = ((error: Error) => void) | ((error: null, client: Client) => void);

class ManagedPostgreSQLClient extends Client {
  override connect(): Promise<Client>;
  override connect(callback: ConnectionCallback): void;
  override connect(callback?: ConnectionCallback): Promise<Client> | void {
    if (!callback) {
      return new Promise<Client>((resolve, reject) => {
        this.connect((error: Error | null) => {
          if (error) reject(error);
          else resolve(this);
        });
      });
    }
    const complete = callback as (error: Error | null, client: Client) => void;
    super.connect((error: Error | null) => {
      // pg-pool removes failed clients without closing locally rejected SASL
      // handshakes (e.g. an empty password), leaving an untracked socket alive.
      if (error) void this.end().catch(() => undefined);
      complete(error, this);
    });
  }
}

export class PostgreSQLAdapter<Schema = DatabaseSchema> implements DatabaseAdapter<Schema> {
  readonly provider = 'postgresql' as const;
  private readonly logger = new Logger('PostgreSQL');
  private pool?: Pool;
  private persistence?: Kysely<Schema>;
  private closed = false;
  private closing?: Promise<void>;
  private availability?: Promise<boolean>;
  private lastAvailable?: boolean;

  constructor(private readonly configuration: PostgreSQLConfiguration) {}

  ensureDatabase(): Promise<void> {
    return ensurePostgresqlDatabase(this.configuration);
  }

  get isInitialized(): boolean {
    return this.persistence !== undefined && !this.closed;
  }

  async initialize(): Promise<void> {
    if (this.closed) throw new Error('Persistência encerrada.');
    if (!this.pool) {
      const config = this.configuration;
      this.pool = new Pool({
        Client: ManagedPostgreSQLClient,
        host: config.host,
        port: config.port,
        database: config.database,
        user: config.user,
        password: config.password,
        min: config.poolMin,
        max: config.poolMax,
        connectionTimeoutMillis: config.connectionTimeoutMs,
        query_timeout: config.connectionTimeoutMs,
        statement_timeout: config.connectionTimeoutMs,
        idle_in_transaction_session_timeout: config.connectionTimeoutMs,
        ssl: config.ssl ? { rejectUnauthorized: true } : false,
        application_name: 'comerium_acesso_api',
      });
      // Erros de clientes ociosos são consumidos; jamais registrar o objeto do driver.
      this.pool.on('error', () => {
        this.recordAvailability(false);
      });
      this.persistence = new Kysely<Schema>({ dialect: new PostgresDialect({ pool: this.pool }) });
      this.logger.log({ event: 'database_initialized', provider: this.provider });
    }
    // Falha externa não impede o diagnóstico HTTP; o pool permite tentativas futuras.
    await this.isAvailable();
  }

  getPersistence(): Kysely<Schema> {
    if (!this.isInitialized || !this.persistence) throw new Error('Persistência não inicializada.');
    return this.persistence;
  }

  async transaction<Result>(
    operation: (transaction: Transaction<Schema>) => Promise<Result>,
  ): Promise<Result> {
    return this.getPersistence().transaction().execute(operation);
  }

  async isAvailable(): Promise<boolean> {
    if (!this.isInitialized) return false;
    // Requisições simultâneas compartilham a sondagem em curso, sem cache de sucesso.
    this.availability ??= this.probe().finally(() => {
      this.availability = undefined;
    });
    return this.availability;
  }

  private async probe(): Promise<boolean> {
    try {
      await this.pool!.query('SELECT 1');
      const available = this.isInitialized;
      this.recordAvailability(available);
      return available;
    } catch {
      this.recordAvailability(false);
      return false;
    }
  }

  private recordAvailability(available: boolean): void {
    if (this.lastAvailable === available) return;
    this.lastAvailable = available;
    const event = {
      event: available ? 'database_available' : 'database_unavailable',
      provider: this.provider,
    };
    if (available) this.logger.log(event);
    else this.logger.warn(event);
  }

  poolStatus(): { total: number; idle: number; waiting: number; closed: boolean } {
    return {
      total: this.pool?.totalCount ?? 0,
      idle: this.pool?.idleCount ?? 0,
      waiting: this.pool?.waitingCount ?? 0,
      closed: this.closed,
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    this.closing ??= (async () => {
      // Encerrar também o pool caso nenhum consumidor tenha inicializado o driver Kysely.
      try {
        await this.persistence?.destroy();
      } finally {
        if (this.pool && !this.pool.ended) await this.pool.end();
      }
      this.logger.log({ event: 'database_closed', provider: this.provider });
    })();
    return this.closing;
  }
}
