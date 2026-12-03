// Stops what `npm run dev` started, from any terminal:  npm run dev:stop
// That is the API and the web app. The database container keeps running;
// `npm run stop` stops that too.
//
// Only servers running from this project's folder are stopped. If another program holds
// one of the ports, it is reported and left alone.
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { formatStopReport, stopDevServers } from './stopDev.js';

const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

const results = await stopDevServers(repoRoot, [
  { name: 'API', port: loadConfig().port },
  // The same variable and default as client/vite.config.ts. loadConfig() has read .env.
  { name: 'Web app', port: Number(process.env.WEB_PORT || 5175) },
]);
console.log(formatStopReport(results));
