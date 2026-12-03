// Stops a start command before it starts anything, when a port it needs is in use by
// something else:  npm run check-ports -w server -- <dev | db>
// `npm run dev` and the Docker start commands run this first. It prints who holds each
// port and exits with 1; with every port free (or already ours, for containers) it prints
// nothing and exits with 0.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// Loads .env, where the ports can be changed.
import '../config.js';
import { findPortProblems, formatPortProblems, type PortNeed } from './portCheck.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));
const port = (name: string, fallback: number) => Number(process.env[name] || fallback);

const database: PortNeed = {
  name: 'Database',
  port: port('POSTGRES_PORT', 5433),
  ownIsFine: true,
};

/** The ports each start command is about to use. */
const groups: Record<string, PortNeed[]> = {
  // `npm run dev`: the database it starts first, then the two servers.
  dev: [
    database,
    { name: 'API', port: port('API_PORT', 3002), ownIsFine: false },
    { name: 'Web app', port: port('WEB_PORT', 5175), ownIsFine: false },
  ],
  // `npm run db:up`
  db: [database],
};

const asked = process.argv[2] ?? '';
const needs = groups[asked];
if (!needs) {
  console.error(`Usage: check-ports <${Object.keys(groups).join(' | ')}>`);
  process.exit(2);
}

// Containers of this project carry the Compose project name from docker-compose.yml.
const compose = readFileSync(new URL('docker-compose.yml', `file://${repoRoot}`), 'utf8');
const project = /^name:\s*(\S+)/m.exec(compose)?.[1] ?? 'react-webapp-basic';

const problems = await findPortProblems(needs, { project, root: repoRoot });
if (problems.length) {
  console.error(formatPortProblems(problems));
  process.exit(1);
}
