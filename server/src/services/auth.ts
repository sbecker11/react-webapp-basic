import type pg from 'pg';
import type { Config } from '../config.js';
import { isUniqueViolation, withTransaction } from '../db.js';
import { AppError } from '../errors.js';
import * as sessions from '../repos/sessions.js';
import * as users from '../repos/users.js';
import { toUser, type User } from '../repos/users.js';
import { hashPassword, verifyPassword } from '../security/passwords.js';
import { hashToken, newToken } from '../security/tokens.js';

export interface Session {
  /** Raw token for the cookie. Only its hash is stored. */
  token: string;
  expiresAt: Date;
}

export interface AuthDeps {
  pool: pg.Pool;
  config: Pick<Config, 'sessionTtlDays'>;
}

export type AuthService = ReturnType<typeof createAuthService>;

/**
 * The hint as stored: null when none was given. A hint is kept in plain text and shown back
 * to its owner, so one that contains the password would give the password away.
 */
function hintFor(password: string, hint: string | undefined): string | null {
  if (!hint) return null;
  if (hint.toLowerCase().includes(password.toLowerCase())) {
    throw new AppError(400, 'hint_reveals_password', { passwordHint: 'invalid' });
  }
  return hint;
}

/**
 * Sets a user's password without asking for the current one, for the force-password terminal
 * command: the way back in for someone who forgot theirs. Deliberately not part of the
 * service the routes get, and no route may ever call it: over HTTP a password change always
 * needs the current password (see `updateProfile`).
 *
 * The hint is replaced by the one given, or cleared. Every session of that user ends, so
 * whoever was signed in with the old password has to sign in again with the new one.
 * Returns the user, or null when nobody has that email, and then nothing is changed.
 */
export async function forcePassword(
  pool: pg.Pool,
  input: { email: string; password: string; passwordHint?: string },
): Promise<User | null> {
  const passwordHint = hintFor(input.password, input.passwordHint);
  const row = await users.findUserByEmail(pool, input.email);
  if (!row) return null;
  const passwordHash = await hashPassword(input.password);
  // One transaction: the new password and the sign-out happen together or not at all.
  const updated = await withTransaction(pool, async (tx) => {
    const saved = await users.setPassword(tx, row.id, passwordHash, passwordHint);
    await sessions.deleteSessionsForUser(tx, row.id);
    return saved;
  });
  return updated ? toUser(updated) : null;
}

/** All account rules live here. Routes only parse input and shape responses. */
export function createAuthService({ pool, config }: AuthDeps) {
  async function startSession(userId: string): Promise<Session> {
    const token = newToken();
    const expiresAt = new Date(Date.now() + config.sessionTtlDays * 24 * 60 * 60 * 1000);
    await sessions.insertSession(pool, userId, hashToken(token), expiresAt);
    return { token, expiresAt };
  }

  return {
    async register(input: {
      email: string;
      password: string;
      passwordHint?: string;
      displayName: string;
    }): Promise<{ user: User; session: Session }> {
      const passwordHint = hintFor(input.password, input.passwordHint);
      const passwordHash = await hashPassword(input.password);
      let row;
      try {
        row = await users.insertUser(pool, {
          email: input.email,
          passwordHash,
          passwordHint,
          displayName: input.displayName,
        });
      } catch (error) {
        // Let the database decide uniqueness: a check-then-insert would race.
        if (isUniqueViolation(error)) throw new AppError(409, 'email_taken');
        throw error;
      }
      return { user: toUser(row), session: await startSession(row.id) };
    },

    async login(input: { email: string; password: string }): Promise<{ user: User; session: Session }> {
      const row = await users.findUserByEmail(pool, input.email);
      // One error for "no such user" and "wrong password", so the response does not
      // reveal which emails are registered.
      const ok = row ? await verifyPassword(input.password, row.password_hash) : false;
      if (!row || !ok) throw new AppError(401, 'invalid_credentials');
      return { user: toUser(row), session: await startSession(row.id) };
    },

    /**
     * The password hint saved for this email, for the login page to offer before anyone is
     * signed in. null both when nobody has the email and when its user saved no hint, so the
     * answer does not tell those two apart. An email that does have a hint is given away,
     * with the hint: that is what a hint on the login page costs.
     */
    async passwordHintForEmail(email: string): Promise<string | null> {
      const row = await users.findUserByEmail(pool, email);
      return row?.password_hint ?? null;
    },

    async logout(token: string): Promise<void> {
      await sessions.deleteSessionByHash(pool, hashToken(token));
    },

    async userForSession(token: string): Promise<User | null> {
      const row = await sessions.findUserBySessionHash(pool, hashToken(token));
      return row ? toUser(row) : null;
    },

    /**
     * Saves the name, and the email and password when given. Changing any of the three needs
     * the current password; changing the email or password also signs out every other device.
     * A new password replaces the password hint with the one sent along, or with none.
     * `sessionToken` is the session making the request: it is the one that stays signed in.
     */
    async updateProfile(
      userId: string,
      changes: {
        displayName: string;
        email?: string;
        newPassword?: string;
        passwordHint?: string;
        currentPassword?: string;
      },
      sessionToken: string,
    ): Promise<User> {
      const changesSignIn = changes.email !== undefined || changes.newPassword !== undefined;
      const saved = await users.findUserById(pool, userId);
      // The name is always sent, so sending the saved one back is not a change.
      const changesName = changes.displayName !== saved?.display_name;
      let passwordHash: string | null = null;
      let passwordHint: string | null = null;
      if (changesSignIn || changesName) {
        // A session alone is not enough here: a borrowed or stolen session must not be
        // able to take the account over by changing its email or password, or rename it.
        const ok = saved ? await verifyPassword(changes.currentPassword ?? '', saved.password_hash) : false;
        if (!ok) throw new AppError(403, 'wrong_current_password');
        if (changes.newPassword !== undefined) {
          passwordHint = hintFor(changes.newPassword, changes.passwordHint);
          passwordHash = await hashPassword(changes.newPassword);
        }
      }

      try {
        // One transaction: if the email turns out to be taken, nothing at all is saved.
        const row = await withTransaction(pool, async (tx) => {
          const updated = await users.updateProfile(tx, userId, {
            displayName: changes.displayName,
            email: changes.email ?? null,
            passwordHash,
            passwordHint,
          });
          if (changesSignIn) {
            await sessions.deleteOtherSessionsForUser(tx, userId, hashToken(sessionToken));
          }
          return updated;
        });
        return toUser(row);
      } catch (error) {
        if (isUniqueViolation(error)) throw new AppError(409, 'email_taken');
        throw error;
      }
    },
  };
}
