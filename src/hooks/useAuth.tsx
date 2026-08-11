import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/checkmat";
import { fetchRoles } from "@/services/roles";

type AuthState = {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  isAdminMaster: boolean;
  isAdmin: boolean;
  isTeacher: boolean;
  isStudent: boolean;
  refreshRoles: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadRoles = async (userId: string | undefined) => {
      if (!userId) {
        if (active) setRoles([]);
        return;
      }
      try {
        const next = await fetchRoles(userId);
        if (active) setRoles(next);
      } catch {
        if (active) setRoles([]);
      }
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT" || !next) {
        setRoles([]);
        void queryClient.cancelQueries();
        queryClient.clear();
        return;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "INITIAL_SESSION") {
        void loadRoles(next.user?.id);
      }
    });

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return;
      setSession(data.session);
      await loadRoles(data.session?.user?.id);
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [queryClient]);

  const refreshRoles = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid) return;
    try {
      setRoles(await fetchRoles(uid));
    } catch {
      /* silencioso: papéis continuam como estavam */
    }
  }, [session?.user?.id]);

  const value = useMemo<AuthState>(() => {
    return {
      user: session?.user ?? null,
      session,
      roles,
      loading,
      isAdminMaster: roles.includes("admin_master"),
      isAdmin: roles.includes("admin") || roles.includes("admin_master"),
      isTeacher: roles.includes("teacher"),
      isStudent: roles.includes("student") && !roles.includes("admin") && !roles.includes("admin_master") && !roles.includes("teacher"),
      refreshRoles,
      signOut: async () => {
        await queryClient.cancelQueries();
        queryClient.clear();
        setRoles([]);
        await supabase.auth.signOut();
      },
    };
  }, [session, roles, loading, refreshRoles, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
