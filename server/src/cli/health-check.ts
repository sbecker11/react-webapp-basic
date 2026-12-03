// Says which back-end services are up:  npm run health-check
// The same two the page reports on: the API server and the database.
//
// With no argument it asks the API started by `npm run dev`. To ask another address:
//   npm run health-check -- http://localhost:5175
//
// Exits with 0 when everything is up and 1 when anything is down, so scripts can use it.
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { createHealthCheck } from '../health.js';
import { anyDown, formatHealthReport, gatherHealth } from './healthReport.js';

const NAMES = { api: 'API server', database: 'Database' };
const FIXES = {
  api: 'start it with `npm run dev`',
  database: 'start it with `npm run db:up`',
};

const args = process.argv.slice(2);
let asked: string | undefined;
try {
  if (args.length > 1) throw new Error('too many arguments');
  if (args[0]) asked = new URL(args[0]).origin;
} catch {
  console.error('Usage: npm run health-check [-- http://localhost:5175]');
  process.exit(1);
}

const config = loadConfig();
const apiUrls = [asked ?? `http://localhost:${config.port}`];

// Only connects if the API does not answer, so creating the pool costs nothing otherwise.
const pool = createPool(config.databaseUrl);
const direct = createHealthCheck({ database: () => pool.query('SELECT 1') });

const rows = await gatherHealth({ apiUrls, direct });
console.log(formatHealthReport(rows, NAMES, FIXES));
// Exit outright: a connection attempt that timed out may still be pending, and waiting for
// the pool to close would hold the terminal until it gives up.
process.exit(anyDown(rows) ? 1 : 0);
