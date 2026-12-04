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

/** For the second typing of a new password: it must be there, and the same as the first. */
export function validateConfirmation(confirmation: string, password: string): string | null {
  if (!confirmation) return REQUIRED;
  return confirmation === password ? null : 'The passwords do not match.';
}

export const MAX_PASSWORD_HINT_LENGTH = 100;

/**
 * The hint is optional. It is stored as written and shown back to its owner, so it must not
 * contain the password it is for.
 */
export function validatePasswordHint(hint: string, password: string): string | null {
  const trimmed = hint.trim();
  if (!trimmed) return null;
  if (trimmed.length > MAX_PASSWORD_HINT_LENGTH) return `Use at most ${MAX_PASSWORD_HINT_LENGTH} characters.`;
  if (password && trimmed.toLowerCase().includes(password.toLowerCase())) {
    return 'The hint must not contain the password.';
  }
  return null;
}

/** True when no field has an error. */
export function isValid(errors: Record<string, string | null>): boolean {
  return Object.values(errors).every((error) => error === null);
}
