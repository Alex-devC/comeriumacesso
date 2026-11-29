import { environmentFiles, validateEnvironment } from './environment';
const secret = process.env.JWT_SECRET!;
const validate = (input: Record<string, unknown>) =>
  validateEnvironment({ JWT_SECRET: secret, ...input });

describe('Configuração do ambiente', () => {
  it('aplica padrões locais seguros sem depender de banco', () => {
    expect(validate({})).toEqual({
      NODE_ENV: 'development',
      HOST: '127.0.0.1',
      PORT: 3000,
      CORS_ORIGINS: [],
      CORS_CREDENTIALS: false,
      LOG_LEVEL: 'log',
      DATABASE_PROVIDER: 'postgresql',
      DB_HOST: 'localhost',
      DB_PORT: 5432,
      DB_NAME: 'comerium_acesso',
      DB_USER: 'postgres',
      DB_PASSWORD: '',
      DB_ADMIN_DATABASE: 'postgres',
      DB_POOL_MIN: 1,
      DB_POOL_MAX: 10,
      DB_CONNECTION_TIMEOUT_MS: 5000,
      DB_SSL: false,
      JWT_SECRET: secret,
      JWT_TTL_SECONDS: 900,
      JWT_ISSUER: 'comerium-acesso',
      JWT_AUDIENCE: 'comerium-acesso-api',
      AUTH_LOGIN_MAX_ATTEMPTS: 5,
      AUTH_LOGIN_IP_MAX_ATTEMPTS: 25,
      AUTH_LOGIN_WINDOW_SECONDS: 300,
    });
  });

  it('converte valores válidos e aceita IPv6', () => {
    expect(
      validate({
        NODE_ENV: 'production',
        HOST: '::1',
        PORT: '8080',
        CORS_ORIGINS: 'https://portal.example.com, http://localhost:5173',
        CORS_CREDENTIALS: 'true',
        LOG_LEVEL: 'warn',
      }),
    ).toMatchObject({
      HOST: '::1',
      PORT: 8080,
      CORS_CREDENTIALS: true,
      CORS_ORIGINS: ['https://portal.example.com', 'http://localhost:5173'],
    });
  });

  it.each([
    ['NODE_ENV', 'staging'],
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '3000abc'],
    ['PORT', '3.5'],
    ['HOST', 'http://localhost'],
    ['HOST', ''],
    ['CORS_ORIGINS', '*'],
    ['CORS_ORIGINS', 'null'],
    ['CORS_ORIGINS', 'https://example.com/path'],
    ['CORS_ORIGINS', 'https://user:password@example.com'],
    ['CORS_ORIGINS', 'https://example.com/'],
    ['CORS_CREDENTIALS', 'yes'],
    ['LOG_LEVEL', 'all'],
    ['DATABASE_PROVIDER', 'mysql'],
    ['DATABASE_PROVIDER', 'sqlserver'],
    ['DATABASE_PROVIDER', 'sqlite'],
    ['DB_HOST', ''],
    ['DB_NAME', ''],
    ['DB_NAME', 'unsafe;drop database x'],
    ['DB_NAME', 'x'.repeat(64)],
    ['DB_ADMIN_DATABASE', 'unsafe"name'],
    ['AUTH_LOGIN_IP_MAX_ATTEMPTS', '4'],
    ['DB_ADMIN_USER', 'without-password'],
    ['DB_USER', ''],
    ['DB_PORT', '0'],
    ['DB_PORT', '65536'],
    ['DB_PORT', '5432abc'],
    ['DB_POOL_MIN', '-1'],
    ['DB_POOL_MAX', '0'],
    ['DB_POOL_MAX', '101'],
    ['DB_CONNECTION_TIMEOUT_MS', '0'],
    ['DB_CONNECTION_TIMEOUT_MS', '120001'],
    ['DB_SSL', 'yes'],
  ])('rejeita %s=%s', (key, value) => {
    expect(() => validate({ [key]: value })).toThrow(key);
  });

  it('exige origem explícita ao habilitar credenciais CORS', () => {
    expect(() => validate({ CORS_CREDENTIALS: 'true' })).toThrow('CORS_CREDENTIALS');
  });

  it('recusa limites invertidos do pool e provedores não implementados', () => {
    expect(() =>
      validate({ DB_POOL_MIN: '11', DB_POOL_MAX: '10', DB_PASSWORD: 'PRIVATE' }),
    ).toThrow('DB_POOL_MIN');
    expect(() => validate({ DATABASE_PROVIDER: 'PRIVATE' })).toThrow(
      'Provedor não implementado; utilize postgresql.',
    );
  });

  it('não revela valores inválidos na mensagem de falha', () => {
    try {
      validate({ HOST: 'private-password@host', PORT: 'secret-port' });
      throw new Error('A configuração deveria ter sido recusada.');
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe('Variáveis de ambiente inválidas: HOST, PORT.');
    }
  });

  it('isola testes e produção dos arquivos locais', () => {
    expect(environmentFiles('test')).toEqual([]);
    expect(environmentFiles('production')).toEqual([]);
    expect(environmentFiles('invalid')).toEqual([]);
    expect(environmentFiles('development')).toEqual([
      '.env.development.local',
      '.env.development',
      '.env',
    ]);
    expect(environmentFiles(undefined)).toEqual(environmentFiles('development'));
  });
});
