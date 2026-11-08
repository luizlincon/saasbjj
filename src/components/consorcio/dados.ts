import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { GrupoParaAdesao } from "./ParticipanteDialog";

export interface MembroLinha {
  id: string;
  group_id: string;
  student_id: string;
  quota_number: number;
  kimono_model: string | null;
  kimono_size: string | null;
  kimono_color: string | null;
  joined_at: string;
  status: string;
  notes: string | null;
  regulation_accepted_at: string | null;
  students: { full_name: string; cpf: string | null; phone: string | null; is_minor: boolean } | null;
  guardians: { full_name: string; cpf: string | null; phone: string | null } | null;
  consortium_groups: { code: string; name: string; unit: string } | null;
}

export const INATIVO = ["desistente", "cancelado"];

/** Todos os participantes (com aluno, responsável pagador e grupo), do mais novo para o mais antigo. */
export function useMembrosConsorcio() {
  return useQuery({
    queryKey: ["consorcio-participantes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_members")
        .select(
          "*, students(full_name, cpf, phone, is_minor), guardians:payer_guardian_id(full_name, cpf, phone), consortium_groups(code, name, unit)",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as MembroLinha[];
    },
  });
}

/** Grupos com as cotas já ocupadas (só participantes ativos), para escolher a cota na adesão. */
export function useGruposParaAdesao(membros: MembroLinha[] | undefined) {
  return useQuery({
    queryKey: ["consorcio-grupos-adesao", membros?.length ?? 0],
    enabled: !!membros,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_groups")
        .select("id, code, name, status, max_members")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map<GrupoParaAdesao>((g) => ({
        ...g,
        ocupadas: (membros ?? []).filter((m) => m.group_id === g.id && !INATIVO.includes(m.status)).map((m) => m.quota_number),
      }));
    },
  });
}
