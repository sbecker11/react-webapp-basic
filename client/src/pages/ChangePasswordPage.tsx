import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { usePasswordChange } from '../auth/PasswordChange';
import { FormField } from '../components/FormField';
import { passwordHintReminder } from '../lib/messages';
import {
  isValid,
  MAX_PASSWORD_HINT_LENGTH,
  validateConfirmation,
  validateCurrentPassword,
  validateNewPassword,
  validatePasswordHint,
} from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/**
 * The form only. Its fields are checked as they are typed: each one that is empty or wrong
 * says so underneath, and the button stays off until none does. Pressing the button hands
 * the fields to PasswordChange, which goes to the home page, asks there before anything is
 * sent, and reports the result there too. Nothing comes back to this form.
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

  if (!user) return null;
  // Worked out from what is in the fields right now, so the messages follow the typing.
  // The hint is the one field that may stay empty.
  const fieldErrors = {
    currentPassword: validateCurrentPassword(currentPassword),
    newPassword: validateNewPassword(newPassword),
    passwordHint: validatePasswordHint(passwordHint, newPassword),
    confirmation: validateConfirmation(confirmation, newPassword),
  };
  const valid = isValid(fieldErrors);

  /** Leaves for the home page, where the question is asked. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The button is off while a field is wrong; this covers the Enter key.
    if (!valid) return;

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
        <button type="submit" className="btn btn-primary" disabled={!valid || servicesDown}>
          Change password
        </button>
      </form>
      <p>
        <Link to="/profile">Back to profile</Link>
      </p>
    </section>
  );
}
