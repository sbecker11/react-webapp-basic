import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { errorMessage } from '../lib/messages';
import {
  isValid,
  validateCurrentPassword,
  validateEmail,
  validateNewPassword,
  validateRequired,
} from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/** Server error codes that belong next to one field rather than above the form. */
const FIELD_FOR_ERROR: Record<string, string> = {
  wrong_current_password: 'currentPassword',
  email_taken: 'email',
};

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;

  // Each value is compared with what is saved, so typing the old one back counts as no change.
  const nameChanged = displayName.trim() !== user.displayName;
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const passwordChanged = newPassword !== '';
  // Email and password are how you sign in, so changing either needs the current password.
  const changesSignIn = emailChanged || passwordChanged;
  const hasChanges = nameChanged || changesSignIn;

  /** Wraps a field's setter: any edit means the "saved" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setSavedMessage(null);
    };
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string | null> = {
      displayName: validateRequired(displayName),
      email: validateEmail(email),
      newPassword: passwordChanged ? validateNewPassword(newPassword) : null,
      currentPassword: changesSignIn ? validateCurrentPassword(currentPassword) : null,
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSavedMessage(null);
    setSubmitting(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        ...(emailChanged ? { email: email.trim() } : {}),
        ...(passwordChanged ? { newPassword } : {}),
        ...(changesSignIn ? { currentPassword } : {}),
      });
      setNewPassword('');
      setCurrentPassword('');
      setSavedMessage(
        changesSignIn
          ? 'Your changes were saved. Other devices were signed out.'
          : 'Your changes were saved.',
      );
    } catch (caught) {
      // Nothing was saved. Put the message next to the field it is about, when there is one.
      const field = caught instanceof ApiError ? FIELD_FOR_ERROR[caught.code] : undefined;
      if (field) setFieldErrors({ ...errors, [field]: errorMessage(caught) });
      else setFormError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  }

  const memberSince = new Intl.DateTimeFormat('en', { dateStyle: 'long' }).format(
    new Date(user.createdAt),
  );

  return (
    <section className="card">
      <h1>Your profile</h1>
      <dl className="facts">
        <dt>Member since</dt>
        <dd>{memberSince}</dd>
      </dl>

      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{formError}</Alert>}
        {savedMessage && <Alert kind="success">{savedMessage}</Alert>}
        <FormField
          label="Name"
          name="displayName"
          autoComplete="name"
          value={displayName}
          onChange={editing(setDisplayName)}
          error={fieldErrors.displayName}
        />
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={editing(setEmail)}
          error={fieldErrors.email}
        />
        <FormField
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={editing(setNewPassword)}
          error={fieldErrors.newPassword}
          hint="At least 8 characters. Leave blank to keep your current password."
        />
        <FormField
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={editing(setCurrentPassword)}
          error={fieldErrors.currentPassword}
          hint="Needed only to change your email or password."
        />

        <button type="submit" className="btn btn-primary" disabled={submitting || !hasChanges || servicesDown}>
          Save changes
        </button>
      </form>
    </section>
  );
}
