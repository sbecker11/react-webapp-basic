// Sets one user's password, found by email, without the current password:
//   npm run force-password -- someone@example.com "new password" "optional hint"
// For someone who forgot their password: the app has no password reset.
// Terminal only on purpose: there is no API route or page that does this.
// There is no "are you sure?" and no undo. It acts on the database named in .env.
// The password is typed on the command line, so it stays in your shell history, and npm
// repeats the command on screen unless you run it with -s (npm run -s force-password -- ...).
import { loadConfig } from '../config.js';
import { createPool } from '../db.js';
import { runForcePassword } from './forcePassword.js';

const pool = createPool(loadConfig().databaseUrl);
try {
  const outcome = await runForcePassword(pool, process.argv.slice(2));
  for (const line of outcome.lines) {
    if (outcome.ok) console.log(line);
    else console.error(line);
  }
  if (!outcome.ok) process.exitCode = 1;
} catch (error) {
  // A refused connection arrives with an empty message and the reason in `code`.
  const { message, code } = error as { message?: string; code?: string };
  console.error(`Could not change the password: ${message || code || String(error)}`);
  console.error('Is the database running? Start it with: npm run db:up');
  process.exitCode = 1;
} finally {
  await pool.end();
}
