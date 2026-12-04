import { useQuery } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";
import { EVENTO_MODO_ALUNO, gravarModoAluno, lerModoAluno, papelExibido, podeAlternar, type Papel } from "@/lib/modo-aluno";

function assinar(aviso: () => void) {
  window.addEventListener(EVENTO_MODO_ALUNO, aviso);
  window.addEventListener("storage", aviso);
  return () => {
    window.removeEventListener(EVENTO_MODO_ALUNO, aviso);
    window.removeEventListener("storage", aviso);
  };
}

/**
 * Visão "como aluno" para quem tem cadastro de aluno no próprio login. `papel` é o que menu e painel devem usar no lugar do
 * papel real. No servidor (SSR) a visão é sempre a normal, então não há divergência de hidratação.
 */
export function useModoAluno(papelReal: Papel): {
  podeAlternar: boolean;
  ativo: boolean;
  papel: Papel;
  alternar: () => void;
} {
  const { user } = useAuth();
  const userId = user?.id;

  const { data: temCadastro } = useQuery({
    queryKey: ["tem-cadastro-de-aluno", userId],
    enabled: !!userId && papelReal !== "student",
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("students").select("id").eq("user_id", userId!).limit(1);
      if (error) throw error;
      return (data ?? []).length > 0;
    },
  });

  const guardado = useSyncExternalStore(
    assinar,
    () => lerModoAluno(window.localStorage, userId),
    () => false,
  );

  const pode = podeAlternar(papelReal, temCadastro === true);
  const ativo = pode && guardado;

  const alternar = useCallback(() => {
    if (!pode) return;
    gravarModoAluno(window.localStorage, userId, !ativo);
    window.dispatchEvent(new Event(EVENTO_MODO_ALUNO));
  }, [pode, ativo, userId]);

  return { podeAlternar: pode, ativo, papel: papelExibido(papelReal, temCadastro === true, guardado), alternar };
}
