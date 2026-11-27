import { environmentFiles, validateEnvironment } from './environment';

describe('Configuração do ambiente', () => {
  it('aplica padrões locais seguros sem depender de banco', () => {
    expect(validateEnvironment({})).toEqual({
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
      DB_POOL_MIN: 1,
      DB_POOL_MAX: 10,
      DB_CONNECTION_TIMEOUT_MS: 5000,
      DB_SSL: false,
    });
  });

  it('converte valores válidos e aceita IPv6', () => {
    expect(
      validateEnvironment({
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
    expect(() => validateEnvironment({ [key]: value })).toThrow(key);
  });

  it('exige origem explícita ao habilitar credenciais CORS', () => {
    expect(() => validateEnvironment({ CORS_CREDENTIALS: 'true' })).toThrow('CORS_CREDENTIALS');
  });

  it('recusa limites invertidos do pool e provedores não implementados', () => {
    expect(() =>
      validateEnvironment({ DB_POOL_MIN: '11', DB_POOL_MAX: '10', DB_PASSWORD: 'PRIVATE' }),
    ).toThrow('DB_POOL_MIN');
    expect(() => validateEnvironment({ DATABASE_PROVIDER: 'PRIVATE' })).toThrow(
      'Provedor não implementado; utilize postgresql.',
    );
  });

  it('não revela valores inválidos na mensagem de falha', () => {
    try {
      validateEnvironment({ HOST: 'private-password@host', PORT: 'secret-port' });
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
