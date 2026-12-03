import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { setOnSessionExpired } from '../../../services/apiClient';
import { tokenStore } from '../../../services/tokenStore';
import {
  getMeRequest,
  loginRequest,
  logoutRequest,
  refreshRequest,
  registerRequest,
} from '../api/authApi';
import { AuthContext } from '../context/AuthContext';
import type { AuthContextValue, AuthStatus, LoginInput, RegisterInput, User } from '../types';

export interface AuthProviderProps {
  children: ReactNode;
  /**
   * Disables automatic session restoration on mount when needed in isolated unit tests.
   */
  skipInitialRestore?: boolean;
}

export function AuthProvider({ children, skipInitialRestore = false }: AuthProviderProps) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(
    skipInitialRestore ? 'unauthenticated' : 'loading',
  );
  const sessionVersionRef = useRef(0);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const clearClientSession = useCallback(() => {
    sessionVersionRef.current += 1;
    tokenStore.clear();
    if (isMountedRef.current) {
      setUser(null);
      setStatus('unauthenticated');
    }
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    setOnSessionExpired(() => {
      clearClientSession();
    });

    return () => {
      setOnSessionExpired(null);
    };
  }, [clearClientSession]);

  const restoreSession = useCallback(async (): Promise<User | null> => {
    const startVersion = sessionVersionRef.current;

    if (isMountedRef.current) {
      setStatus((current) => (current === 'authenticated' ? current : 'loading'));
    }

    try {
      await refreshRequest();
      const { user: currentUser } = await getMeRequest();

      if (!isMountedRef.current || sessionVersionRef.current !== startVersion) {
        return null;
      }

      setUser(currentUser);
      setStatus('authenticated');
      return currentUser;
    } catch {
      if (!isMountedRef.current || sessionVersionRef.current !== startVersion) {
        return null;
      }

      tokenStore.clear();
      setUser(null);
      setStatus('unauthenticated');
      return null;
    }
  }, []);

  useEffect(() => {
    if (skipInitialRestore) {
      return;
    }

    void restoreSession();
  }, [skipInitialRestore, restoreSession]);

  const login = useCallback(async (input: LoginInput): Promise<User> => {
    const session = await loginRequest(input);
    sessionVersionRef.current += 1;
    tokenStore.setAccessToken(session.accessToken);
    if (isMountedRef.current) {
      setUser(session.user);
      setStatus('authenticated');
    }
    return session.user;
  }, []);

  const register = useCallback(async (input: RegisterInput): Promise<User> => {
    const session = await registerRequest(input);
    sessionVersionRef.current += 1;
    tokenStore.setAccessToken(session.accessToken);
    if (isMountedRef.current) {
      setUser(session.user);
      setStatus('authenticated');
    }
    return session.user;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    try {
      await logoutRequest();
    } catch {
      // Clear local session state even if server session was already invalidated or unreachable.
    } finally {
      clearClientSession();
    }
  }, [clearClientSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated' && user !== null,
      isLoading: status === 'loading',
      login,
      register,
      logout,
      restoreSession,
    }),
    [user, status, login, register, logout, restoreSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
