import { isIP } from 'node:net';
import { z } from 'zod';

const booleanString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const integer = (fallback: string, min: number, max: number) =>
  z
    .string()
    .regex(/^\d+$/)
    .default(fallback)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));

function isOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    HOST: z
      .string()
      .default('127.0.0.1')
      .refine(
        (value) =>
          isIP(value) !== 0 ||
          /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)*[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/.test(
            value,
          ),
        'Use um endereço IP ou hostname válido.',
      ),
    PORT: z
      .string()
      .regex(/^\d+$/)
      .default('3000')
      .transform(Number)
      .pipe(z.number().int().min(1).max(65535)),
    CORS_ORIGINS: z
      .string()
      .default('')
      .transform((value) =>
        value
          .split(',')
          .map((origin) => origin.trim())
          .filter(Boolean),
      )
      .refine(
        (origins) => origins.every(isOrigin),
        'Use somente origens HTTP(S) exatas, sem caminho ou curinga.',
      ),
    CORS_CREDENTIALS: booleanString,
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'log', 'debug', 'verbose']).default('log'),
    DATABASE_PROVIDER: z.enum(['postgresql']).default('postgresql'),
    DB_HOST: z.string().min(1).default('localhost'),
    DB_PORT: integer('5432', 1, 65535),
    DB_NAME: z
      .string()
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/)
      .default('comerium_acesso'),
    DB_USER: z.string().min(1).default('postgres'),
    // Sem senha implícita. Credenciais locais pertencem ao ambiente, nunca ao código.
    DB_PASSWORD: z.string().default(''),
    DB_ADMIN_DATABASE: z
      .string()
      .regex(/^[a-zA-Z_][a-zA-Z0-9_]{0,62}$/)
      .default('postgres'),
    DB_ADMIN_USER: z.string().min(1).optional(),
    DB_ADMIN_PASSWORD: z.string().optional(),
    DB_POOL_MIN: integer('1', 0, 100),
    DB_POOL_MAX: integer('10', 1, 100),
    DB_CONNECTION_TIMEOUT_MS: integer('5000', 1, 120000),
    DB_SSL: booleanString,
    JWT_SECRET: z.string().min(43).max(512),
    JWT_TTL_SECONDS: integer('900', 60, 86400),
    JWT_ISSUER: z.string().trim().min(1).max(200).default('comerium-acesso'),
    JWT_AUDIENCE: z.string().trim().min(1).max(200).default('comerium-acesso-api'),
    AUTH_LOGIN_MAX_ATTEMPTS: integer('5', 1, 100),
    AUTH_LOGIN_IP_MAX_ATTEMPTS: integer('25', 1, 10000),
    AUTH_LOGIN_WINDOW_SECONDS: integer('300', 1, 3600),
  })
  .superRefine((environment, context) => {
    if (
      (environment.DB_ADMIN_USER === undefined) !==
      (environment.DB_ADMIN_PASSWORD === undefined)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['DB_ADMIN_USER'],
        message: 'Defina usuário e senha administrativos juntos.',
      });
    }
    if (environment.AUTH_LOGIN_IP_MAX_ATTEMPTS < environment.AUTH_LOGIN_MAX_ATTEMPTS) {
      context.addIssue({
        code: 'custom',
        path: ['AUTH_LOGIN_IP_MAX_ATTEMPTS'],
        message: 'Limite IP deve ser maior ou igual ao limite por usuário.',
      });
    }
    if (environment.DB_POOL_MIN > environment.DB_POOL_MAX) {
      context.addIssue({
        code: 'custom',
        path: ['DB_POOL_MIN'],
        message: 'Mínimo maior que máximo.',
      });
    }
    if (environment.CORS_CREDENTIALS && environment.CORS_ORIGINS.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['CORS_CREDENTIALS'],
        message: 'Credenciais CORS exigem ao menos uma origem explícita.',
      });
    }
  });

export type Environment = z.infer<typeof schema>;

export function validateEnvironment(input: Record<string, unknown>): Environment {
  const result = schema.safeParse(input);
  if (!result.success) {
    const variables = [...new Set(result.error.issues.map((issue) => issue.path.join('.')))];
    // Nunca inclui valores fornecidos, pois futuras variáveis poderão conter segredos.
    const providerMessage = variables.includes('DATABASE_PROVIDER')
      ? ' Provedor não implementado; utilize postgresql.'
      : '';
    throw new Error(`Variáveis de ambiente inválidas: ${variables.join(', ')}.${providerMessage}`);
  }
  return result.data;
}

export function environmentFiles(nodeEnvironment: string | undefined): string[] {
  // Testes e produção recebem configuração apenas do processo.
  return nodeEnvironment === undefined || nodeEnvironment === 'development'
    ? ['.env.development.local', '.env.development', '.env']
    : [];
}
