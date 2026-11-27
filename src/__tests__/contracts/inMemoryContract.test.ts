import {
  InMemoryAlertRepository,
  InMemoryCommandRepository,
  InMemoryPoleRepository,
  InMemoryReadingRepository,
} from '../../infrastructure/repositories/InMemoryRepositories';
import { defineRepositoryContractTests } from './repositoryContract';

defineRepositoryContractTests('InMemory', {
  async create() {
    return {
      poleRepo: new InMemoryPoleRepository(),
      readingRepo: new InMemoryReadingRepository(),
      commandRepo: new InMemoryCommandRepository(),
      alertRepo: new InMemoryAlertRepository(),
      cleanup: async () => undefined,
    };
  },
});
