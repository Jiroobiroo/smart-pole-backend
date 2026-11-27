import { MongoConnection } from '../../infrastructure/database/MongoConnection';
import { MongoAlertRepository } from '../../infrastructure/repositories/MongoAlertRepository';
import { MongoCommandRepository } from '../../infrastructure/repositories/MongoCommandRepository';
import { MongoPoleRepository } from '../../infrastructure/repositories/MongoPoleRepository';
import { MongoReadingRepository } from '../../infrastructure/repositories/MongoReadingRepository';
import { ConsoleLogger } from '../../shared/logger/Logger';
import { defineRepositoryContractTests } from './repositoryContract';

const mongoTestUri = process.env['MONGO_TEST_URI'];

if (mongoTestUri) {
  let conn: MongoConnection;
  const dbName = `smart_pole_test_${Date.now()}`;

  defineRepositoryContractTests('MongoDB', {
    async create() {
      const logger = new ConsoleLogger('error');
      conn = new MongoConnection(mongoTestUri, dbName, logger);
      await conn.connect();
      await conn.db.dropDatabase();

      const poleRepo = new MongoPoleRepository(conn);
      const readingRepo = new MongoReadingRepository(conn, logger);
      const commandRepo = new MongoCommandRepository(conn);
      const alertRepo = new MongoAlertRepository(conn);

      await readingRepo.ensureCollection(1);
      await commandRepo.ensureIndexes();
      await alertRepo.ensureIndexes();

      return {
        poleRepo,
        readingRepo,
        commandRepo,
        alertRepo,
        cleanup: async () => {
          await conn.db.dropDatabase();
          await conn.disconnect();
        },
      };
    },
  });
} else {
  describe('Repository Contract [MongoDB]', () => {
    test.skip('Skipped until MONGO_TEST_URI is set', () => {
      // Runs automatically when MONGO_TEST_URI is provided in CI/local environment
    });
  });
}
