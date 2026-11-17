import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search, UserPlus } from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { STUDENT_STATUS, beltLabel, BELT_SWATCH, type StudentStatus } from "@/lib/checkmat";
import { ageFrom, initials, maskPhone } from "@/lib/format";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/_staff/alunos/")({
  head: () => ({
    meta: [
      { title: "Alunos — Progressive BJJ" },
      { name: "description", content: "Lista de alunos matriculados na academia." },
      { property: "og:title", content: "Alunos — Progressive BJJ" },
      { property: "og:description", content: "Lista de alunos matriculados na academia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlunosPage,
});

const FILTERS: { value: StudentStatus | "todos"; label: string }[] = [
  { value: "todos", label: "Todos" },
  { value: "ativo", label: "Ativos" },
  { value: "inadimplente", label: "Inadimplentes" },
  { value: "suspenso", label: "Suspensos" },
  { value: "inativo", label: "Inativos" },
];

function AlunosPage() {
  const [term, setTerm] = useState("");
  const [status, setStatus] = useState<StudentStatus | "todos">("todos");

  const { data, isLoading } = useQuery({
    queryKey: ["students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("id, full_name, phone, birth_date, status, belt, degree, is_minor, photo_url")
        .order("full_name");
      if (error) throw error;
      return data;
    },
  });

  const filtered = useMemo(() => {
    const q = term.trim().toLowerCase();
    return (data ?? []).filter((s) => {
      const matchStatus = status === "todos" || s.status === status;
      const matchTerm = !q || s.full_name.toLowerCase().includes(q) || (s.phone ?? "").includes(q);
      return matchStatus && matchTerm;
    });
  }, [data, term, status]);

  return (
    <AppShell>
      <PageHeader
        title="Alunos"
        description="Todo mundo que treina na Progressive, em um só lugar."
        action={
          <Button asChild>
            <Link to="/matricula-nova">
              <UserPlus className="mr-2 h-4 w-4" />
              Nova matrícula
            </Link>
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Buscar por nome ou telefone"
            className="pl-9"
            maxLength={80}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => setStatus(f.value)}
              className={
                status === f.value
                  ? "rounded-full bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground"
                  : "rounded-full border border-border px-3.5 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted"
              }
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-16 w-full" />
          ))}
        </div>
      ) : filtered.length ? (
        <div className="overflow-hidden rounded-lg border border-border bg-card">
          <ul className="divide-y divide-border">
            {filtered.map((s) => {
              const info = STUDENT_STATUS[s.status];
              const age = ageFrom(s.birth_date);
              return (
                <li key={s.id}>
                  <Link
                    to="/alunos/$id"
                    params={{ id: s.id }}
                    className="flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/60"
                  >
                    {s.photo_url ? (
                      <img src={s.photo_url} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-full border border-border object-cover" />
                    ) : (
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-sm font-semibold text-muted-foreground" aria-hidden>
                        {initials(s.full_name)}
                      </span>
                    )}
                    <span
                      className="h-9 w-2 shrink-0 rounded-full border border-border"
                      style={{ background: BELT_SWATCH[s.belt] }}
                      aria-hidden
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{s.full_name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {beltLabel(s.belt, s.degree)}
                        {age !== null && ` · ${age} anos`}
                        {s.is_minor && " · menor"}
                        {s.phone && ` · ${maskPhone(s.phone)}`}
                      </p>
                    </div>
                    <StatusPill tone={info.tone}>{info.label}</StatusPill>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <EmptyState
          title="Nenhum aluno encontrado"
          description="Ajuste a busca ou cadastre uma nova matrícula."
        />
      )}
    </AppShell>
  );
}
