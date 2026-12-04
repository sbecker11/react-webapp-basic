import type pg from 'pg';
import { AppError } from '../errors.js';
import { forcePasswordSchema } from '../http/validation.js';
import { forcePassword } from '../services/auth.js';

export const FORCE_PASSWORD_USAGE =
  'Usage: npm run force-password -- someone@example.com "new password" ["password hint"]';

/** What the command prints, and whether it worked. Never contains the password or the hint. */
export interface ForcePasswordOutcome {
  ok: boolean;
  lines: string[];
}

const FIELD_MESSAGES: Record<string, string> = {
  email: 'That is not a valid email address.',
  password: 'The password must be 8 to 200 characters long.',
  passwordHint: 'The hint must be at most 100 characters long.',
};

/**
 * The force-password command without the terminal around it: takes the arguments after the
 * script name (email, password, optional hint) and reports what happened. The rules are the
 * service's and the schema's; this only turns them into sentences.
 */
export async function runForcePassword(
  pool: pg.Pool,
  args: readonly string[],
): Promise<ForcePasswordOutcome> {
  if (args.length < 2 || args.length > 3) {
    return { ok: false, lines: [FORCE_PASSWORD_USAGE] };
  }
  const [email, password, passwordHint] = args;
  const parsed = forcePasswordSchema.safeParse({ email, password, passwordHint });
  if (!parsed.success) {
    const fields = new Set(parsed.error.issues.map((issue) => String(issue.path[0])));
    const lines = [...fields].map((field) => FIELD_MESSAGES[field] ?? `Invalid ${field}.`);
    return { ok: false, lines: [...lines, 'Nothing was changed.'] };
  }

  let user;
  try {
    user = await forcePassword(pool, parsed.data);
  } catch (error) {
    if (error instanceof AppError && error.code === 'hint_reveals_password') {
      return { ok: false, lines: ['The hint must not contain the password.', 'Nothing was changed.'] };
    }
    throw error;
  }
  if (!user) {
    return {
      ok: false,
      lines: [
        `No user has the email ${parsed.data.email}. Nothing was changed.`,
        'See who exists with: npm run list-users',
      ],
    };
  }
  return {
    ok: true,
    lines: [
      `Password changed for ${user.displayName} <${user.email}> (id ${user.id}).`,
      user.passwordHint === null ? 'No password hint is saved.' : 'The password hint was saved.',
      'They are signed out everywhere and must log in with the new password.',
    ],
  };
}
