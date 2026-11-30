import React, { createContext, useContext, useState } from 'react';
import {
  api,
  clearStoredAuth,
  getApiMode,
  getStoredAuth,
  saveStoredAuth,
  setApiModeOverride,
} from '../api/client';
import { User } from '../types/spec';

interface AuthContextValue {
  user: User | null;
  apiMode: 'mock' | 'live';
  toggleApiMode: (mode: 'mock' | 'live') => void;
  login: (email: string, password: string) => Promise<User>;
  register: (body: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }) => Promise<User>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(() => getStoredAuth().user);
  const [apiMode, setApiMode] = useState<'mock' | 'live'>(() => getApiMode());

  const toggleApiMode = (mode: 'mock' | 'live') => {
    setApiModeOverride(mode);
    setApiMode(mode);
  };

  const login = async (email: string, password: string): Promise<User> => {
    const payload = await api.login(email, password);
    saveStoredAuth(payload);
    setUser(payload.user);
    return payload.user;
  };

  const register = async (body: {
    name: string;
    email: string;
    password: string;
    phone?: string;
  }): Promise<User> => {
    const payload = await api.register(body);
    saveStoredAuth(payload);
    setUser(payload.user);
    return payload.user;
  };

  const logout = async (): Promise<void> => {
    const refreshToken = getStoredAuth().refreshToken;
    if (refreshToken) {
      await api.logout(refreshToken).catch(() => undefined);
    }
    clearStoredAuth();
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, apiMode, toggleApiMode, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export function defaultRouteForRole(role: User['role']): string {
  if (role === 'admin') return '/admin/policies';
  if (role === 'manager') return '/manager';
  return '/dashboard';
}
