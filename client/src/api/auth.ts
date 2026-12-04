import { api, ApiError } from './client';

/** Mirrors the server's User (server/src/repos/users.ts). */
export interface User {
  id: string;
  email: string;
  displayName: string;
  /** The user's own reminder for their password, or null when they gave none. */
  passwordHint: string | null;
  createdAt: string;
}

interface UserResponse {
  user: User;
}

/** The signed-in user, or null when there is no session. */
export async function fetchCurrentUser(): Promise<User | null> {
  try {
    return (await api<UserResponse>('/me')).user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export async function register(input: {
  email: string;
  password: string;
  /** Leave out for no hint. */
  passwordHint?: string;
  displayName: string;
}): Promise<User> {
  return (await api<UserResponse>('/auth/register', { method: 'POST', body: input })).user;
}

export async function login(input: { email: string; password: string }): Promise<User> {
  return (await api<UserResponse>('/auth/login', { method: 'POST', body: input })).user;
}

/**
 * The password hint saved for this email, or null: nobody has the email, or its user saved
 * no hint (the server does not say which). For the login page, where nobody is signed in.
 */
export async function fetchPasswordHint(email: string): Promise<string | null> {
  const body = await api<{ passwordHint: string | null }>('/auth/password-hint', {
    method: 'POST',
    body: { email },
  });
  return body.passwordHint;
}

export async function logout(): Promise<void> {
  await api<void>('/auth/logout', { method: 'POST' });
}

export interface ProfileChanges {
  displayName: string;
  /** Leave out to keep the current email. */
  email?: string;
  /** Leave out to keep the current password. */
  newPassword?: string;
  /** Only with newPassword: the hint for it. Left out, the new password has no hint. */
  passwordHint?: string;
  /** Required by the server whenever email or newPassword is sent. */
  currentPassword?: string;
}

export async function updateProfile(changes: ProfileChanges): Promise<User> {
  return (await api<UserResponse>('/me', { method: 'PATCH', body: changes })).user;
}
