import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { errorMessage } from '../lib/messages';
import { isValid, validateEmail, validateRequired } from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

export function LoginPage() {
  const { status, user, login } = useAuth();
  const servicesDown = useServiceDown();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | null>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Set by ProtectedRoute when it bounced the visitor here.
  const from = (location.state as { from?: string } | null)?.from ?? '/profile';

  if (status === 'loading') return <p className="muted">Loading…</p>;
  // Also how a successful login moves on: the user appears, this redirects.
  if (user) return <Navigate to={from} replace />;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const errors = { email: validateEmail(email), password: validateRequired(password) };
    setFieldErrors(errors);
    if (!isValid(errors)) return;

    setFormError(null);
    setSubmitting(true);
    try {
      await login(email.trim(), password);
    } catch (error) {
      setFormError(errorMessage(error));
      setSubmitting(false);
    }
  }

  return (
    <section className="card">
      <h1>Log in</h1>
      <form onSubmit={(e) => void onSubmit(e)} noValidate className="form">
        {formError && <Alert kind="error">{formError}</Alert>}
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
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={fieldErrors.password}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || servicesDown}>
          Log in
        </button>
      </form>
      <p className="muted">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </section>
  );
}
