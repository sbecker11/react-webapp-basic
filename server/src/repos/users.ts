import type { Queryable } from '../db.js';

/** A row as stored. Never leaves the server. */
export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  /** The user's own reminder for their password, or null. Plain text; never the password. */
  password_hint: string | null;
  display_name: string;
  created_at: Date;
}

/**
 * The shape sent to the client: only ever to the signed-in user it describes. No password
 * hash. The password hint is in it because showing it to its owner is what it is for.
 */
export interface User {
  id: string;
  email: string;
  displayName: string;
  passwordHint: string | null;
  createdAt: string;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    passwordHint: row.password_hint,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = 'id, email, password_hash, password_hint, display_name, created_at';

export async function insertUser(
  q: Queryable,
  input: { email: string; passwordHash: string; passwordHint: string | null; displayName: string },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `INSERT INTO users (email, password_hash, password_hint, display_name)
     VALUES ($1, $2, $3, $4)
     RETURNING ${COLUMNS}`,
    [input.email, input.passwordHash, input.passwordHint, input.displayName],
  );
  return rows[0]!;
}

export async function findUserByEmail(q: Queryable, email: string): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE email = $1`, [email]);
  return rows[0] ?? null;
}

export async function findUserById(q: Queryable, userId: string): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(`SELECT ${COLUMNS} FROM users WHERE id = $1`, [userId]);
  return rows[0] ?? null;
}

/**
 * Saves the name, and the email and password hash when given. null keeps the stored value.
 * The hint belongs to the password: it is written only together with a new password hash,
 * and then always, so a null hint clears the one that described the old password.
 */
export async function updateProfile(
  q: Queryable,
  userId: string,
  changes: {
    displayName: string;
    email: string | null;
    passwordHash: string | null;
    passwordHint: string | null;
  },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET display_name  = $2,
         email         = COALESCE($3, email),
         password_hash = COALESCE($4, password_hash),
         password_hint = CASE WHEN $4::text IS NULL THEN password_hint ELSE $5 END,
         updated_at    = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, changes.displayName, changes.email, changes.passwordHash, changes.passwordHint],
  );
  return rows[0]!;
}

/**
 * Replaces the password hash and, with it, the hint: null clears the one that described the
 * old password. Returns null if the user no longer exists.
 */
export async function setPassword(
  q: Queryable,
  userId: string,
  passwordHash: string,
  passwordHint: string | null,
): Promise<UserRow | null> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET password_hash = $2, password_hint = $3, updated_at = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, passwordHash, passwordHint],
  );
  return rows[0] ?? null;
}

/** What the list-users terminal command shows. Deliberately no password hash. */
export interface UserListing {
  /** The primary key. It never changes, unlike the name and email. */
  id: string;
  display_name: string;
  email: string;
  created_at: Date;
}

/** Every user, oldest first. */
export async function listUsers(q: Queryable): Promise<UserListing[]> {
  const { rows } = await q.query<UserListing>(
    'SELECT id, display_name, email, created_at FROM users ORDER BY created_at, email',
  );
  return rows;
}

/**
 * Deletes the user with exactly this email and returns who it was, or null if there is none.
 * Their sessions go with them: the tables that point at users use ON DELETE CASCADE.
 */
export async function deleteUserByEmail(q: Queryable, email: string): Promise<UserListing | null> {
  const { rows } = await q.query<UserListing>(
    'DELETE FROM users WHERE email = $1 RETURNING id, display_name, email, created_at',
    // Emails are stored trimmed and lower-cased, so look the same way.
    [email.trim().toLowerCase()],
  );
  return rows[0] ?? null;
}
