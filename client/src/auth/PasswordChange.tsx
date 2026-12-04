import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { errorMessage } from '../lib/messages';
import { useServiceDown } from '../status/ServiceStatusContext';
import { useAuth } from './AuthContext';

const DONE = 'Your password was changed. Other devices were signed out.';

/** What the change-password form hands over when its button is pressed. */
export interface PasswordDraft {
  currentPassword: string;
  newPassword: string;
  /** The hint for the new password. Empty means none, and nothing is sent for it. */
  passwordHint: string;
}

interface PasswordChangeValue {
  /** Leaves the form for the home page and asks "Change your password?" there. Sends nothing. */
  ask(draft: PasswordDraft): void;
}

const PasswordChangeContext = createContext<PasswordChangeValue | null>(null);

/**
 * Carries a password change from its form to the home page. The form (ChangePasswordPage)
 * only checks the fields. The question, the request and the result happen here, over the
 * home page, which is why this lives above the pages: the form is gone by then.
 * Whatever the answer and whatever the outcome, the visitor ends on the home page: a change
 * the server refused is reported in a dialog there, not back on the form.
 */
export function PasswordChangeProvider({ children }: { children: ReactNode }) {
  const { user, updateProfile } = useAuth();
  const servicesDown = useServiceDown();
  const navigate = useNavigate();
  const [pending, setPending] = useState<PasswordDraft | null>(null);
  // The result, shown in a dialog: done, or the reason nothing was changed.
  const [announcing, setAnnouncing] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Nothing typed outlives the session it was typed in.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) setPending(null);
  }, [signedIn]);

  const ask = useCallback(
    (draft: PasswordDraft) => {
      setFailure(null);
      setPending(draft);
      navigate('/');
    },
    [navigate],
  );
  const value = useMemo(() => ({ ask }), [ask]);

  async function onConfirm() {
    if (!pending || !user) return;
    setSubmitting(true);
    try {
      // The server's profile update always takes the name, so the saved one goes along unchanged.
      await updateProfile({
        displayName: user.displayName,
        newPassword: pending.newPassword,
        ...(pending.passwordHint ? { passwordHint: pending.passwordHint } : {}),
        currentPassword: pending.currentPassword,
      });
      setAnnouncing(true);
    } catch (caught) {
      // Nothing was saved. Said here, on the home page; what was typed is not kept.
      setFailure(errorMessage(caught));
    } finally {
      setSubmitting(false);
      setPending(null);
    }
  }

  return (
    <PasswordChangeContext.Provider value={value}>
      {children}
      {/* An outage that starts while the question is open withdraws it: the change cannot work. */}
      {pending && !servicesDown && (
        <ConfirmDialog
          title="Change your password?"
          confirmLabel="Change password"
          cancelLabel="Cancel"
          busy={submitting}
          onConfirm={() => void onConfirm()}
          onCancel={() => setPending(null)}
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
      {failure && (
        <Modal
          title="Password not changed"
          onClose={() => setFailure(null)}
          actions={
            <button type="button" className="btn btn-primary" onClick={() => setFailure(null)}>
              OK
            </button>
          }
        >
          <p>{failure}</p>
        </Modal>
      )}
    </PasswordChangeContext.Provider>
  );
}

export function usePasswordChange(): PasswordChangeValue {
  const value = useContext(PasswordChangeContext);
  if (!value) throw new Error('usePasswordChange must be used inside PasswordChangeProvider');
  return value;
}
