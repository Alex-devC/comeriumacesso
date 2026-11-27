import { createLogger } from './logging';

describe('Logs estruturados', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('escreve um registro JSON e mantém campos estruturados', () => {
    const output = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const logger = createLogger('log');
    logger.log({ event: 'http_request', requestId: 'test-id', statusCode: 200 }, 'HTTP');
    expect(output).toHaveBeenCalledTimes(1);
    const line = output.mock.calls[0]?.[0];
    expect(typeof line).toBe('string');
    const record: unknown = JSON.parse(String(line));
    expect(record).toMatchObject({
      level: 'log',
      context: 'HTTP',
      message: { event: 'http_request', requestId: 'test-id', statusCode: 200 },
    });
  });

  it('respeita o limite de nível configurado', () => {
    const logger = createLogger('warn');
    expect(logger.isLevelEnabled('error')).toBe(true);
    expect(logger.isLevelEnabled('warn')).toBe(true);
    expect(logger.isLevelEnabled('log')).toBe(false);
    expect(logger.isLevelEnabled('debug')).toBe(false);
  });
});
