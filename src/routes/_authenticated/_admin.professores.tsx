import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { beltLabel, BELT_SWATCH } from "@/lib/checkmat";
import { maskPhone } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/_admin/professores")({
  head: () => ({
    meta: [
      { title: "Professores — Progressive BJJ" },
      { name: "description", content: "Equipe de professores da academia." },
      { property: "og:title", content: "Professores — Progressive BJJ" },
      { property: "og:description", content: "Equipe de professores da academia." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ProfessoresPage,
});

function ProfessoresPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["teachers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("teachers")
        .select("id, full_name, email, phone, belt, active, classes(id, name)")
        .order("full_name");
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <PageHeader title="Professores" description="Quem conduz os treinos da Progressive." />
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((t) => (
            <article key={t.id} className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-3">
                <span
                  className="h-9 w-2 rounded-full border border-border"
                  style={{ backgroundColor: t.belt ? BELT_SWATCH[t.belt] : "transparent" }}
                  aria-hidden
                />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{t.full_name}</p>
                  <p className="text-xs text-muted-foreground">{beltLabel(t.belt)}</p>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">
                {t.phone ? maskPhone(t.phone) : "Sem telefone"} · {t.classes.length} turma(s)
              </p>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState title="Nenhum professor cadastrado" />
      )}
    </AppShell>
  );
}
