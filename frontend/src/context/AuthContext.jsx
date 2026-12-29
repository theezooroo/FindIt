import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  clearAccessToken,
  getSessionEpoch,
  loginUser,
  logoutUser,
  onAuthCleared,
  refreshAccessToken,
  setAccessToken,
} from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isInitializing, setIsInitializing] = useState(true);

  const clearSession = useCallback(() => {
    clearAccessToken();
    setUser(null);
  }, []);

  useEffect(() => {
    onAuthCleared(() => {
      clearSession();
    });

    let active = true;
    const startEpoch = getSessionEpoch();

    async function restoreSession() {
      try {
        const sessionData = await refreshAccessToken();
        if (active && getSessionEpoch() === startEpoch && sessionData?.user) {
          setUser(sessionData.user);
        }
      } catch {
        if (active && getSessionEpoch() === startEpoch) {
          clearSession();
        }
      } finally {
        if (active) {
          setIsInitializing(false);
        }
      }
    }

    void restoreSession();

    return () => {
      active = false;
      onAuthCleared(null);
    };
  }, [clearSession]);

  const login = useCallback(
    async (credentials) => {
      try {
        const response = await loginUser(credentials);
        const { accessToken, user: authenticatedUser } = response.data;
        setAccessToken(accessToken);
        setUser(authenticatedUser);
        return authenticatedUser;
      } catch (error) {
        clearSession();
        throw error;
      }
    },
    [clearSession]
  );

  const logout = useCallback(async () => {
    try {
      await logoutUser();
    } finally {
      clearSession();
    }
  }, [clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isInitializing,
        login,
        logout,
        clearSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return context;
}
