"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, get, post } from "./api";
import type { User } from "./types";

interface AuthState {
  user: User | null;
  loading: boolean;
  can: (perm: string) => boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  startDemo: () => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const r = await get<{ user: User }>("/auth/me");
      setUser(r.user);
    } catch (e) {
      if (!(e instanceof ApiError) || e.status !== 401) console.error("auth/me failed", e);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(
    () => ({
      user,
      loading,
      can: (p) => !!user?.permissions.includes(p),
      login: async (email, password) => {
        const r = await post<{ user: User }>("/auth/login", { email, password });
        setUser(r.user);
        return r.user;
      },
      register: async (name, email, password) => {
        const r = await post<{ user: User }>("/auth/register", { name, email, password });
        setUser(r.user);
        return r.user;
      },
      startDemo: async () => {
        const r = await post<{ user: User }>("/auth/demo");
        setUser(r.user);
        return r.user;
      },
      logout: async () => {
        try {
          await post("/auth/logout");
        } finally {
          setUser(null);
        }
      },
      refresh,
    }),
    [user, loading, refresh],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error("useAuth must be used inside <AuthProvider>");
  return c;
}
