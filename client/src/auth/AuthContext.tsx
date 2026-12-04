import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '../api/auth';
import type { ProfileChanges, User } from '../api/auth';
import { useServiceDown, useServiceStatus } from '../status/ServiceStatusContext';

interface AuthContextValue {
  /** 'loading' while a check for an existing session is running. */
  status: 'loading' | 'ready';
  user: User | null;
  /**
   * False when the session check could not get an answer, so `user` being null does not
   * mean "signed out". It is asked again when the services it needs are back.
   */
  sessionKnown: boolean;
  register(input: {
    email: string;
    password: string;
    passwordHint?: string;
    displayName: string;
  }): Promise<void>;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  updateProfile(changes: ProfileChanges): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Holds who is signed in. The session itself lives in an httpOnly cookie the page cannot read. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [user, setUserState] = useState<User | null>(null);
  const [sessionKnown, setSessionKnown] = useState(false);
  const { check: checkServices } = useServiceStatus();
  const servicesDown = useServiceDown();

  // Every caller has just heard from the server who is signed in, so the session is known.
  const setUser = useCallback((next: User | null) => {
    setUserState(next);
    setSessionKnown(true);
  }, []);

  // The services came back while the session is still unknown: ask again. The status is
  // changed during this render, not in an effect, so no route ever sees "ready, nobody
  // signed in, nothing down" in between and sends a signed-in visitor to the login form.
  const [wereDown, setWereDown] = useState(servicesDown);
  if (wereDown !== servicesDown) {
    setWereDown(servicesDown);
    if (!servicesDown && !sessionKnown) setStatus('loading');
  }

  useEffect(() => {
    if (status !== 'loading') return;
    let cancelled = false;
    void (async () => {
      const session = await authApi.fetchCurrentUser().then(
        (currentUser) => ({ known: true, user: currentUser }),
        () => ({ known: false, user: null }),
      );
      // No answer about the session. Learn whether a service is down before the routes
      // decide where this visitor belongs.
      if (!session.known) await checkServices();
      if (cancelled) return;
      if (session.known) setUser(session.user);
      setStatus('ready');
    })();
    return () => {
      cancelled = true;
    };
  }, [status, setUser, checkServices]);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      sessionKnown,
      async register(input) {
        setUser(await authApi.register(input));
      },
      async login(email, password) {
        setUser(await authApi.login({ email, password }));
      },
      async logout() {
        await authApi.logout();
        setUser(null);
      },
      async updateProfile(changes) {
        setUser(await authApi.updateProfile(changes));
      },
    }),
    [status, user, sessionKnown, setUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
