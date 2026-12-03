import { ApiError } from '../api/client';

// The server sends error codes, never wording. This is the one place codes become text.
const ERROR_MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password do not match.',
  email_taken: 'An account with that email already exists.',
  wrong_current_password: 'That is not your current password.',
  validation_error: 'Some fields are not valid. Check them and try again.',
  rate_limited: 'Too many attempts. Wait a few minutes and try again.',
  unauthenticated: 'Log in to continue.',
  network: 'Could not reach the server. Check your connection.',
};

const UNKNOWN_ERROR = 'Something went wrong. Try again.';

/** The message to show for any thrown value. */
export function errorMessage(error: unknown): string {
  return (error instanceof ApiError && ERROR_MESSAGES[error.code]) || UNKNOWN_ERROR;
}
