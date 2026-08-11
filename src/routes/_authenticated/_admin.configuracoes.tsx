import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Skeleton } from "@/components/ui/skeleton";

export const Route = createFileRoute("/_authenticated/_admin/configuracoes")({
  head: () => ({
    meta: [
      { title: "Configurações — Progressive BJJ" },
      { name: "description", content: "Dados da academia e mensagens automáticas." },
      { property: "og:title", content: "Configurações — Progressive BJJ" },
      { property: "og:description", content: "Dados da academia e mensagens automáticas." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ConfiguracoesPage,
});

function ConfiguracoesPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["academy-settings"],
    queryFn: async () => {
      const [settings, templates] = await Promise.all([
        supabase.from("academy_settings").select("*").maybeSingle(),
        supabase.from("whatsapp_templates").select("id, key, name, body, active").order("name"),
      ]);
      return { settings: settings.data, templates: templates.data ?? [] };
    },
  });

  if (isLoading) {
    return (
      <AppShell>
        <Skeleton className="h-64 w-full" />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <PageHeader title="Configurações" description="Dados da academia e réguas de mensagem." />

      <section className="mb-6 rounded-lg border border-border bg-card p-6">
        <h2 className="text-lg">Academia</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Nome" value={data?.settings?.name ?? "Progressive BJJ"} />
          <Field label="WhatsApp" value={data?.settings?.whatsapp ?? "—"} />
          <Field label="E-mail" value={data?.settings?.email ?? "—"} />
          <Field label="Endereço" value={data?.settings?.address ?? "—"} />
          <Field
            label="Dias de vencimento"
            value={(data?.settings?.due_days ?? []).join(", ") || "—"}
          />
        </dl>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <header className="border-b border-border px-6 py-4">
          <h2 className="text-lg">Mensagens automáticas</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Modelos usados nas réguas de boas-vindas, lembrete e cobrança.
          </p>
        </header>
        <ul className="divide-y divide-border">
          {data?.templates.map((t) => (
            <li key={t.id} className="px-6 py-4">
              <p className="text-sm font-semibold">{t.name}</p>
              <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">{t.body}</p>
            </li>
          ))}
        </ul>
      </section>
    </AppShell>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="eyebrow text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm">{value}</dd>
    </div>
  );
}
