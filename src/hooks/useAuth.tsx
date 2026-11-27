import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/checkmat";
import { ehPermissao, migracaoPendente, PERMISSOES, permitidoPeloPapel, type Permissao } from "@/lib/permissoes";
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
  /** Permissões ligadas em Colaboradores (a administração tem todas). */
  permissoes: Permissao[];
  pode: (p: Permissao) => boolean;
  refreshRoles: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/** Permissões do próprio usuário (a regra do banco deixa cada um ler as suas). Falha vira lista vazia. */
async function carregarPermissoes(userId: string, papeis: readonly string[]): Promise<Permissao[]> {
  try {
    const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from("colaborador_permissoes").select("permissao").eq("user_id", userId);
    // Banco sem a migration de permissões: o professor segue com o padrão de antes (pelo papel).
    if (error && migracaoPendente(error)) return PERMISSOES.filter((p) => permitidoPeloPapel(papeis, p));
    return ((data ?? []) as Array<{ permissao: string }>).map((r) => r.permissao).filter(ehPermissao);
  } catch {
    return [];
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [permissoes, setPermissoes] = useState<Permissao[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const loadRoles = async (userId: string | undefined) => {
      if (!userId) {
        if (active) { setRoles([]); setPermissoes([]); }
        return;
      }
      let papeis: AppRole[] = [];
      try {
        papeis = await fetchRoles(userId);
        if (active) setRoles(papeis);
      } catch {
        if (active) setRoles([]);
      }
      if (active) setPermissoes(await carregarPermissoes(userId, papeis));
    };

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      setSession(next);
      if (event === "SIGNED_OUT" || !next) {
        setRoles([]);
        setPermissoes([]);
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
      const papeis = await fetchRoles(uid);
      setRoles(papeis);
      setPermissoes(await carregarPermissoes(uid, papeis));
    } catch {
      /* silencioso: papéis continuam como estavam */
    }
  }, [session?.user?.id]);

  const value = useMemo<AuthState>(() => {
    const isAdmin = roles.includes("admin") || roles.includes("admin_master");
    return {
      user: session?.user ?? null,
      session,
      roles,
      loading,
      isAdminMaster: roles.includes("admin_master"),
      isAdmin: roles.includes("admin") || roles.includes("admin_master"),
      isTeacher: roles.includes("teacher"),
      isStudent: roles.includes("student") && !roles.includes("admin") && !roles.includes("admin_master") && !roles.includes("teacher"),
      permissoes,
      pode: (p: Permissao) => isAdmin || (roles.includes("teacher") && permissoes.includes(p)),
      refreshRoles,
      signOut: async () => {
        await queryClient.cancelQueries();
        queryClient.clear();
        setRoles([]);
        setPermissoes([]);
        await supabase.auth.signOut();
      },
    };
  }, [session, roles, permissoes, loading, refreshRoles, queryClient]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth deve ser usado dentro de AuthProvider");
  return ctx;
}
