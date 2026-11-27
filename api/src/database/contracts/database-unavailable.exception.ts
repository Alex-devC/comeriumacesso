import { ServiceUnavailableException } from '@nestjs/common';

export class DatabaseUnavailableException extends ServiceUnavailableException {
  constructor() {
    super('Aplicação não está pronta: banco de dados indisponível.');
  }
}
