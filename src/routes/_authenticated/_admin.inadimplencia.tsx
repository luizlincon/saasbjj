import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { dateBR, money, daysBetween } from "@/lib/format";
import { lateBreakdown } from "@/lib/billing";
import { renderTemplate, whatsappLink } from "@/lib/whatsapp";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { MessageCircle } from "lucide-react";
import { Link } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/_admin/inadimplencia")({
  head: () => ({
    meta: [
      { title: "Inadimplência — Progressive BJJ" },
      { name: "description", content: "Régua de cobrança e contato com alunos em atraso." },
      { property: "og:title", content: "Inadimplência — Progressive BJJ" },
      { property: "og:description", content: "Régua de cobrança e contato com alunos em atraso." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: InadimplenciaPage,
});

const LATE_FEE_PERCENT = 2;
const DAILY_INTEREST_PERCENT = 0.033;

function InadimplenciaPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["inadimplencia"],
    queryFn: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const { data: charges, error } = await supabase
        .from("charges")
        .select("id, amount, due_date, status, students(id, full_name, phone)")
        .in("status", ["pendente", "vencido"])
        .lt("due_date", today)
        .order("due_date");
      if (error) throw error;

      const { data: templates } = await supabase
        .from("whatsapp_templates")
        .select("key, body")
        .eq("active", true);

      return { charges: charges ?? [], templates: templates ?? [] };
    },
  });

  const template =
    data?.templates.find((t) => t.key === "cobranca_atraso")?.body ??
    "Olá {{nome}}! Identificamos a mensalidade de {{valor}} com vencimento em {{vencimento}} em aberto. Podemos te ajudar a regularizar?";

  return (
    <AppShell>
      <PageHeader
        title="Inadimplência"
        description="Contato rápido e humano com quem está em atraso."
      />

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : data?.charges.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {data.charges.map((c) => {
            const calc = lateBreakdown(
              Number(c.amount),
              c.due_date,
              LATE_FEE_PERCENT,
              DAILY_INTEREST_PERCENT,
            );
            const first = (c.students?.full_name ?? "").split(" ")[0] ?? "";
            const message = renderTemplate(template, {
              nome: first,
              valor: money(calc.total),
              vencimento: dateBR(c.due_date),
            });
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <Link
                    to="/alunos/$id"
                    params={{ id: c.students?.id ?? "" }}
                    className="truncate text-sm font-medium hover:text-primary"
                  >
                    {c.students?.full_name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    Venceu em {dateBR(c.due_date)} · {daysBetween(c.due_date)} dias em atraso
                  </p>
                </div>
                <div className="text-right">
                  <p className="num text-sm text-primary">{money(calc.total)}</p>
                  <p className="text-[11px] text-muted-foreground">
                    original {money(calc.original)} + encargos
                  </p>
                </div>
                {c.students?.phone && (
                  <Button size="sm" variant="outline" asChild>
                    <a href={whatsappLink(c.students.phone, message)} target="_blank" rel="noreferrer">
                      <MessageCircle className="mr-2 h-4 w-4" /> Cobrar
                    </a>
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title="Ninguém em atraso"
          description="Todas as mensalidades do período estão regularizadas."
        />
      )}
    </AppShell>
  );
}
