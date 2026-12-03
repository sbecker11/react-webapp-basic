import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import * as authApi from '../api/auth';
import type { ProfileChanges, User } from '../api/auth';

interface AuthContextValue {
  /** 'loading' until the first check for an existing session finishes. */
  status: 'loading' | 'ready';
  user: User | null;
  register(input: { email: string; password: string; displayName: string }): Promise<void>;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
  updateProfile(changes: ProfileChanges): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** Holds who is signed in. The session itself lives in an httpOnly cookie the page cannot read. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<'loading' | 'ready'>('loading');
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    let cancelled = false;
    void authApi
      .fetchCurrentUser()
      // If the server is unreachable, show the app signed out rather than a blank page.
      .catch(() => null)
      .then((currentUser) => {
        if (cancelled) return;
        setUser(currentUser);
        setStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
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
    [status, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>');
  return value;
}
