import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { alice, bob, createTestContext, type TestContext } from './helpers.js';

let ctx: TestContext;
beforeAll(async () => {
  ctx = await createTestContext();
});
beforeEach(() => ctx.reset());
afterAll(() => ctx.close());

describe('registration', () => {
  it('creates the account, signs the user in, and never returns the password', async () => {
    const browser = ctx.browser();
    const res = await browser.post('/api/auth/register').send(alice);

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: alice.email, displayName: alice.displayName });
    expect(JSON.stringify(res.body)).not.toContain(alice.password);
    expect(res.headers['set-cookie']?.[0]).toMatch(/^react_basic_sid=.+HttpOnly/i);

    const me = await browser.get('/api/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(alice.email);
  });

  it('stores a hash, not the password', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    const { rows } = await ctx.pool.query('SELECT password_hash FROM users');
    expect(rows[0].password_hash).toMatch(/^scrypt\$/);
    expect(rows[0].password_hash).not.toContain(alice.password);
  });

  it('stores only a hash of the session token', async () => {
    const res = await ctx.browser().post('/api/auth/register').send(alice);
    const token = /^react_basic_sid=([^;]+)/.exec(res.headers['set-cookie']?.[0] ?? '')?.[1];
    const { rows } = await ctx.pool.query('SELECT token_hash FROM sessions');

    expect(token).toBeTruthy();
    expect(rows).toHaveLength(1);
    expect(rows[0].token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0].token_hash).not.toBe(token);
  });

  it('treats email as case-insensitive and rejects a duplicate', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ ...alice, email: 'ALICE@Example.test' });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
  });

  it('rejects bad input and names the fields', async () => {
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ email: 'not-an-email', password: 'short', displayName: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('validation_error');
    expect(Object.keys(res.body.error.fields).sort()).toEqual(['displayName', 'email', 'password']);
  });
});

describe('login and logout', () => {
  beforeEach(async () => {
    await ctx.browser().post('/api/auth/register').send(alice);
  });

  it('signs in with the right password', async () => {
    const browser = ctx.browser();
    const res = await browser
      .post('/api/auth/login')
      .send({ email: alice.email, password: alice.password });

    expect(res.status).toBe(200);
    expect((await browser.get('/api/me')).status).toBe(200);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    const wrongPassword = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'wrong-password' });
    const unknownEmail = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: 'nobody@example.test', password: alice.password });

    for (const res of [wrongPassword, unknownEmail]) {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe('invalid_credentials');
    }
  });

  it('ends the session on logout', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/login').send({ email: alice.email, password: alice.password });

    expect((await browser.post('/api/auth/logout')).status).toBe(204);
    expect((await browser.get('/api/me')).status).toBe(401);
  });
});

describe('profile', () => {
  it('requires a session', async () => {
    const res = await ctx.browser().get('/api/me');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthenticated');
  });

  it('updates the display name', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser
      .patch('/api/me')
      .send({ displayName: '  Alicia  ', currentPassword: alice.password });

    expect(res.status).toBe(200);
    expect(res.body.user.displayName).toBe('Alicia');
    expect((await browser.get('/api/me')).body.user.displayName).toBe('Alicia');
  });

  it('will not change the name without the current password, or with a wrong one', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const without = await browser.patch('/api/me').send({ displayName: 'Mallory' });
    expect(without.status).toBe(403);
    expect(without.body.error.code).toBe('wrong_current_password');

    const wrong = await browser
      .patch('/api/me')
      .send({ displayName: 'Mallory', currentPassword: 'not-the-password' });
    expect(wrong.status).toBe(403);
    expect((await browser.get('/api/me')).body.user.displayName).toBe(alice.displayName);

    // Sending the saved name back changes nothing, so it needs no password.
    const same = await browser.patch('/api/me').send({ displayName: alice.displayName });
    expect(same.status).toBe(200);
  });

  it('rejects an empty display name', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({ displayName: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('displayName');
  });

  it('changes the password when the current one is right', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      newPassword: 'a-brand-new-password',
    });

    expect(res.status).toBe(200);
    const withOld = await ctx.browser().post('/api/auth/login').send(alice);
    expect(withOld.status).toBe(401);
    const withNew = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'a-brand-new-password' });
    expect(withNew.status).toBe(200);
  });

  it('refuses a wrong current password and then saves nothing, not even the name', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({
      displayName: 'Mallory',
      currentPassword: 'not-the-password',
      newPassword: 'a-brand-new-password',
    });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('wrong_current_password');
    expect((await browser.get('/api/me')).body.user.displayName).toBe(alice.displayName);
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(200);
  });

  it('needs the current password, and a new one that is long enough', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);
    const name = { displayName: alice.displayName };

    const noCurrent = await browser.patch('/api/me').send({ ...name, newPassword: 'a-brand-new-password' });
    expect(noCurrent.status).toBe(400);
    expect(noCurrent.body.error.fields).toHaveProperty('currentPassword');

    const tooShort = await browser
      .patch('/api/me')
      .send({ ...name, currentPassword: alice.password, newPassword: 'short' });
    expect(tooShort.status).toBe(400);
    expect(tooShort.body.error.fields).toHaveProperty('newPassword');
  });

  it('changes the email when the current password is right, and logs in with it afterwards', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      email: '  Alice.New@Example.Test ',
      currentPassword: alice.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('alice.new@example.test');
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(401);
    const withNewEmail = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: 'alice.new@example.test', password: alice.password });
    expect(withNewEmail.status).toBe(200);
  });

  it('will not change the email without the current password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);
    const change = { displayName: alice.displayName, email: 'mallory@example.test' };

    const missing = await browser.patch('/api/me').send(change);
    expect(missing.status).toBe(400);
    expect(missing.body.error.fields).toHaveProperty('currentPassword');

    const wrong = await browser.patch('/api/me').send({ ...change, currentPassword: 'not-the-password' });
    expect(wrong.status).toBe(403);
    expect(wrong.body.error.code).toBe('wrong_current_password');

    expect((await browser.get('/api/me')).body.user.email).toBe(alice.email);
  });

  it('refuses an email that belongs to someone else, and then saves nothing', async () => {
    await ctx.browser().post('/api/auth/register').send(bob);
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    const res = await laptop.patch('/api/me').send({
      displayName: 'Alicia',
      email: bob.email,
      currentPassword: alice.password,
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('email_taken');
    const me = (await laptop.get('/api/me')).body.user;
    expect(me).toMatchObject({ email: alice.email, displayName: alice.displayName });
    // Nothing was saved, so the other device was not signed out either.
    expect((await phone.get('/api/me')).status).toBe(200);
  });

  it('signs out other devices on a password change, but not the one that made it', async () => {
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    await laptop.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      newPassword: 'a-brand-new-password',
    });

    expect((await laptop.get('/api/me')).status).toBe(200);
    expect((await phone.get('/api/me')).status).toBe(401);
  });

  it('signs out other devices on an email change too', async () => {
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    await laptop.patch('/api/me').send({
      displayName: alice.displayName,
      email: 'alice.new@example.test',
      currentPassword: alice.password,
    });

    expect((await laptop.get('/api/me')).status).toBe(200);
    expect((await phone.get('/api/me')).status).toBe(401);
  });

  it('leaves other devices signed in when only the name changes', async () => {
    const laptop = ctx.browser();
    await laptop.post('/api/auth/register').send(alice);
    const phone = ctx.browser();
    await phone.post('/api/auth/login').send(alice);

    await laptop.patch('/api/me').send({ displayName: 'Alicia', currentPassword: alice.password });

    expect((await phone.get('/api/me')).body.user.displayName).toBe('Alicia');
  });

  it('never sends the password hash to the client', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send(alice);

    const me = await browser.get('/api/me');

    expect(Object.keys(me.body.user).sort()).toEqual([
      'createdAt',
      'displayName',
      'email',
      'id',
      'passwordHint',
    ]);
  });
});

describe('password hint', () => {
  const hint = 'the comic about passwords';

  it('is optional at registration, and null when none is given', async () => {
    const browser = ctx.browser();
    const res = await browser.post('/api/auth/register').send(alice);

    expect(res.status).toBe(201);
    expect(res.body.user.passwordHint).toBeNull();

    // An empty one is the same as none.
    const other = await ctx.browser().post('/api/auth/register').send({ ...bob, passwordHint: '   ' });
    expect(other.status).toBe(201);
    expect(other.body.user.passwordHint).toBeNull();
  });

  it('is saved at registration and sent back to its owner, on a page reload too', async () => {
    const browser = ctx.browser();
    const res = await browser.post('/api/auth/register').send({ ...alice, passwordHint: `  ${hint}  ` });

    expect(res.status).toBe(201);
    expect(res.body.user.passwordHint).toBe(hint);
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe(hint);
    const again = await ctx.browser().post('/api/auth/login').send(alice);
    expect(again.body.user.passwordHint).toBe(hint);
  });

  it('is not in a failed login or in what a signed-out visitor gets from /api/me', async () => {
    await ctx.browser().post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const wrong = await ctx
      .browser()
      .post('/api/auth/login')
      .send({ email: alice.email, password: 'not-the-password' });
    expect(wrong.status).toBe(401);
    expect(JSON.stringify(wrong.body)).not.toContain(hint);
    const signedOut = await ctx.browser().get('/api/me');
    expect(signedOut.status).toBe(401);
    expect(JSON.stringify(signedOut.body)).not.toContain(hint);
  });

  it('is given to the login page for its email, before anyone is signed in', async () => {
    await ctx.browser().post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await ctx
      .browser()
      .post('/api/auth/password-hint')
      .send({ email: ` ${alice.email.toUpperCase()} ` });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ passwordHint: hint });
    expect(res.headers['cache-control']).toBe('no-store');
    // Looking a hint up signs nobody in.
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('answers a lookup the same for an unknown email and for a user with no hint', async () => {
    await ctx.browser().post('/api/auth/register').send(alice);

    const noHint = await ctx.browser().post('/api/auth/password-hint').send({ email: alice.email });
    const unknown = await ctx
      .browser()
      .post('/api/auth/password-hint')
      .send({ email: 'nobody@example.test' });

    expect(noHint.status).toBe(200);
    expect(noHint.body).toEqual({ passwordHint: null });
    expect(unknown.status).toBe(noHint.status);
    expect(unknown.body).toEqual(noHint.body);
  });

  it('refuses a lookup without a valid email, and takes the email only in the body', async () => {
    await ctx.browser().post('/api/auth/register').send({ ...alice, passwordHint: hint });

    for (const body of [{}, { email: '' }, { email: 'alice' }, { email: 'alice%' }]) {
      const res = await ctx.browser().post('/api/auth/password-hint').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error).toEqual({ code: 'validation_error', fields: { email: 'invalid' } });
    }
    const viaUrl = await ctx.browser().get(`/api/auth/password-hint?email=${alice.email}`);
    expect(viaUrl.status).toBe(404);
    expect(JSON.stringify(viaUrl.body)).not.toContain(hint);
  });

  it('refuses a hint that contains the password, whatever the capitals, and creates nothing', async () => {
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ ...alice, passwordHint: `it is ${alice.password.toUpperCase()}!` });

    expect(res.status).toBe(400);
    expect(res.body.error).toEqual({ code: 'hint_reveals_password', fields: { passwordHint: 'invalid' } });
    const { rows } = await ctx.pool.query('SELECT count(*)::int AS n FROM users');
    expect(rows[0].n).toBe(0);
  });

  it('refuses a hint longer than 100 characters', async () => {
    const res = await ctx
      .browser()
      .post('/api/auth/register')
      .send({ ...alice, passwordHint: 'x'.repeat(101) });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toEqual({ passwordHint: 'invalid' });
  });

  it('is replaced by the one sent with a new password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      newPassword: 'a-brand-new-password',
      passwordHint: 'what the shop sign said',
    });

    expect(res.status).toBe(200);
    expect(res.body.user.passwordHint).toBe('what the shop sign said');
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe('what the shop sign said');
  });

  it('is cleared by a new password that comes with no hint: the old one described the old password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      newPassword: 'a-brand-new-password',
    });

    expect(res.status).toBe(200);
    expect(res.body.user.passwordHint).toBeNull();
  });

  it('is kept when the name or the email changes', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: 'Alicia',
      email: 'alicia@example.test',
      currentPassword: alice.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.user.passwordHint).toBe(hint);
  });

  it('cannot be changed by itself, with or without the current password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      passwordHint: 'something else',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.fields).toEqual({ passwordHint: 'invalid' });
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe(hint);
  });

  it('refuses a new hint that contains the new password, and then changes nothing', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: alice.password,
      newPassword: 'a-brand-new-password',
      passwordHint: 'a-brand-new-password',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('hint_reveals_password');
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe(hint);
    expect((await ctx.browser().post('/api/auth/login').send(alice)).status).toBe(200);
  });

  it('still needs the right current password', async () => {
    const browser = ctx.browser();
    await browser.post('/api/auth/register').send({ ...alice, passwordHint: hint });

    const res = await browser.patch('/api/me').send({
      displayName: alice.displayName,
      currentPassword: 'not-the-password',
      newPassword: 'a-brand-new-password',
      passwordHint: 'what the shop sign said',
    });

    expect(res.status).toBe(403);
    expect((await browser.get('/api/me')).body.user.passwordHint).toBe(hint);
  });
});

describe('unknown API paths', () => {
  it('answer 404 with an error code, not HTML', async () => {
    const res = await ctx.browser().get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });
});
