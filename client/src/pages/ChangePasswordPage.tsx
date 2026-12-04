import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { FormField } from '../components/FormField';
import { Modal } from '../components/Modal';
import { errorMessage } from '../lib/messages';
import { isValid, validateCurrentPassword, validateNewPassword } from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

const DONE = 'Your password was changed. Other devices were signed out.';

/** Rendered only inside ProtectedRoute, so a user is always present. */
export function ChangePasswordPage() {
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  // Typed twice so a slip of the finger is caught here; only one copy is sent.
  const [confirmation, setConfirmation] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  // The question before the change, and the announcement after it.
  const [confirming, setConfirming] = useState(false);
  const [announcing, setAnnouncing] = useState(false);
  // Stays on the page after the announcement is closed, until the form is edited again.
  const [changed, setChanged] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!user) return null;
  // The server's profile update always takes the name, so the saved one goes along unchanged.
  const displayName = user.displayName;
  // With every field empty there is nothing to change, so the button stays off. One typed
  // character turns it on, and pressing it then says what is wrong with the other fields.
  const hasInput = currentPassword !== '' || newPassword !== '' || confirmation !== '';

  /** Wraps a field's setter: any edit means the "changed" message no longer describes the form. */
  function editing(set: (value: string) => void) {
    return (event: { target: { value: string } }) => {
      set(event.target.value);
      setChanged(false);
    };
  }

  /** Checks the fields, then asks. Nothing is sent until the question is answered. */
  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = {
      currentPassword: validateCurrentPassword(currentPassword),
      newPassword: validateNewPassword(newPassword),
      confirmation: confirmation === newPassword ? null : 'The passwords do not match.',
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setChanged(false);
    setConfirming(true);
  }

  async function onConfirm() {
    setSubmitting(true);
    try {
      await updateProfile({ displayName, newPassword, currentPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
      setChanged(true);
      setAnnouncing(true);
    } catch (caught) {
      // Nothing was saved. A wrong current password is said next to that field.
      if (caught instanceof ApiError && caught.code === 'wrong_current_password') {
        setFieldErrors((errors) => ({ ...errors, currentPassword: errorMessage(caught) }));
      } else {
        setFormError(errorMessage(caught));
      }
    } finally {
      setSubmitting(false);
      setConfirming(false);
    }
  }

  return (
    <section className="card">
      <h1>Change password</h1>
      <form onSubmit={onSubmit} noValidate className="form">
        {formError && <Alert kind="error">{formError}</Alert>}
        {changed && <Alert kind="success">{DONE}</Alert>}
        <FormField
          label="Current password"
          name="currentPassword"
          type="password"
          autoComplete="current-password"
          value={currentPassword}
          onChange={editing(setCurrentPassword)}
          error={fieldErrors.currentPassword}
        />
        <FormField
          label="New password"
          name="newPassword"
          type="password"
          autoComplete="new-password"
          value={newPassword}
          onChange={editing(setNewPassword)}
          error={fieldErrors.newPassword}
          hint="At least 8 characters."
        />
        <FormField
          label="Confirm new password"
          name="confirmation"
          type="password"
          autoComplete="new-password"
          value={confirmation}
          onChange={editing(setConfirmation)}
          error={fieldErrors.confirmation}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || !hasInput || servicesDown}>
          Change password
        </button>
      </form>
      <p>
        <Link to="/profile">Back to profile</Link>
      </p>

      {/* An outage that starts while the question is open withdraws it: the change cannot work. */}
      {confirming && !servicesDown && (
        <ConfirmDialog
          title="Change your password?"
          confirmLabel="Change password"
          cancelLabel="Cancel"
          busy={submitting}
          onConfirm={() => void onConfirm()}
          onCancel={() => setConfirming(false)}
        >
          Every other device signed in to this account will be signed out.
        </ConfirmDialog>
      )}
      {announcing && (
        <Modal
          title="Password changed"
          onClose={() => setAnnouncing(false)}
          actions={
            <button type="button" className="btn btn-primary" onClick={() => setAnnouncing(false)}>
              OK
            </button>
          }
        >
          <p>{DONE}</p>
        </Modal>
      )}
    </section>
  );
}
