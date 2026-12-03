import { z } from 'zod';
import { AppError } from '../errors.js';

const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const displayName = z.string().trim().min(1).max(80);
const newPassword = z.string().min(8).max(200);

export const registerSchema = z.object({
  email,
  password: newPassword,
  displayName,
});

export const loginSchema = z.object({
  email,
  // No length rule on login: rules can change, old passwords must still work.
  password: z.string().min(1).max(200),
});

export const profileSchema = z
  .object({
    displayName,
    email: email.optional(),
    newPassword: newPassword.optional(),
    currentPassword: z.string().min(1).max(200).optional(),
  })
  .superRefine((value, ctx) => {
    // Changing how you sign in takes the current password: it proves who is asking.
    const changesSignIn = value.email !== undefined || value.newPassword !== undefined;
    if (changesSignIn && value.currentPassword === undefined) {
      ctx.addIssue({ code: 'custom', path: ['currentPassword'] });
    }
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
