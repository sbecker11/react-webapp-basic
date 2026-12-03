// Each validator returns the message for the problem, or null when the value is fine.
// These mirror the server's rules (server/src/http/validation.ts) for fast feedback;
// the server remains the authority.

export const MIN_PASSWORD_LENGTH = 8;

const REQUIRED = 'This field is required.';

export function validateRequired(value: string): string | null {
  return value.trim() ? null : REQUIRED;
}

export function validateEmail(value: string): string | null {
  if (!value.trim()) return REQUIRED;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? null : 'Enter a valid email address.';
}

export function validateNewPassword(value: string): string | null {
  if (!value) return REQUIRED;
  return value.length >= MIN_PASSWORD_LENGTH ? null : `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
}

/** For a password the user already has: any length was once allowed, so only "not empty". */
export function validateCurrentPassword(value: string): string | null {
  return value ? null : REQUIRED;
}

/** True when no field has an error. */
export function isValid(errors: Record<string, string | null>): boolean {
  return Object.values(errors).every((error) => error === null);
}
