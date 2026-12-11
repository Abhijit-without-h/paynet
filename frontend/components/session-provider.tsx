"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { api } from "@/lib/api";
import { clearTabToken } from "@/lib/tab-session";
import { asUser, type User } from "@/lib/types";

interface SessionValue {
  user: User | null;
  loading: boolean;
  refresh: () => Promise<User | null>;
  signOut: () => void;
}

const SessionContext = createContext<SessionValue | null>(null);

async function readSession(): Promise<User | null> {
  try {
    const raw = await api<unknown>("/api/v1/users/me");
    return asUser(raw);
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const next = await readSession();
    setUser(next);
    setLoading(false);
    return next;
  }, []);

  const signOut = useCallback(() => {
    clearTabToken();
    setUser(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      const next = await readSession();
      if (!active) return;
      setUser(next);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <SessionContext.Provider value={{ user, loading, refresh, signOut }}>
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) {
    throw new Error("useSession must be used inside SessionProvider");
  }
  return value;
}
