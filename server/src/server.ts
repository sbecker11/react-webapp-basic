import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';
import { createAuthService } from './services/auth.js';

// Composition root: the only place that reads the environment and wires real dependencies.
const config = loadConfig();
const pool = createPool(config.databaseUrl);

// Bring the schema up to date before serving. Fine for one server process; with several,
// run migrations as a separate deploy step instead.
const ran = await migrate(pool);
if (ran.length) console.log(`Applied migrations: ${ran.join(', ')}`);

const auth = createAuthService({ pool, config });

const server = createApp({ auth, config }).listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      void pool.end().then(() => process.exit(0));
    });
  });
}
