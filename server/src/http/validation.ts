import { z } from 'zod';
import { AppError } from '../errors.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const displayName = z.string().trim().min(1).max(80);
const newPassword = z.string().min(8).max(200);
// Optional everywhere it appears. Left empty it means "no hint", which the service stores as null.
const passwordHint = z.string().trim().max(100);

export const registerSchema = z.object({
  email,
  password: newPassword,
  passwordHint: passwordHint.optional(),
  displayName,
});

export const loginSchema = z.object({
  email,
  // No length rule on login: rules can change, old passwords must still work.
  password: z.string().min(1).max(200),
});

/** The login page asking whether the email typed so far has a password hint. */
export const passwordHintLookupSchema = z.object({ email });

export const profileSchema = z
  .object({
    displayName,
    email: email.optional(),
    newPassword: newPassword.optional(),
    passwordHint: passwordHint.optional(),
    currentPassword: z.string().min(1).max(200).optional(),
  })
  .superRefine((value, ctx) => {
    // A hint describes a password, so it is only taken together with a new one.
    if (value.passwordHint !== undefined && value.newPassword === undefined) {
      ctx.addIssue({ code: 'custom', path: ['passwordHint'] });
    }
    // Changing how you sign in takes the current password: it proves who is asking.
    const changesSignIn = value.email !== undefined || value.newPassword !== undefined;
    if (changesSignIn && value.currentPassword === undefined) {
      ctx.addIssue({ code: 'custom', path: ['currentPassword'] });
    }
  });

/**
 * What the force-password terminal command takes. Not a request body: no route uses it. It
 * is here so a forced password and its hint obey the same rules as ones typed into the pages.
 */
export const forcePasswordSchema = z.object({
  email,
  password: newPassword,
  passwordHint: passwordHint.optional(),
});

/** Parses a request body or throws a 400 listing which fields were rejected. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= 'invalid';
  }
  throw new AppError(400, 'validation_error', fields);
}
