import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { migrate } from '../src/migrate.js';
import { createAuthService } from '../src/services/auth.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5433/basic_test';

/** The real app on a real PostgreSQL test database. Nothing is faked. */
export async function createTestContext() {
  const pool = createPool(TEST_DATABASE_URL);
  await migrate(pool);

  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL });
  const app = createApp({ auth: createAuthService({ pool, config }), config });

  return {
    app,
    pool,
    /** A client that keeps cookies between requests, like a browser. */
    browser: () => request.agent(app),
    /** Empties every table. Call before each test. */
    async reset() {
      await pool.query('TRUNCATE users CASCADE');
    },
    async close() {
      await pool.end();
    },
  };
}

export type TestContext = Awaited<ReturnType<typeof createTestContext>>;

export const alice = {
  email: 'alice@example.test',
  password: 'correct-horse-battery',
  displayName: 'Alice Example',
};

export const bob = {
  email: 'bob@example.test',
  password: 'staple-battery-horse',
  displayName: 'Bob Example',
};
