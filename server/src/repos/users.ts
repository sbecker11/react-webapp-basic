import type { Queryable } from '../db.js';

/** A row as stored. Never leaves the server. */
export interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  display_name: string;
  created_at: Date;
}

/** The shape sent to the client. Contains no secrets. */
export interface User {
  id: string;
  email: string;
  displayName: string;
  createdAt: string;
}

export function toUser(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    createdAt: row.created_at.toISOString(),
  };
}

const COLUMNS = 'id, email, password_hash, display_name, created_at';

export async function insertUser(
  q: Queryable,
  input: { email: string; passwordHash: string; displayName: string },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `INSERT INTO users (email, password_hash, display_name)
     VALUES ($1, $2, $3)
     RETURNING ${COLUMNS}`,
    [input.email, input.passwordHash, input.displayName],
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

/** Saves the name, and the email and password hash when given. null keeps the stored value. */
export async function updateProfile(
  q: Queryable,
  userId: string,
  changes: { displayName: string; email: string | null; passwordHash: string | null },
): Promise<UserRow> {
  const { rows } = await q.query<UserRow>(
    `UPDATE users
     SET display_name  = $2,
         email         = COALESCE($3, email),
         password_hash = COALESCE($4, password_hash),
         updated_at    = now()
     WHERE id = $1
     RETURNING ${COLUMNS}`,
    [userId, changes.displayName, changes.email, changes.passwordHash],
  );
  return rows[0]!;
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
