import type { PolicyRepository } from '../src/profiles/model';
export function policyStub(overrides: Partial<PolicyRepository> = {}): PolicyRepository {
  return {
    catalog: jest.fn(),
    effective: jest.fn().mockResolvedValue([]),
    profiles: jest.fn().mockResolvedValue([]),
    saveProfile: jest.fn(),
    importProfiles: jest.fn(),
    bindings: jest.fn(),
    replaceBindings: jest.fn(),
    sharing: jest.fn(),
    saveSharing: jest.fn(),
    ...overrides,
  };
}
