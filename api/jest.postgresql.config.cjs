module.exports = {
  ...require('./jest.config.cjs'),
  testMatch: ['**/*.postgresql-spec.ts'],
  testTimeout: 20000,
};
