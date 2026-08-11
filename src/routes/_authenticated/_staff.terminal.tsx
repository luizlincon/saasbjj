import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ScanFace, ShieldCheck } from "lucide-react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/_staff/terminal")({
  head: () => ({
    meta: [
      { title: "Terminal facial — Progressive BJJ" },
      { name: "description", content: "Check-in por reconhecimento facial na recepção." },
      { property: "og:title", content: "Terminal facial — Progressive BJJ" },
      { property: "og:description", content: "Check-in por reconhecimento facial na recepção." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: TerminalPage,
});

function TerminalPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["facial-overview"],
    queryFn: async () => {
      const [profiles, events] = await Promise.all([
        supabase.from("student_facial_status").select("id, active, consent_given"),
        supabase
          .from("facial_events")
          .select("id, recognized, confidence, device_label, occurred_at, students(full_name)")
          .order("occurred_at", { ascending: false })
          .limit(20),
      ]);
      if (profiles.error) throw profiles.error;
      return { profiles: profiles.data ?? [], events: events.data ?? [] };
    },
  });

  return (
    <AppShell>
      <PageHeader
        title="Terminal facial"
        description="Check-in por reconhecimento facial, com consentimento registrado."
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="eyebrow text-muted-foreground">Perfis cadastrados</p>
          <p className="num mt-2 text-2xl">{data?.profiles.length ?? 0}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="eyebrow text-muted-foreground">Com consentimento</p>
          <p className="num mt-2 text-2xl text-success">
            {data?.profiles.filter((p) => p.consent_given).length ?? 0}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="eyebrow text-muted-foreground">Eventos recentes</p>
          <p className="num mt-2 text-2xl">{data?.events.length ?? 0}</p>
        </div>
      </div>

      <div className="surface-ink mb-6 flex flex-wrap items-center gap-4 rounded-lg p-6">
        <ScanFace className="h-8 w-8 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink-foreground">Terminal de captura</p>
          <p className="mt-1 text-sm text-ink-foreground/70">
            A câmera do terminal roda no dispositivo da recepção. O descritor facial é armazenado de
            forma criptografada e só é usado para registrar presença — nunca para outra finalidade.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-gold/40 bg-gold-soft px-3 py-1 text-xs font-semibold text-gold-foreground">
          <ShieldCheck className="h-3.5 w-3.5" /> LGPD
        </span>
      </div>

      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <section className="rounded-lg border border-border bg-card">
          <header className="border-b border-border px-5 py-4">
            <h2 className="text-lg">Últimos check-ins</h2>
          </header>
          {data?.events.length ? (
            <ul className="divide-y divide-border">
              {data.events.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                  <span className="truncate">{e.students?.full_name ?? "Não identificado"}</span>
                  <span className="text-xs text-muted-foreground">
                    {new Date(e.occurred_at).toLocaleString("pt-BR")}
                    {e.confidence != null && ` · ${Number(e.confidence).toFixed(0)}%`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-muted-foreground">
              Nenhum check-in registrado pelo terminal ainda.
            </p>
          )}
        </section>
      )}
    </AppShell>
  );
}
