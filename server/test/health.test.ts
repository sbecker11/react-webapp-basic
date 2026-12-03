import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPool } from '../src/db.js';
import { createHealthCheck } from '../src/health.js';
import { createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;

beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

describe('GET /api/health', () => {
  it('reports the database as up when it answers', async () => {
    const response = await request(ctx.app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok', services: { database: 'up' } });
    // A cached answer would keep an outage dialog open after the service is back.
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('answers 503 and names the database when the database is down', async () => {
    ctx.outage.database = true;

    const response = await request(ctx.app).get('/api/health');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'degraded', services: { database: 'down' } });
  });

  it('reports the database as up again once it is back', async () => {
    ctx.outage.database = true;
    await request(ctx.app).get('/api/health').expect(503);

    ctx.outage.database = false;

    await request(ctx.app).get('/api/health').expect(200);
  });
});

describe('the health check', () => {
  it('reports a database that refuses connections as down', async () => {
    // Port 1 has no PostgreSQL behind it, like a stopped database container.
    const pool = createPool('postgres://nobody@localhost:1/nowhere');
    const health = createHealthCheck({ database: () => pool.query('SELECT 1') });

    expect(await health()).toEqual({ status: 'degraded', services: { database: 'down' } });
    await pool.end();
  });

  it('reports a service that does not answer in time as down', async () => {
    const health = createHealthCheck({ database: () => new Promise(() => {}) }, { timeoutMs: 20 });

    expect(await health()).toEqual({ status: 'degraded', services: { database: 'down' } });
  });

  it('reuses a recent report instead of probing again for every caller', async () => {
    const probe = vi.fn(async () => {});
    const health = createHealthCheck({ database: probe }, { cacheMs: 60_000 });

    await Promise.all([health(), health(), health()]);

    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('probes again once the report is older than the cache window', async () => {
    const probe = vi.fn(async () => {});
    const health = createHealthCheck({ database: probe }, { cacheMs: 0 });

    await health();
    await health();

    expect(probe).toHaveBeenCalledTimes(2);
  });
});
