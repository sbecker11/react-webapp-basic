# react-webapp-basic

A small full-stack web app to copy from: React + TypeScript (Vite), Express, PostgreSQL in
Docker, with tests on both sides.

**It is the result of an Angular-to-React migration.** The app was first written with an
Angular client, [angular-webapp-basic](https://github.com/sbecker11/angular-webapp-basic).
The server, the pages, the wording, the CSS and the tests were kept; only the client
framework changed. Put the two side by side to see what each Angular piece became. See
[Migrated from Angular](#migrated-from-angular).

## Architecture at a glance

Two diagrams to find your way around the code. Each box is a file or a folder; a solid arrow
points from the code that calls to the code it calls, and a dotted arrow says what it means.

### Client

```mermaid
flowchart TD
  main["main.tsx<br/>BrowserRouter<br/>ServiceStatusProvider<br/>AuthProvider"]
  routes["App.tsx<br/>the route table"]
  layout["components/Layout.tsx<br/>header, nav, Log out dialog"]
  pages["pages/<br/>HomePage · RegisterPage<br/>LoginPage · NotFoundPage<br/>behind auth/ProtectedRoute:<br/>ProfilePage<br/>ChangePasswordPage"]
  components["components/<br/>FormField · Alert<br/>PasswordDialog<br/>ConfirmDialog<br/>ServiceStatusNotice<br/>Modal, under every dialog"]
  lib["lib/<br/>validation.ts<br/>the field rules<br/>messages.ts<br/>error code to wording"]

  subgraph state["State · React context, read with hooks"]
    passwordChange["auth/PasswordChange.tsx<br/>asks and sends<br/>a password change"]
    authContext["auth/AuthContext.tsx<br/>who is signed in"]
    statusContext["status/<br/>ServiceStatusContext.tsx<br/>which services are down"]
  end

  subgraph apiLayer["api/"]
    authApi["auth.ts<br/>typed calls"]
    client["client.ts<br/>fetch wrapper, ApiError"]
    healthApi["health.ts<br/>GET /api/health"]
  end

  proxy["Vite dev server<br/>port 5175, forwards /api"]
  express["Express API<br/>port 3002"]

  main --> routes --> layout --> pages
  pages --> components & lib & state
  passwordChange --> authContext --> statusContext
  authContext --> authApi --> client
  statusContext --> healthApi
  client -. "reports server trouble" .-> statusContext
  client & healthApi --> proxy --> express
```

Folders: [pages](client/src/pages) · [components](client/src/components) ·
[auth](client/src/auth) · [status](client/src/status) · [api](client/src/api) ·
[lib](client/src/lib). The full list is under [Where things are](#where-things-are), and
the Angular file each of these came from under [Migrated from Angular](#migrated-from-angular).

### Server

```mermaid
flowchart TD
  web["Web app in the browser<br/>/api requests carry<br/>the session cookie"]

  subgraph api["Express API · server/src · port 3002"]
    entry["server.ts<br/>reads .env, builds the pool,<br/>wires and starts it all"]

    subgraph appbox["app.ts · createApp"]
      mw["helmet, JSON body, cookies<br/>rate limit, error handler"]
      healthRoute["GET /api/health"]
    end

    subgraph http["http/ · parse the input, shape the answer"]
      authRoutes["authRoutes.ts<br/>register · login<br/>password-hint · logout"]
      meRoutes["meRoutes.ts<br/>GET and PATCH /api/me"]
      session["session.ts<br/>session cookie, requireUser"]
      validation["validation.ts<br/>zod schemas"]
    end

    subgraph services["services/ · every account rule"]
      auth["auth.ts"]
    end

    subgraph security["security/"]
      passwords["passwords.ts<br/>scrypt password hashes"]
      tokens["tokens.ts<br/>random tokens, SHA-256"]
    end

    subgraph repos["repos/ · the only SQL"]
      users["users.ts"]
      sessions["sessions.ts"]
    end

    health["health.ts"]
    db["db.ts<br/>connection pool, withTransaction"]
    migrate["migrate.ts"]
  end

  cli["cli/ · terminal commands<br/>list-users<br/>delete-user-email<br/>force-password<br/>health-check"]
  sql["migrations/*.sql"]
  pg[("PostgreSQL · port 5433<br/>users · sessions<br/>schema_migrations")]

  web --> mw
  mw --> healthRoute & authRoutes & meRoutes
  authRoutes & meRoutes --> validation & session
  authRoutes & meRoutes & session --> auth
  auth --> passwords & tokens & users & sessions
  healthRoute --> health
  users & sessions & health & migrate --> db
  db --> pg
  migrate --> sql
  entry -. "at start" .-> migrate
  entry -. "builds" .-> mw
  cli --> auth & users & health
```

Folders: [http](server/src/http) · [services](server/src/services) ·
[repos](server/src/repos) · [security](server/src/security) · [cli](server/src/cli) ·
[migrations](server/migrations). The rules each layer keeps are in `CLAUDE.md`.

## What the app does

**Pages:** home, register, log in, profile, change password.
**Dark theme only.** There is no light theme and no theme setting.

<p align="center">
  <img src="docs/screenshots/home.png" alt="The home page, signed out" width="49%"> <img src="docs/screenshots/register.png" alt="The Register page, filled in" width="49%">
</p>

**Log in, Profile and Change password check their fields as you type.** Each field that is
empty or wrong says so underneath, from the moment the page opens, and the page's button stays
disabled, and grey, until every field is right. Optional fields may stay empty.

<p align="center">
  <img src="docs/screenshots/login.png" alt="The Log in page: the empty password field says it is required, the button is off, and the ? button has shown the saved hint" width="60%">
</p>

**Profile:** change your name and email. Save changes opens a dialog that asks for your
current password; nothing is sent until you give it, and a wrong one keeps the dialog open for
another try. A new email also signs out your other devices. Save changes also stays disabled
until something differs from what is saved.

<p align="center">
  <img src="docs/screenshots/profile.png" alt="The profile page with nothing changed, so Save changes is off" width="49%"> <img src="docs/screenshots/profile-confirm.png" alt="The dialog that asks for the current password, showing the hint" width="49%">
</p>

**Change password** has its own page, linked from the profile. It has four fields: current
password, new password, an optional hint for the new password, and the new password again;
its button stays disabled until the three passwords are filled in and the two new ones match.
Pressing the button goes to the home page and asks "Change your password?" there, before
anything is sent; cancelling leaves you on the home page. Once it is done a second dialog
says so, and your other devices are signed out. If the change is refused, a wrong current
password for instance, a dialog on the home page gives the reason; you stay on the home page
and the form does not keep what you typed.

<p align="center">
  <img src="docs/screenshots/change-password.png" alt="The Change password page: the two new passwords differ, so the button is off" width="49%"> <img src="docs/screenshots/change-password-confirm.png" alt="The question Change your password? asked over the home page" width="49%">
</p>

**Password fields** have an eye button at their right edge that shows what was typed and
hides it again. Every password field has one, the dialogs' included.

**Password hint (optional).** You can save a reminder for your password when you register,
and a new one whenever you change the password; a new password with no hint clears the old
hint. When a hint is saved, a **?** button to the left of the eye on every "Current password"
field shows it under the field for two seconds; with no hint saved there is no **?** button.
The login page has the same **?** on its Password field: it appears a moment after you finish
typing an email that has a hint, and goes when the email changes. That means anyone who types
your email there can read your hint, so write one that helps only you.
The hint is stored as written, so one that contains the password is refused.

**Log out** goes to the home page first, then asks "Log out?" there. Cancelling leaves you
signed in on the home page.

**When a service is down** the page says which one, in a dialog, and turns off the buttons
that cannot work until it is back. It keeps checking by itself. More under
[Design decisions](#design-decisions).

<p align="center">
  <img src="docs/screenshots/service-unavailable.png" alt="The Service unavailable dialog, naming the database" width="60%">
</p>

This is the simple version. Its bigger sibling,
[react-webapp-plus](https://github.com/sbecker11/react-webapp-plus), adds Sign in with
Google, password reset by email, a second language, and a run-everything-in-Docker setup.

## Run it

Needs Node 22.12+ and Docker. With nvm, `nvm use` picks the version from `.nvmrc`.

First time only:

```bash
cp .env.example .env
npm install
```

Every time:

```bash
npm run dev
```

`npm run dev` starts PostgreSQL first (it runs `npm run db:up` for you, which needs Docker
running), then the API and the web app.

It then opens http://localhost:5175 in your browser, once the API answers. If the API has
not answered after ten seconds, the page opens anyway. To start without opening a browser:
`BROWSER=none npm run dev`.

Before starting anything, `npm run dev` and `npm run db:up` check the ports they are about
to use. If another project's container or another program holds one, they name it and stop.
A second `npm run dev` is told the first is still running. This project's own database
container being up already is fine.

If the API still finds no database when it starts, it prints one line saying so and stops,
instead of a stack trace: run `npm run db:up` and restart `npm run dev`. It does the same
when a PostgreSQL answers but refuses the login, which usually means another project's
database has taken port 5433. `npm test` makes the same two checks before it runs anything.

To stop: Ctrl-C in the terminal running `npm run dev` stops the API and the web app but
leaves PostgreSQL running; `npm run db:down` stops that. Or, from any
terminal, `npm run stop` does both.

## The commands

Run every command from the repository root. The project is one npm workspace with two
halves, `server` and `client`, so one `npm install` at the root installs both.

### Everyday commands

These are the scripts in the root `package.json`.

| Command | What it does |
|---|---|
| `npm install` | Install the dependencies of both halves. First time, and after pulling changes to a `package.json` |
| `npm run db:up` | Check that the database port is free, then start PostgreSQL in Docker and wait until it is ready |
| `npm run db:down` | Stop PostgreSQL (your data is kept) |
| `npm run dev` | Start PostgreSQL if it is not running, then the API and the web app, and open the app in your browser; both reload when you save a file. npm runs the `predev` script first by itself: that is the port check and the PostgreSQL start |
| `npm run dev:stop` | Stop the API and the web app from any terminal. PostgreSQL keeps running. Only stops servers running from this folder (macOS and Linux) |
| `npm run stop` | Stop everything from any terminal: the API, the web app and PostgreSQL (your data is kept) |
| `npm run list-users` | Print every user's id, name, email and creation date in the terminal |
| `npm run delete-user-email -- someone@example.com` | Delete the user with that email, and their sessions. No confirmation, no undo |
| `npm run force-password -- someone@example.com "new password" "hint"` | Set that user's password without the current one, for someone who forgot theirs. The hint is optional; without one the old hint is cleared. Signs them out everywhere. No confirmation, no undo. npm repeats the command, password included, on screen: add `-s` (`npm run -s force-password -- …`) to stop that |
| `npm run health-check` | Say whether the API server and the database are up, and how to start whichever is not. Exits with 1 if either is down |
| `npm test` | Run all tests (needs `db:up` first; if the database does not answer it says so in one line and runs no tests), each half followed by a coverage table. Browsable pages go to `server/coverage/` and `client/coverage/` |
| `npm run typecheck` | Check types in both halves |
| `npm run build` | Production build of both halves, into `server/dist` and `client/dist` |

The `--` in a command hands what follows to the script instead of to npm.

### One half at a time

Each half has scripts of its own. `-w server` or `-w client` picks the half
(`-w` is short for `--workspace`).

| Command | What it does |
|---|---|
| `npm run dev -w server` | The API alone, on port 3002, restarting when you save a file. It does not check the ports or start PostgreSQL: run `npm run db:up` first |
| `npm run build -w server` | Compile the API to JavaScript in `server/dist` |
| `npm run start -w server` | Run the compiled API (`node dist/server.js`), with no reload. Build first. It reads the same `.env` |
| `npm test -w server` | The server tests only, with coverage |
| `npm run test:check-db -w server` | The check `npm test` makes first: is the test database reachable? Says nothing when it is |
| `npm run typecheck -w server` | Check the server's types |
| `npm run check-ports -w server -- dev` | The check `npm run dev` makes first: are the three ports free? Says nothing when they are. With `db` in place of `dev`, only the database port, as `npm run db:up` does |
| `npm run dev:stop -w server`, `list-users`, `delete-user-email`, `force-password`, `health-check` | What the root commands of the same names run. Use the root ones |
| `npm run dev -w client` | The web app alone: the Vite dev server on port 5175, opened in your browser once the API answers |
| `npm run build -w client` | Check the client's types, then make the production build (`vite build`) in `client/dist` |
| `npm run preview -w client` | Serve that production build at http://localhost:4173, to see it as it would ship. Build first, and have the API running: `/api` is forwarded to it as in `dev` |
| `npm test -w client` | The client tests only, with coverage |
| `npm run typecheck -w client` | Check the client's types |

### With npx

`npx` runs a tool that `npm install` put in `node_modules` directly, without a script. It is
the way to run part of the tests.

| Command | What it does |
|---|---|
| `npx -w server vitest run test/auth.test.ts` | One server test file, once, without coverage. Needs `db:up`, as all server tests do |
| `npx -w server vitest` | The server tests in watch mode: they run again when you save a file. `q` quits |
| `npx -w client vitest run src/pages/LoginPage.test.tsx` | One client test file, once, without coverage |
| `npx -w client vitest` | The client tests in watch mode |

## How it fits together

```
browser ──> Vite dev server :5175 ──/api──> Express :3002 ──> PostgreSQL :5433
```

The browser only talks to port 5175. Vite forwards anything under `/api` to Express, so
there is no CORS setup and the login cookie just works. The API creates its database tables
by itself when it starts.

## Running next to the other apps

This app, the Angular app it was migrated from and react-webapp-plus share nothing, so all
three can run at the same time. This one stays off the usual default ports and leaves them
to react-webapp-plus:

| | react-webapp-basic | angular-webapp-basic | react-webapp-plus |
|---|---|---|---|
| Web app (`npm run dev`) | http://localhost:5175 | http://localhost:4202 | http://localhost:5173 |
| API (`npm run dev`) | port 3002 | port 3004 | port 3000 |
| PostgreSQL | port 5433 | port 5434 | port 5432 |
| Databases | `react_basic`, `react_basic_test` | `angular_basic`, `angular_basic_test` | `plus`, `plus_test` |
| Docker containers | `react-webapp-basic-db-1` | `angular-webapp-basic-db-1` | `react-webapp-plus-db-1`, `-mail-1`, `-api-1`, `-web-1` |
| Mail catcher | none | none | ports 1025 and 8025 |
| Everything-in-Docker app | none | none | http://localhost:8080 |
| Session cookie | `react_basic_sid` | `angular_basic_sid` | `plus_sid` |

You can be signed in to all three in the same browser: each app has its own session cookie.
That matters because browsers share cookies between every port on `localhost`. To move this
app to other ports, change `WEB_PORT`, `API_PORT` and `POSTGRES_PORT` in `.env` (and the two
`DATABASE_URL` lines to match `POSTGRES_PORT`).

## Where things are

```
client/src
  pages/        one file per page
  components/   Layout, FormField, Alert, Modal, ConfirmDialog,
                PasswordDialog (asks for the current password),
                ServiceStatusNotice (outage dialog)
  auth/         AuthContext (who is signed in), ProtectedRoute, PasswordChange (asks and
                sends a password change over the home page)
  status/       ServiceStatusContext (which back-end services are down)
  api/          fetch wrapper and typed API calls
  lib/          form validation, error-code-to-message table
  styles/       tokens.css (colours, spacing; dark only), global.css
server/src
  http/         routes, input validation, session cookie
  services/     auth.ts — all account rules
  repos/        SQL, one file per table
  security/     password hashing, token generation
server/migrations/   SQL files that create the tables, applied in name order
docker-compose.yml   PostgreSQL
.env                 settings for both halves (copied from .env.example)
```

A request travels `http/` → `services/` → `repos/` → PostgreSQL. To add a feature, follow
one existing request, such as `PATCH /api/me`, through those three folders and copy its shape.

## Migrated from Angular

This app began as [angular-webapp-basic](https://github.com/sbecker11/angular-webapp-basic):
the same app with an Angular client. The migration replaced the client and left the rest
alone. The server is the same apart from names and ports, and the pages, the wording and the
CSS did not change.

The folders were kept too, so each React file here has the Angular file it came from to
compare it with. Paths on the left are under `client/src/app/` in angular-webapp-basic; on
the right, under `client/src/` here.

| Angular (angular-webapp-basic) | React (this project) | What changed |
|---|---|---|
| `main.ts`, `app.module.ts`, `app.component.ts` | `main.tsx`, `App.tsx` | The module's declarations and providers went away: components are imported where they are used, providers became components wrapped around the routes |
| `app-routing.module.ts` | the `<Routes>` in `App.tsx` | Route table → route elements |
| `auth/auth.guard.ts` | `auth/ProtectedRoute.tsx` | A guard decides before the page is created; a wrapper component decides while rendering, and shows "Loading…" itself |
| `auth/auth.service.ts` | `auth/AuthContext.tsx` | `BehaviorSubject` in a root service → `useState` in a context provider; `state$ \| async` → `useAuth()` |
| `auth/password-change.service.ts`, `auth/password-change-dialogs.component.*` | `auth/PasswordChange.tsx` | Service fields plus a component → one provider that holds the state and renders the dialogs |
| `status/service-status.service.ts` | `status/ServiceStatusContext.tsx` | `interval` inside `switchMap` → `useEffect` with a timer and its cleanup |
| `api/api.interceptor.ts`, `api/api-error.ts`, `api/server-trouble.service.ts` | `api/client.ts` | `HttpClient` + interceptor → one `fetch` wrapper |
| `api/auth-api.service.ts` | `api/auth.ts` | Methods returning Observables → functions returning Promises |
| `api/health-api.service.ts` | `api/health.ts` | The same |
| `components/layout.component.*` | `components/Layout.tsx` | `<router-outlet>` → `<Outlet>`, `routerLinkActive` → `<NavLink>` |
| `components/form-field.component.*` | `components/FormField.tsx` | Took a `FormControl`; now takes `value`, `onChange` and `error` |
| `components/modal.component.*` | `components/Modal.tsx` | `<ng-content>` and `<ng-content select="[modalAction]">` → `children` and an `actions` prop |
| `components/confirm-dialog.component.ts`, `password-dialog.component.*`, `alert.component.ts`, `service-status-notice.component.*` | `ConfirmDialog.tsx`, `PasswordDialog.tsx`, `Alert.tsx`, `ServiceStatusNotice.tsx` | `@Input()` → props, `@Output()` → callback props |
| `pages/*.component.ts` + `.html` | `pages/*Page.tsx` | Class and template → one function; see the next table |
| `lib/validation.ts`, `lib/messages.ts` | the same files | Nothing: plain TypeScript, identical in both. Move these first |
| `lib/validators.ts` | none | It only adapted the rules to Reactive Forms. React calls the rules directly while rendering |
| `lib/ids.ts` | none | React has `useId` |
| `../styles/tokens.css`, `../styles/global.css` | the same files | One rule less: see below |
| `app.spec.ts`, `service-status.spec.ts`, `pages/login.component.spec.ts`, `../test/helpers.ts` | `App.test.tsx`, `ServiceStatus.test.tsx`, `pages/LoginPage.test.tsx`, `test/helpers.tsx` | The same 71 tests; see [The tests carried over](#the-tests-carried-over) |

How the ideas map:

| In Angular | In React |
|---|---|
| `@Injectable({ providedIn: 'root' })` service with a `BehaviorSubject` | Context provider with `useState`, read through a `useX()` hook |
| `value$ \| async` in a template | the hook's value; the component re-renders when it changes |
| `@Input()` / `@Output()` + `EventEmitter` | props / callback props |
| `<ng-content>` | `children` |
| `*ngIf`, `*ngFor` | `cond && <X />`, `list.map(...)` with a `key` |
| Reactive Forms: `FormGroup`, validators, `form.invalid` | `useState` per field; errors worked out from the values on every render |
| A validator that depends on another field, re-run with `updateValueAndValidity()` | Nothing to do: every render works all errors out again |
| `HttpInterceptor` | a `fetch` wrapper every call goes through |
| `CanActivate` guard, `RedirectCommand` with `state` | a wrapper route component, `<Navigate state={...}>` |
| `router.navigateByUrl(...)` | `useNavigate()` |
| `subscribe` in the constructor, `unsubscribe` in `ngOnDestroy` | `useEffect` returning its cleanup |
| `switchMap(() => timer(500))` to wait for typing to stop | `useEffect` with `setTimeout`, cleared in the cleanup |
| `{{ date \| date: 'longDate' }}` | `Intl.DateTimeFormat` |
| Component host element (`<app-login>`) in the page | No such element: a component adds only what it returns |
| Zone.js redraws after every event and timer | A redraw happens when state is set |

Two things in the Angular app existed only because of Angular and were not migrated:

- **The host-element rule** at the top of its `global.css` (`app-root, app-layout, … {
  display: contents; }`). Each Angular component leaves its own tag in the page, and that
  rule kept those tags out of the layout. A React component leaves no tag, so the rule was
  dropped and the rest of the CSS is unchanged.
- **`changeDetection: ChangeDetectionStrategy.Eager`** on every component. React has no such
  setting.

The Angular app is classic-style Angular 22: NgModules, zone.js, services holding RxJS
`BehaviorSubject`s, Reactive Forms, a class interceptor and guard, `*ngIf` and `*ngFor`. If
the app you are migrating is newer-style Angular (standalone components, signals, `@if`),
the mapping still holds; signals map to `useState`/`useMemo` even more directly than
`BehaviorSubject`s do.

### The tests carried over

The client tests mount the whole app at a URL, script `fetch`, and then click and type as a
user would, finding things by role and label. Nothing in a test body names a component, a
service or a module, so the 71 tests written for the Angular client run against this one as
well (Angular's `HttpClient` sends its requests with `fetch`, which is why the same scripted
server works for both). That made them the migration's safety net: port a page, and its
tests should pass again without being rewritten.

What the migration changed in the tests, and nothing else:

- imports come from `@testing-library/react` instead of `@testing-library/angular`, and
  `act` comes from there too instead of from `test/helpers`
- `renderApp(...)` is no longer awaited
- typing into a field with `fireEvent` uses `fireEvent.change(...)` instead of
  `fireEvent.input(...)`
- three tests no longer wait for the page they act on (`findBy…`, or waiting for a heading):
  Angular's router shows a guarded page a moment later, React shows it at once. What they
  assert is the same

### A workable order

For a migration of your own, the order that worked here:

1. Copy `lib/validation.ts`, `lib/messages.ts` and the CSS. They do not change.
2. Port the test helpers and the tests, so there is something to run against.
3. Port the services as context providers: API calls, service status, auth.
4. Port the shared components: FormField, Modal and the dialogs, Layout.
5. Port the pages one at a time, running that page's tests after each.

## API

All bodies are JSON. Errors are `{ "error": { "code": "...", "fields"?: { ... } } }`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account, start session |
| POST | `/api/auth/login` | Start session |
| POST | `/api/auth/logout` | End session |
| GET | `/api/me` | Current user |
| PATCH | `/api/me` | Change the name; with `currentPassword`, also the email and password (a new password takes an optional `passwordHint`) |
| GET | `/api/health` | Whether the database is up: `{ status, services: { database } }`; 503 while it is down |

## Design decisions

- **Sessions are random tokens in an httpOnly cookie**, stored hashed in PostgreSQL, rather
  than JWTs. Logging out deletes the session, so it stops working at once.
- **Changing the name, email or password needs the current password**, not just a session.
  The server checks it; the dialog on the profile page is only how the page asks. A new email
  or password also signs out every other device, so a session left open on a shared computer
  cannot take the account over. A new name signs nobody out.
- **A database outage does not take the API down.** While the database is unreachable each
  request that needs it answers 500 `internal_error`; when it is back, requests work again
  with no restart. The pool's `error` handler in `server/src/db.ts` is what makes this so.
- **The page says which service is down, and turns off what cannot work.** It asks
  `/api/health` on load, every 30 seconds (every 5 during an outage), and at once when a call
  fails. A modal dialog then names what is unavailable: the API server (no usable answer at
  all) or the database. Log in, Create account, Save changes and Log out are disabled until
  it is back. Dismissing the dialog leaves a notice under the header. A page loaded during
  an outage waits instead of showing the visitor as logged out, and picks the session up
  again by itself afterwards.
- **Requests are same-origin** through Vite's proxy. `sameSite=lax` on the cookie is the CSRF
  defence.
- **The server returns error codes; the client owns the wording**, in
  `client/src/lib/messages.ts`.
- **Dependencies are passed in.** `createApp` and `createAuthService` take the database pool
  and config as arguments, so tests run the real code against a real test database.
- **Migrations are plain SQL files** run by a small runner, tracked in `schema_migrations`.

## Not included

See "Known gaps" at the end of `CLAUDE.md`.
