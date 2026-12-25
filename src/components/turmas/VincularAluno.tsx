import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

/** Coloca um aluno ativo na turma, para ele aparecer na chamada. Só a administração. */
export function VincularAluno({ classId, jaNaTurma }: { classId: string; jaNaTurma: string[] }) {
  const qc = useQueryClient();
  const [alunoId, setAlunoId] = useState("");

  const { data: alunos } = useQuery({
    queryKey: ["alunos-para-turma"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, full_name")
        .in("status", ["ativo", "inadimplente"])
        .order("full_name");
      if (error) throw error;
      return data;
    },
  });

  const vincular = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("class_enrollments")
        .upsert(
          { class_id: classId, student_id: alunoId, active: true },
          { onConflict: "class_id,student_id" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      setAlunoId("");
      toast.success("Aluno adicionado à turma.");
      void qc.invalidateQueries({ queryKey: ["chamada", classId] });
    },
    onError: (e: Error) => toast.error(`Não foi possível adicionar: ${e.message}`),
  });

  const disponiveis = (alunos ?? []).filter((a) => !jaNaTurma.includes(a.id));

  return (
    <div className="flex flex-wrap items-center gap-2 border-t border-border px-5 py-3">
      <select
        aria-label="Aluno para adicionar à turma"
        className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-sm"
        value={alunoId}
        onChange={(e) => setAlunoId(e.target.value)}
      >
        <option value="">
          {disponiveis.length ? "Escolha um aluno" : "Todos os alunos ativos já estão na turma"}
        </option>
        {disponiveis.map((a) => (
          <option key={a.id} value={a.id}>
            {a.full_name}
          </option>
        ))}
      </select>
      <Button size="sm" disabled={!alunoId || vincular.isPending} onClick={() => vincular.mutate()}>
        Adicionar à turma
      </Button>
    </div>
  );
}
