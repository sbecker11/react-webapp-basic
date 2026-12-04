import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { usePasswordChange } from '../auth/PasswordChange';
import { FormField } from '../components/FormField';
import { passwordHintReminder } from '../lib/messages';
import {
  isValid,
  MAX_PASSWORD_HINT_LENGTH,
  validateCurrentPassword,
  validateNewPassword,
  validatePasswordHint,
} from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/**
 * The form only. Pressing its button checks the fields and hands them to PasswordChange,
 * which goes to the home page, asks there before anything is sent, and reports the result
 * there too. Nothing comes back to this form.
 * Rendered only inside ProtectedRoute, so a user is always present.
 */
export function ChangePasswordPage() {
  const { user } = useAuth();
  const servicesDown = useServiceDown();
  const { ask } = usePasswordChange();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // Typed twice so a slip of the finger is caught here; only one copy is sent.
  const [confirmation, setConfirmation] = useState('');
  // Optional. It replaces the saved hint, which described the old password.
  const [passwordHint, setPasswordHint] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});

  if (!user) return null;
  // With every field empty there is nothing to change, so the button stays off. One typed
  // character turns it on, and pressing it then says what is wrong with the other fields.
  const hasInput =
    currentPassword !== '' || newPassword !== '' || confirmation !== '' || passwordHint !== '';

  /** Checks the fields, then leaves for the home page, where the question is asked. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = {
      currentPassword: validateCurrentPassword(currentPassword),
      newPassword: validateNewPassword(newPassword),
      confirmation: confirmation === newPassword ? null : 'The passwords do not match.',
      passwordHint: validatePasswordHint(passwordHint, newPassword),
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    ask({ currentPassword, newPassword, passwordHint: passwordHint.trim() });
  }

  return (
    <section className="card">
      <h1>Change password</h1>
      <form onSubmit={onSubmit} noValidate className="form">
        <FormField
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={(event) => setCurrentPassword(event.target.value)}
          error={fieldErrors.currentPassword}
          reminder={passwordHintReminder(user)}
        />
        <FormField
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          error={fieldErrors.newPassword}
          hint="At least 8 characters."
        />
        {/* Directly under the password it describes, before that password is typed again. */}
        <FormField
          label="New password hint (optional)"
          name="passwordHint"
          autoComplete="off"
          maxLength={MAX_PASSWORD_HINT_LENGTH}
          value={passwordHint}
          onChange={(event) => setPasswordHint(event.target.value)}
          error={fieldErrors.passwordHint}
          hint="Replaces your current hint. Left empty, no hint is kept. Do not put the password in it."
        />
        <FormField
          label="Confirm new password"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          error={fieldErrors.confirmation}
        />
        <button type="submit" className="btn btn-primary" disabled={!hasInput || servicesDown}>
          Change password
        </button>
      </form>
      <p>
        <Link to="/profile">Back to profile</Link>
      </p>
    </section>
  );
}
