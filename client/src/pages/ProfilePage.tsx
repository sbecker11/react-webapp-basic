import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { PasswordDialog } from '../components/PasswordDialog';
import { errorMessage } from '../lib/messages';
import { isValid, validateEmail, validateRequired } from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ProfilePage() {
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const [displayName, setDisplayName] = useState(user?.displayName ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The dialog that asks for the current password, and what the server said about it.
  const [askingPassword, setAskingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (!user) return null;

  // Each value is compared with what is saved, so typing the old one back counts as no change.
  // Either change is confirmed with the current password, which a dialog asks for on save.
  // The password itself is changed on its own page (ChangePasswordPage).
  const nameChanged = displayName.trim() !== user.displayName;
  const emailChanged = email.trim().toLowerCase() !== user.email;
  const hasChanges = nameChanged || emailChanged;

  /** Wraps a field's setter: any edit means the "saved" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setSavedMessage(null);
    };
  }

  /** Checks the fields, then asks for the password. Nothing is sent until it is given. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors: Record<string, string | null> = {
      displayName: validateRequired(displayName),
      email: validateEmail(email),
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSavedMessage(null);
    setPasswordError(null);
    setAskingPassword(true);
  }

  async function save(currentPassword: string) {
    setSubmitting(true);
    try {
      await updateProfile({
        displayName: displayName.trim(),
        ...(emailChanged ? { email: email.trim() } : {}),
        currentPassword,
      });
      setAskingPassword(false);
      setSavedMessage(
        emailChanged
          ? 'Your changes were saved. Other devices were signed out.'
          : 'Your changes were saved.',
      );
    } catch (caught) {
      // Nothing was saved. Put the message next to the field it is about, when there is one.
      const code = caught instanceof ApiError ? caught.code : null;
      if (code === 'wrong_current_password') {
        // The dialog stays open for another try.
        setPasswordError(errorMessage(caught));
        return;
      }
      setAskingPassword(false);
      if (code === 'email_taken') setFieldErrors((errors) => ({ ...errors, email: errorMessage(caught) }));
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

      <form onSubmit={onSubmit} noValidate className="form">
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

        <button type="submit" className="btn btn-primary" disabled={submitting || !hasChanges || servicesDown}>
          Save changes
        </button>
      </form>
      <p>
        <Link to="/profile/password">Change password</Link>
      </p>

      {/* An outage that starts while the question is open withdraws it: saving cannot work. */}
      {askingPassword && !servicesDown && (
        <PasswordDialog
          title="Enter your current password"
          confirmLabel="Save changes"
          cancelLabel="Cancel"
          error={passwordError}
          busy={submitting}
          onConfirm={(currentPassword) => void save(currentPassword)}
          onCancel={() => setAskingPassword(false)}
        >
          Your current password is needed to save these changes.
          {emailChanged && ' Your other devices will be signed out.'}
        </PasswordDialog>
      )}
    </section>
  );
}
