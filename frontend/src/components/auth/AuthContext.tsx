import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, AUTH_EXPIRED_EVENT, getUserToken, setUserToken } from '../../services/api';
import type { AuthUser } from '../../types';

interface AuthValue {
  /** undefined while the saved sign-in is being checked, null when signed out. */
  user: AuthUser | null | undefined;
  /** The server could not be reached, so we don't know yet whether the saved sign-in still works. */
  unreachable: boolean;
  retry: () => void;
  /** Use a sign-in the server just gave us (login, signup or password reset). */
  accept: (session: { token: string; user: AuthUser }) => void;
  updateUser: (user: AuthUser) => void;
  signOut: () => Promise<void>;
  /** Forget the sign-in on this device only, e.g. after deleting the account. */
  forget: () => void;
}

const AuthCtx = createContext<AuthValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null | undefined>(getUserToken() ? undefined : null);
  const [unreachable, setUnreachable] = useState(false);

  const forget = useCallback(() => { setUserToken(null); setUser(null); }, []);

  useEffect(() => {
    if (user !== undefined || unreachable) return;
    let cancelled = false;
    // Only a rejected sign-in signs you out. A dropped connection or a server restart must not.
    api.me().then((u) => {
      if (cancelled) return;
      if (u) setUser(u); else forget();
    }).catch(() => { if (!cancelled) setUnreachable(true); });
    return () => { cancelled = true; };
  }, [user, unreachable, forget]);

  // Any student request answered with 401 means the sign-in expired.
  useEffect(() => {
    window.addEventListener(AUTH_EXPIRED_EVENT, forget);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, forget);
  }, [forget]);

  const accept = useCallback((session: { token: string; user: AuthUser }) => {
    setUserToken(session.token);
    setUnreachable(false);
    setUser(session.user);
  }, []);

  const signOut = useCallback(async () => {
    await api.logout();
    forget();
  }, [forget]);

  const retry = useCallback(() => setUnreachable(false), []);

  const value = useMemo(
    () => ({ user, unreachable, retry, accept, updateUser: setUser, signOut, forget }),
    [user, unreachable, retry, accept, signOut, forget],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthValue {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
