import { useEffect, useId, useRef, useState, type InputHTMLAttributes } from 'react';

interface FormFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id'> {
  label: string;
  /** What is wrong with this field, if anything. */
  error?: string | null;
  hint?: string;
  /**
   * For a field that takes a password the user already has (a "Current password" field, or
   * the login page's): the line to remind the user with, their saved password hint. Adds a ? button, left of the eye, that shows the line under the field for two
   * seconds. Leave it undefined when no hint is saved: the field then has no ? button.
   */
  reminder?: string;
}

/** How long a reminder stays on screen after its ? button is pressed. */
export const REMINDER_MS = 2000;

/**
 * An eye, or an eye struck through. Drawn here so no icon library is needed; it takes the
 * button's text colour. The button carries the name, so the drawing is hidden from readers.
 */
function EyeIcon({ struck }: { struck: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {struck && <path d="M4 4l16 16" />}
    </svg>
  );
}

/**
 * A labelled input with its hint and error wired up for screen readers.
 * A password field also gets an icon button at its right edge that shows what was typed
 * (an eye) and hides it again (an eye struck through). Each field keeps its own state, and
 * starts hidden. With `reminder`, a ? button sits to the left of the eye.
 */
export function FormField({ label, error, hint, reminder, type, ...inputProps }: FormFieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const isPassword = type === 'password';
  const [revealed, setRevealed] = useState(false);
  const [reminding, setReminding] = useState(false);
  const reminderTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A field that goes away takes its timer with it.
  useEffect(
    () => () => {
      if (reminderTimer.current) clearTimeout(reminderTimer.current);
    },
    [],
  );

  /** Shows the reminder for two seconds. Pressing again while it shows starts the two seconds over. */
  function remind() {
    if (reminderTimer.current) clearTimeout(reminderTimer.current);
    setReminding(true);
    reminderTimer.current = setTimeout(() => setReminding(false), REMINDER_MS);
  }

  const input = (
    <input
      id={id}
      type={isPassword && revealed ? 'text' : type}
      aria-invalid={error ? true : undefined}
      aria-describedby={[hintId, errorId].filter(Boolean).join(' ') || undefined}
      {...inputProps}
    />
  );

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {isPassword ? (
        <div className={reminder === undefined ? 'password-input' : 'password-input has-reminder'}>
          {input}
          {/* Named after their field, because a page can have several. Not submit buttons. */}
          <div className="password-actions">
            {reminder !== undefined && (
              <button
                type="button"
                className="password-action"
                aria-label={`Password hint: ${label}`}
                title="Password hint"
                onClick={remind}
              >
                ?
              </button>
            )}
            <button
              type="button"
              className="password-action"
              aria-label={`${revealed ? 'Hide' : 'Show'}: ${label}`}
              title={revealed ? 'Hide' : 'Show'}
              aria-controls={id}
              onClick={() => setRevealed((shown) => !shown)}
            >
              <EyeIcon struck={revealed} />
            </button>
          </div>
        </div>
      ) : (
        input
      )}
      {isPassword && reminding && reminder !== undefined && (
        <p className="hint" role="status">
          {reminder}
        </p>
      )}
      {hint && (
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="field-error">
          {error}
        </p>
      )}
    </div>
  );
}
