import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Plus, Users } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { weekdaysLabel } from "@/lib/checkmat";
import { timeBR, hojeISO } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { TurmaDialog } from "@/components/turmas/TurmaDialog";
import { VincularAluno } from "@/components/turmas/VincularAluno";
import { useAuth } from "@/hooks/useAuth";
import { TURMA_VAZIA, type TurmaForm } from "@/lib/turma";
import { cn } from "@/lib/utils";
import { teacherDirectory } from "@/services/teachers";
import { markAttendance, attendanceOfDay } from "@/services/attendance";

export const Route = createFileRoute("/_authenticated/_staff/turmas")({
  head: () => ({
    meta: [
      { title: "Turmas — FlowFight Academy" },
      { name: "description", content: "Grade de turmas e chamada de presença." },
      { property: "og:title", content: "Turmas — FlowFight Academy" },
      { property: "og:description", content: "Grade de turmas e chamada de presença." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TurmasPage,
});

function TurmasPage() {
  const [selected, setSelected] = useState<string | null>(null);
  const [editando, setEditando] = useState<{ id?: string; inicial: TurmaForm } | null>(null);
  const { isAdmin } = useAuth();

  const { data: teachers } = useQuery({ queryKey: ["teachers-directory"], queryFn: teacherDirectory });

  const { data: classes, isLoading } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, weekdays, start_time, end_time, age_group, active, teacher_id")
        .order("start_time");
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <PageHeader title="Turmas" description="Grade da semana e chamada de presença." />

      {isAdmin && (
        <div className="mb-4 flex flex-wrap justify-end gap-2">
          {classes?.some((c) => c.id === selected) && (
            <Button
              variant="outline"
              onClick={() => {
                const c = classes.find((x) => x.id === selected)!;
                setEditando({
                  id: c.id,
                  inicial: {
                    name: c.name,
                    weekdays: c.weekdays,
                    start_time: c.start_time.slice(0, 5),
                    end_time: c.end_time?.slice(0, 5) ?? "",
                    age_group: c.age_group === "kids" ? "kids" : "adult",
                    teacher_id: c.teacher_id ?? "",
                    active: c.active,
                  },
                });
              }}
            >
              Editar turma
            </Button>
          )}
          <Button onClick={() => setEditando({ inicial: TURMA_VAZIA })}>
            <Plus className="mr-1 h-4 w-4" /> Nova turma
          </Button>
        </div>
      )}
      {editando && (
        <TurmaDialog
          id={editando.id}
          inicial={editando.inicial}
          professores={teachers ?? []}
          onClose={() => setEditando(null)}
        />
      )}

      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : classes?.length ? (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,360px)_1fr]">
          <ul className="space-y-2">
            {classes.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => setSelected(c.id)}
                  className={cn(
                    "w-full rounded-lg border p-4 text-left transition-colors",
                    selected === c.id
                      ? "border-primary bg-primary/5"
                      : "border-border bg-card hover:bg-muted/60",
                  )}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="num text-lg">{timeBR(c.start_time)}</span>
                    {!c.active && <span className="eyebrow text-muted-foreground">Inativa</span>}
                  </div>
                  <p className="mt-1 font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {weekdaysLabel(c.weekdays)}
                    {teachers?.find((t) => t.id === c.teacher_id)?.full_name
                      ? ` · Prof. ${teachers.find((t) => t.id === c.teacher_id)?.full_name}`
                      : ""}
                  </p>
                </button>
              </li>
            ))}
          </ul>

          <div>
            {selected ? (
              <Chamada classId={selected} />
            ) : (
              <EmptyState
                title="Escolha uma turma"
                description="Selecione uma turma ao lado para fazer a chamada do dia."
              />
            )}
          </div>
        </div>
      ) : (
        <EmptyState
          title="Nenhuma turma cadastrada"
          description={
            isAdmin
              ? "Toque em “Nova turma” para montar a grade e começar a fazer chamada."
              : "A administração ainda não cadastrou as turmas."
          }
        />
      )}
    </AppShell>
  );
}

function Chamada({ classId }: { classId: string }) {
  const qc = useQueryClient();
  const today = hojeISO();
  const { isAdmin } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ["chamada", classId, today],
    queryFn: async () => {
      const { data: rows, error } = await supabase
        .from("class_enrollments")
        .select("student_id, students(id, full_name, status)")
        .eq("class_id", classId)
        .eq("active", true);
      if (error) throw error;
      const ids = rows.map((r) => r.student_id);
      return {
        students: rows.map((r) => r.students).filter(Boolean),
        present: await attendanceOfDay(ids, today),
      };
    },
  });

  const mark = useMutation({
    mutationFn: (studentId: string) => markAttendance({ studentId, classId }),
    onSuccess: (r) => {
      if (!r.criada) toast.info("Este aluno já tem presença registrada hoje.");
      else if (r.pendencia) toast.warning("Presença registrada. Aluno com pendência: avise a recepção.");
      else toast.success("Presença registrada.");
      void qc.invalidateQueries({ queryKey: ["chamada", classId, today] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  if (!data?.students.length) {
    return (
      <div className="rounded-lg border border-border bg-card">
        <EmptyState
          title="Turma sem alunos"
          description="Vincule alunos a esta turma para fazer a chamada."
        />
        {isAdmin && <VincularAluno classId={classId} jaNaTurma={[]} />}
      </div>
    );
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <header className="flex items-center justify-between border-b border-border px-5 py-4">
        <h2 className="text-lg">Chamada de hoje</h2>
        <span className="eyebrow text-muted-foreground">
          <Users className="mr-1 inline h-3.5 w-3.5" />
          {data.present.size}/{data.students.length}
        </span>
      </header>
      <ul className="divide-y divide-border">
        {data.students.map((st) => {
          const here = data.present.has(st!.id);
          return (
            <li key={st!.id} className="flex items-center justify-between gap-3 px-5 py-3">
              <span className="truncate text-sm font-medium">{st!.full_name}</span>
              {here ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-success">
                  <Check className="h-4 w-4" /> Presente
                </span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => mark.mutate(st!.id)}>
                  Marcar presença
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {isAdmin && <VincularAluno classId={classId} jaNaTurma={data.students.map((st) => st!.id)} />}
    </section>
  );
}
