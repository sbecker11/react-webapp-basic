import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPool } from '../src/db.js';
import { createHealthCheck } from '../src/health.js';
import { migrate } from '../src/migrate.js';
import { createAuthService } from '../src/services/auth.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL_TEST ?? 'postgres://postgres:postgres@localhost:5433/basic_test';

/**
 * The real app on a real PostgreSQL test database. Nothing is faked, except that setting
 * `outage.database` makes the health check see the database as down.
 */
export async function createTestContext() {
  const pool = createPool(TEST_DATABASE_URL);
  await migrate(pool);

  const config = loadConfig({ NODE_ENV: 'test', DATABASE_URL: TEST_DATABASE_URL });
  const outage = { database: false };
  const health = createHealthCheck(
    {
      database: () =>
        outage.database ? Promise.reject(new Error('database is down')) : pool.query('SELECT 1'),
    },
    // No caching, so each request in a test sees the outage it just set.
    { cacheMs: 0 },
  );
  const app = createApp({ auth: createAuthService({ pool, config }), health, config });

  return {
    app,
    pool,
    outage,
    /** A client that keeps cookies between requests, like a browser. */
    browser: () => request.agent(app),
    /** Empties every table. Call before each test. */
    async reset() {
      await pool.query('TRUNCATE users CASCADE');
      outage.database = false;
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
