import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { FORCE_PASSWORD_USAGE, runForcePassword } from '../src/cli/forcePassword.js';
import { alice, bob, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

const NEW_PASSWORD = 'forced-new-password';

function login(email: string, password: string) {
  return ctx.browser().post('/api/auth/login').send({ email, password });
}

describe('forcing a password from the terminal', () => {
  it('sets the new password without the current one: the old one stops working', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const outcome = await runForcePassword(ctx.pool, [alice.email, NEW_PASSWORD]);

    expect(outcome.ok).toBe(true);
    expect(outcome.lines[0]).toContain(`${alice.displayName} <${alice.email}>`);
    expect((await login(alice.email, alice.password)).status).toBe(401);
    expect((await login(alice.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('saves the hint given with it, for its owner to see', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const outcome = await runForcePassword(ctx.pool, [alice.email, NEW_PASSWORD, '  my forced hint ']);

    expect(outcome.lines).toContain('The password hint was saved.');
    const response = await login(alice.email, NEW_PASSWORD);
    expect(response.body.user.passwordHint).toBe('my forced hint');
  });

  it('clears the old hint when no hint, or an empty one, is given', async () => {
    for (const args of [[NEW_PASSWORD], [NEW_PASSWORD, ''], [NEW_PASSWORD, '   ']]) {
      await ctx.reset();
      await ctx.browser().post('/api/auth/register').send({ ...alice, passwordHint: 'old hint' });

      const outcome = await runForcePassword(ctx.pool, [alice.email, ...args]);

      expect(outcome.lines).toContain('No password hint is saved.');
      expect((await login(alice.email, NEW_PASSWORD)).body.user.passwordHint).toBeNull();
    }
  });

  it('signs that user out everywhere, and nobody else', async () => {
    const laptop = ctx.browser();
    const phone = ctx.browser();
    const other = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    await phone.post('/api/auth/login').send(alice);
    await other.post('/api/auth/register').send(bob);

    await runForcePassword(ctx.pool, [alice.email, NEW_PASSWORD]);

    expect((await laptop.get('/api/me')).status).toBe(401);
    expect((await phone.get('/api/me')).status).toBe(401);
    expect((await other.get('/api/me')).status).toBe(200);
    expect((await login(bob.email, bob.password)).status).toBe(200);
  });

  it('stores the new password as a hash only, and never prints it or the hint', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const outcome = await runForcePassword(ctx.pool, [alice.email, NEW_PASSWORD, 'a secret reminder']);

    const { rows } = await ctx.pool.query('SELECT password_hash FROM users WHERE email = $1', [alice.email]);
    expect(rows[0].password_hash).not.toContain(NEW_PASSWORD);
    const printed = outcome.lines.join('\n');
    expect(printed).not.toContain(NEW_PASSWORD);
    expect(printed).not.toContain('a secret reminder');
  });

  it('finds the email whatever its capitals or surrounding spaces', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const outcome = await runForcePassword(ctx.pool, [` ${alice.email.toUpperCase()} `, NEW_PASSWORD]);

    expect(outcome.ok).toBe(true);
    expect((await login(alice.email, NEW_PASSWORD)).status).toBe(200);
  });

  it('changes nothing for an unknown email, and says so', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const outcome = await runForcePassword(ctx.pool, ['nobody@example.test', NEW_PASSWORD]);

    expect(outcome.ok).toBe(false);
    expect(outcome.lines[0]).toBe('No user has the email nobody@example.test. Nothing was changed.');
    expect((await login(alice.email, alice.password)).status).toBe(200);
  });

  it('refuses what the pages would refuse, and then changes nothing', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: 'old hint' });

    const refused: [string[], string][] = [
      [[alice.email, 'short'], 'The password must be 8 to 200 characters long.'],
      [['not-an-email', NEW_PASSWORD], 'That is not a valid email address.'],
      [[alice.email, NEW_PASSWORD, 'x'.repeat(101)], 'The hint must be at most 100 characters long.'],
      [[alice.email, NEW_PASSWORD, `it is ${NEW_PASSWORD.toUpperCase()}`], 'The hint must not contain the password.'],
    ];
    for (const [args, message] of refused) {
      const outcome = await runForcePassword(ctx.pool, args);
      expect(outcome).toEqual({ ok: false, lines: [message, 'Nothing was changed.'] });
    }

    // Still signed in, with the old password and the old hint.
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe('old hint');
    expect((await login(alice.email, alice.password)).status).toBe(200);
    expect((await login(alice.email, NEW_PASSWORD)).status).toBe(401);
  });

  it('shows how to use it when given too few or too many arguments', async () => {
    for (const args of [[], [alice.email], [alice.email, NEW_PASSWORD, 'hint', 'extra']]) {
      expect(await runForcePassword(ctx.pool, args)).toEqual({ ok: false, lines: [FORCE_PASSWORD_USAGE] });
    }
  });

  it('is not reachable over HTTP: there is no route that changes a password without the current one', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const attempts = await Promise.all([
      browser.post('/api/auth/force-password').send({ email: alice.email, password: NEW_PASSWORD }),
      browser.post('/api/force-password').send({ email: alice.email, password: NEW_PASSWORD }),
      browser.patch('/api/me').send({ displayName: alice.displayName, newPassword: NEW_PASSWORD }),
    ]);

    expect(attempts.map((response) => response.status)).toEqual([404, 404, 400]);
    expect((await login(alice.email, alice.password)).status).toBe(200);
  });
});
