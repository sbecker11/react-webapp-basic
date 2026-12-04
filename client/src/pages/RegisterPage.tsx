import { useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { errorMessage } from '../lib/messages';
import {
  isValid,
  MAX_PASSWORD_HINT_LENGTH,
  validateEmail,
  validateNewPassword,
  validatePasswordHint,
  validateRequired,
} from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

export function RegisterPage() {
  const { status, user, register } = useAuth();
  const servicesDown = useServiceDown();
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [passwordHint, setPasswordHint] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (status === 'loading') return <p className="muted">Loading…</p>;
  // Also how a successful registration moves on: the user appears, this redirects.
  if (user) return <Navigate to="/" replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = {
      displayName: validateRequired(displayName),
      email: validateEmail(email),
      password: validateNewPassword(password),
      passwordHint: validatePasswordHint(passwordHint, password),
    };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await register({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
        // Optional: left empty, nothing is sent and no hint is saved.
        ...(passwordHint.trim() ? { passwordHint: passwordHint.trim() } : {}),
      });
    } catch (error) {
      setFormError(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h1>Create your account</h1>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{formError}</Alert>}
        <FormField
          label="Name"
          name="displayName"
          autoComplete="name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          error={fieldErrors.displayName}
        />
        <FormField
          label="Email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={fieldErrors.email}
        />
        <FormField
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
          hint="At least 8 characters."
        />
        <FormField
          label="Password hint (optional)"
          name="passwordHint"
          autoComplete="off"
          maxLength={MAX_PASSWORD_HINT_LENGTH}
          value={passwordHint}
          onChange={(e) => setPasswordHint(e.target.value)}
          error={fieldErrors.passwordHint}
          hint="A reminder only you will see, when signed in. Do not put the password in it."
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
          Create account
        </button>
      </form>
      <p className="muted">
        Already registered? <Link to="/login">Log in</Link>
      </p>
    </section>
  );
}
