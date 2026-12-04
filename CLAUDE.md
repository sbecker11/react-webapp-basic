# CLAUDE.md — react-webapp-basic

Instructions for any AI agent working in this repository. Read this before changing code.

## What this is

A deliberately small full-stack web app: register, log in, profile. It is a simple example
to copy from and build on. Keep it simple: do not add options, settings or abstractions the
task did not ask for.

**It is presented as the result of migrating angular-webapp-basic to React**: the same app
with an Angular client, and the same server, pages, wording, CSS and client tests. Three
rules follow:

- **Keep the two in step.** A behaviour or wording change made here belongs in
  angular-webapp-basic too, and the other way round; say so in the change if you only made
  one. The client tests are shared: keep a test's body free of React (no component names, no
  hooks) so the same test runs against either client.
- **The Angular app comes first in the story.** Write of it as the original and of this app as
  what it was migrated to.
- **Every comparison between the two lives in this project**, in `README.md` under "Migrated
  from Angular". angular-webapp-basic's README, CLAUDE.md and code comments do not mention
  this project or react-webapp-plus, on purpose. Do not add such a mention there.

- `client/` — React 19 + TypeScript, built with Vite.
- `server/` — Express 5 + TypeScript. JSON API under `/api`.
- PostgreSQL 16 runs from `docker-compose.yml`, on host port 5433.
- Ports are deliberately not the usual defaults (web 5175, API 3002, PostgreSQL 5433),
  and the Compose project and databases have their own names, so this app runs side by side
  with react-webapp-plus (5173, 3000, 5432) and angular-webapp-basic (4202, 3004, 5434). Do
  not move them back to the defaults. The
  session cookie is named `react_basic_sid` for the same reason: cookies ignore the port.
- One `.env` at the root configures both sides. `.env.example` documents every variable.
- `client/vite.config.ts` reads that `.env` itself, for the ports only. Do not switch it to
  Vite's `loadEnv`: that copies `NODE_ENV=development` from the file into `vite build`, which
  then ships React's development build (about 500 kB instead of under 300 kB).

## Commands

Run from the repository root.

| Command | What it does |
|---|---|
| `npm run db:up` | Start PostgreSQL, wait until healthy |
| `npm run db:down` | Stop PostgreSQL (data is kept) |
| `npm run dev` | Check the ports, start PostgreSQL (both in `predev`), then API (port 3002) and web app (port 5175) with reload, then open the app in the browser once the API answers (`BROWSER=none` to skip; the plugin is in `client/vite.config.ts`). The same plugin holds `/api` requests until the API first answers, so a page left open from the last run does not report an outage |
| `npm run dev:stop` | Stop the API and web app that `npm run dev` started, from any terminal. PostgreSQL keeps running |
| `npm run stop` | Stop everything from any terminal: the dev servers and PostgreSQL. Data is kept |
| `npm run list-users` | Print every user's id, name, email and creation date in the terminal |
| `npm run delete-user-email -- someone@example.com` | Delete the user with that email, and their sessions. No confirmation, no undo |
| `npm run force-password -- someone@example.com "new password" "hint"` | Set that user's password without the current one, for someone who forgot theirs. The hint is optional; without one the old hint is cleared. Signs them out everywhere. No confirmation, no undo. npm repeats the command, password included, on screen: add `-s` (`npm run -s force-password -- …`) to stop that |
| `npm run health-check` | Say which back-end services are up (API server, database), and how to start the rest. Exit code 1 if any is down |
| `npm test` | Server tests (need PostgreSQL running; `npm test` checks first with `server/test/check-database.ts` and stops with one line if it is not; `globalSetup.ts` does the same when Vitest is started directly), then client tests, each followed by a coverage report |
| `npm run typecheck` | Type-check both packages |
| `npm run build` | Production build of both packages |

A change is not done until `npm run typecheck` and `npm test` both pass.

## How to work here

1. **Spec first.** For any new feature, write a short spec (behaviour, acceptance criteria,
   what is out of scope) and get it agreed before writing code.
2. **Test with the change.** Each acceptance criterion becomes a test, added in the same
   change as the code.
3. **Never weaken a test to make it pass.** Fix the code, or stop and explain why the test is
   wrong. Do not delete, skip or loosen assertions without saying so.
4. **Keep diffs small and in scope.** Do not refactor, rename or reformat things the task did
   not ask for.
5. **No new dependency without a reason** stated in the change description.

## Architecture rules

Server request path: `http/*Routes.ts` → `services/auth.ts` → `repos/*.ts` → PostgreSQL.

- **Routes** parse input with a zod schema (`http/validation.ts`) and shape the response. No
  business rules, no SQL.
- **Services** hold every business rule. They receive the pool and config as arguments; they
  never read `process.env`.
- **Repos** are the only place SQL lives. Always use `$1` parameters, never string-built SQL.
- **`server.ts`** is the only file that reads the environment and wires real dependencies.
  `app.ts` builds the app from whatever it is given, which is how tests build it too.

## Conventions

- **The server sends error codes, not messages.** Errors are
  `{ "error": { "code": "snake_case_code", "fields"?: {...} } }`, thrown as `AppError`. For a
  new code, add its wording to `client/src/lib/messages.ts`.
- **CSS uses the tokens** in `client/src/styles/tokens.css` (`var(--color-…)`,
  `var(--space-…)`). No raw colours or pixel spacing in `global.css`. The app is dark only,
  on purpose: do not add a light theme or a theme setting unless asked.
- **Writes that must succeed or fail together** go in `withTransaction` (`server/src/db.ts`).
  Saving the profile is the example: the update and the sign-out of other devices.
- **Migrations are append-only.** Never edit a file in `server/migrations/` that has been
  applied; add `V002__what_it_does.sql`. The API applies pending migrations when it starts.
- **Every button that calls the API is disabled during an outage.** Give it
  `disabled={... || servicesDown}` with `const servicesDown = useServiceDown()`
  (`client/src/status/ServiceStatusContext.tsx`). A new back-end service gets a probe in
  `createHealthCheck` (`server/src/server.ts`), a name in `SERVICE_NAMES`
  (`client/src/api/health.ts`) and its wording in `components/ServiceStatusNotice.tsx`.
  `npm run health-check` (`server/src/cli/health-check.ts`) needs the same probe, plus a name
  and a start hint.
- **Forms** use the `FormField` component so labels, hints and errors stay accessible.
  The Log in, Profile and Change password forms validate as you type: `fieldErrors` is worked
  out on every render from the field values (no error state, no "touched" flags), every field
  that is empty or wrong shows its message from the first render, and the submit button is
  `disabled` while any message shows. `onSubmit` checks again, for the Enter key. An error
  that only the server can find (an email already taken) is kept beside the value it was
  about. Register still validates when its button is pressed.
  It also gives every `type="password"` field its show/hide eye button; do not build a
  password input without it.
- **Dialogs** are built on `components/Modal.tsx`, which handles focus, Tab and Escape.
  `ConfirmDialog` asks a yes-or-no question; `PasswordDialog` asks for the current password.
  Mark the element that should take focus with `data-autofocus`.
- **Log out and Change password ask over the home page.** Both go to `/` first and open their
  question there. A question that outlives its page cannot be kept in that page's state:
  Log out keeps it in `Layout`, Change password in `auth/PasswordChange.tsx`, which sends the
  change and reports the result, done or refused, in a dialog on the home page. Neither ever
  returns to the page it started from.
- **The README shows the pages** with the screenshots in `docs/screenshots/` (880 pixels wide,
  at double density, with a made-up account). A change to how a page looks means taking that
  page's screenshot again.
- **Client validation mirrors the server** (`client/src/lib/validation.ts` and
  `server/src/http/validation.ts`). Change both together; the server is the authority.

## Security invariants — do not regress

1. Passwords are stored only as scrypt hashes (`security/passwords.ts`).
2. Session tokens are stored only as SHA-256 hashes; the raw value exists only in the cookie.
3. The session cookie is `httpOnly`, `sameSite=lax`, and `secure` in production.
4. Login gives one error for unknown email and wrong password. (The hint lookup in item 8 is
   a deliberate exception to what this protects: it gives away emails that have a hint.)
5. The `User` object sent to the client never contains `password_hash`.
6. Never log passwords, tokens, or request bodies from `/api/auth` or `PATCH /api/me`.
7. Changing the name or the email (profile page) or the password (change-password page) needs
   the current password and saves nothing if it is wrong. A session alone must never be enough.
   The rule lives in `updateProfile` (`services/auth.ts`), not in the page's dialog; sending
   the saved name back unchanged is not a change. A new email or password also signs out every
   other session; a new name does not. The one way around the current password is the
   `force-password` terminal command (`forcePassword` in `services/auth.ts`): it is not on the
   service object the routes get, and no route may ever call it. It keeps every other rule
   (password length, hint rules, hash only) and ends all of that user's sessions.
8. The password hint (`users.password_hint`) is plain text, so `hintFor` (`services/auth.ts`)
   refuses one that contains its password. It is written only together with a password: at
   registration, or with a new password, which replaces the old hint or clears it. It is in
   the `User` object, which only its signed-in owner receives, and it is given to the login
   page before sign-in by `POST /api/auth/password-hint` (`passwordHintForEmail`), which
   takes the email in the body, never in the URL, answers `null` alike for an unknown email
   and for a user with no hint, sets no cookie, and sits behind the `/api/auth` rate limit.
   Keep all four of those. Never put the hint in a failed login's answer. Never log it.

Items 1, 2, 4, 5, 7 and 8 each have a test in `server/test/auth.test.ts`, which also checks the
cookie is `httpOnly`. If you change one deliberately, change its test in the same commit and
say why.

## Testing

- **Server:** Vitest + supertest against a real PostgreSQL database (`react_basic_test`). Nothing is
  faked — see `server/test/helpers.ts` — except that `ctx.outage.database = true` makes the
  health check report the database as down. Tests empty the tables before each case.
- **Client:** Vitest + React Testing Library in jsdom. `src/test/helpers.tsx` mounts the whole
  app at a URL with a scripted `fetch`. Query by role and label, as a user would.
  `'GET /api/health': health('database')` scripts an outage; a handler that throws is a
  request that got no answer. `src/ServiceStatus.test.tsx` covers the outage dialog.
- **Coverage:** both `test` scripts run `vitest run --coverage` (`@vitest/coverage-v8`), set up
  in `server/vitest.config.ts` and `client/vite.config.ts`. The terminal table leaves out files
  at 100%; `coverage/index.html` in each half has every file. Files no test loads count as 0%,
  so entry points (`server.ts`, `main.tsx`, the CLI scripts) pull the totals down. There is no
  threshold, so coverage never fails a run.

## Known gaps (not bugs — decide before building on them)

- The login page shows a password hint to anyone who types its email (asked for on purpose).
  So the lookup tells a stranger that an email is registered, when it has a hint, and gives
  them the hint to guess from; the rate limit (100 requests per 15 minutes per address, shared
  with login) only slows that down. Users with no hint are not given away.
- A session can read the account's password hint. Someone holding a borrowed or stolen
  session still cannot change anything without the password, but the hint may help them
  guess it. That is the cost of showing the hint to its owner.
- No password reset in the app, and neither sign-up nor an email change verifies the address.
  A forgotten password is only recoverable by someone with a terminal and the database:
  `npm run force-password`. A typo in a new email is only recoverable while the user still
  knows the password.
- `list-users` prints ids and emails to the terminal, `delete-user-email` deletes without
  asking, and `force-password` replaces a password without asking and takes it on the command
  line, where it stays in the shell history. All three act on the database named in `.env`:
  fine locally, think before pointing them at real data.
- English only; text is written directly in the pages.
- Dark theme only; there is no light theme and no theme setting.
- The API survives the database going away, but it still will not start without it.
- `dev` and `db:up` run `check-ports` first (`server/src/cli/portCheck.ts`) and start nothing if
  another container or program holds a port they need. It asks Docker, then `lsof` and `ps`;
  where one is missing it reports less, never blocks more.
- `dev:stop` and `stop` find the dev servers with `lsof` and `ps`, so they are macOS and Linux
  only. `server/src/cli/processTree.ts` decides what gets stopped: only processes running from
  this folder, and never a shell or the program that launched `npm run dev`. Keep it that way.
- The page cannot tell a stopped API server from a stopped Vite server or a lost network
  connection: all three show as "API server".
- Rate limiting is in-memory, so it is per process.
- Migrations run when the API starts, which suits one server process, not several.
- No production serving of the client build, no CI pipeline, no deployment config.

The fuller sibling project, react-webapp-plus, has password reset by email, Sign in with
Google, two languages, and Docker images. Look there before designing any of those.
