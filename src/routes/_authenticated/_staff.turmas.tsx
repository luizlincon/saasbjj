import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Users } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { weekdaysLabel } from "@/lib/checkmat";
import { timeBR, toISODate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/_staff/turmas")({
  head: () => ({
    meta: [
      { title: "Turmas — Progressive BJJ" },
      { name: "description", content: "Grade de turmas e chamada de presença." },
      { property: "og:title", content: "Turmas — Progressive BJJ" },
      { property: "og:description", content: "Grade de turmas e chamada de presença." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TurmasPage,
});

function TurmasPage() {
  const [selected, setSelected] = useState<string | null>(null);

  const { data: classes, isLoading } = useQuery({
    queryKey: ["classes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("classes")
        .select("id, name, weekdays, start_time, end_time, age_group, active, teachers(full_name)")
        .order("start_time");
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <PageHeader title="Turmas" description="Grade da semana e chamada de presença." />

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
                    {c.teachers?.full_name && ` · Prof. ${c.teachers.full_name}`}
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
          description="Cadastre as turmas nas configurações para começar a fazer chamada."
        />
      )}
    </AppShell>
  );
}

function Chamada({ classId }: { classId: string }) {
  const qc = useQueryClient();
  const today = toISODate(new Date());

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
      const { data: present } = ids.length
        ? await supabase
            .from("attendance")
            .select("student_id")
            .eq("attended_on", today)
            .in("student_id", ids)
        : { data: [] };
      return {
        students: rows.map((r) => r.students).filter(Boolean),
        present: new Set((present ?? []).map((p) => p.student_id)),
      };
    },
  });

  const mark = useMutation({
    mutationFn: async (studentId: string) => {
      const { error } = await supabase
        .from("attendance")
        .insert({ student_id: studentId, class_id: classId, attended_on: today, source: "manual" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Presença registrada.");
      void qc.invalidateQueries({ queryKey: ["chamada", classId, today] });
    },
    onError: (e: Error) =>
      toast.error(e.message.includes("duplicate") ? "Presença já registrada hoje." : e.message),
  });

  if (isLoading) return <Skeleton className="h-64 w-full" />;

  if (!data?.students.length) {
    return (
      <EmptyState
        title="Turma sem alunos"
        description="Vincule alunos a esta turma para fazer a chamada."
      />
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
    </section>
  );
}
