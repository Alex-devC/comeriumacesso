import { ConflictException } from '@nestjs/common';

export class ProfileImportConflictException extends ConflictException {
  constructor(readonly conflicts: string[]) {
    super();
  }
}
