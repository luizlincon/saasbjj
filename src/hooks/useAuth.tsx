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

/** Permissões do próprio usuário (a regra do banco deixa cada um ler as suas). `null` = banco sem a migration de permissões. Falha vira lista vazia. */
async function carregarPermissoes(userId: string): Promise<Permissao[] | null> {
  try {
    const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from("colaborador_permissoes").select("permissao").eq("user_id", userId);
    if (error && migracaoPendente(error)) return null;
    return ((data ?? []) as Array<{ permissao: string }>).map((r) => r.permissao).filter(ehPermissao);
  } catch {
    return [];
  }
}

/** Banco sem a migration de permissões: o professor segue com o padrão de antes (pelo papel). */
function aplicarPadraoDosPapeis(permissoes: Permissao[] | null, papeis: readonly string[]): Permissao[] {
  return permissoes ?? PERMISSOES.filter((p) => permitidoPeloPapel(papeis, p));
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [permissoes, setPermissoes] = useState<Permissao[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    // Uma carga por usuário de cada vez: o evento INITIAL_SESSION e o getSession() disparavam as mesmas duas consultas em duplicidade.
    let emAndamento: { userId: string; promessa: Promise<void> } | null = null;
    const loadRoles = (userId: string | undefined): Promise<void> => {
      if (!userId) {
        if (active) { setRoles([]); setPermissoes([]); }
        return Promise.resolve();
      }
      if (emAndamento?.userId === userId) return emAndamento.promessa;
      const promessa = (async () => {
        // Papéis e permissões em paralelo (antes uma esperava a outra). A permissão só precisa dos papéis no caso da migration ausente.
        const [papeisR, permissoesR] = await Promise.allSettled([fetchRoles(userId), carregarPermissoes(userId)]);
        const papeis: AppRole[] = papeisR.status === "fulfilled" ? papeisR.value : [];
        if (!active) return;
        setRoles(papeis);
        setPermissoes(permissoesR.status === "fulfilled" ? aplicarPadraoDosPapeis(permissoesR.value, papeis) : []);
      })().finally(() => {
        if (emAndamento?.userId === userId) emAndamento = null;
      });
      emAndamento = { userId, promessa };
      return promessa;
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
      setPermissoes(aplicarPadraoDosPapeis(await carregarPermissoes(uid), papeis));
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
