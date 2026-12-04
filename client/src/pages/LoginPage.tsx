import { useEffect, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { fetchPasswordHint } from '../api/auth';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/Alert';
import { FormField } from '../components/FormField';
import { errorMessage, passwordHintReminder } from '../lib/messages';
import { isValid, validateCurrentPassword, validateEmail } from '../lib/validation';
import { useServiceDown } from '../status/ServiceStatusContext';

/** How long the email must stay unchanged before its password hint is looked up. */
export const HINT_LOOKUP_DELAY_MS = 500;

export function LoginPage() {
  const { status, user, login } = useAuth();
  const servicesDown = useServiceDown();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // The hint found for an email, kept with that email so it is never shown for another one.
  const [found, setFound] = useState<{ email: string; passwordHint: string | null } | null>(null);

  // Emails are stored trimmed and lower-cased, so compare and ask the same way.
  const typedEmail = email.trim().toLowerCase();
  const signedOut = status === 'ready' && !user;

  // Once a whole email has been typed and left alone for a moment, ask whether it has a
  // password hint. Not on every keystroke: lookups count against the API's rate limit.
  useEffect(() => {
    if (!signedOut || servicesDown || validateEmail(typedEmail) !== null) return;
    let stale = false;
    const timer = setTimeout(() => {
      fetchPasswordHint(typedEmail)
        .then((passwordHint) => {
          if (!stale) setFound({ email: typedEmail, passwordHint });
        })
        // No answer means no ? button; logging in does not depend on it.
        .catch(() => undefined);
    }, HINT_LOOKUP_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [typedEmail, signedOut, servicesDown]);

  // Only for the email in the field right now: change a letter and the ? goes at once.
  const reminder = found && found.email === typedEmail ? passwordHintReminder(found) : undefined;

  // Set by ProtectedRoute when it bounced the visitor here.
  const from = (location.state as { from?: string } | null)?.from ?? '/profile';

  if (status === 'loading') return <p className="muted">Loading…</p>;
  // Also how a successful login moves on: the user appears, this redirects.
  if (user) return <Navigate to={from} replace />;

  // Worked out from what is in the fields right now, so the messages follow the typing:
  // each field that is empty or wrong says so underneath, and the button stays off.
  const fieldErrors = { email: validateEmail(email), password: validateCurrentPassword(password) };
  const valid = isValid(fieldErrors);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    // The button is off while a field is wrong; this covers the Enter key.
    if (!valid) return;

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
          reminder={reminder}
        />
        <button type="submit" className="btn btn-primary" disabled={submitting || !valid || servicesDown}>
          Log in
        </button>
      </form>
      <p className="muted">
        New here? <Link to="/register">Create an account</Link>
      </p>
    </section>
  );
}
