import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { CHARGE_STATUS } from "@/lib/checkmat";
import { dateBR, money } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { QrCode, Copy } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/regularizacao")({
  head: () => ({
    meta: [
      { title: "Regularização — Progressive BJJ" },
      { name: "description", content: "Consulte e regularize suas mensalidades em aberto." },
      { property: "og:title", content: "Regularização — Progressive BJJ" },
      { property: "og:description", content: "Consulte e regularize suas mensalidades em aberto." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RegularizacaoPage,
});

function RegularizacaoPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["my-charges"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("charges")
        .select("id, amount, due_date, status, description, invoice_url, pix_qr_code, pix_copy_paste, students(full_name)")
        .in("status", ["pendente", "vencido"])
        .order("due_date");
      if (error) throw error;
      return data;
    },
  });

  return (
    <AppShell>
      <PageHeader
        title="Regularização"
        description="Suas cobranças em aberto e o link de pagamento de cada uma."
      />
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : data?.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {data.map((c) => {
            const st = CHARGE_STATUS[c.status];
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {c.description ?? "Mensalidade"} · {c.students?.full_name}
                  </p>
                  <p className="text-xs text-muted-foreground">Vence em {dateBR(c.due_date)}</p>
                </div>
                <span className="num text-sm">{money(c.amount)}</span>
                <StatusPill tone={st.tone}>{st.label}</StatusPill>
                <div className="flex gap-2">
                  {c.pix_copy_paste && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        navigator.clipboard.writeText(c.pix_copy_paste!);
                        toast.success("PIX Copiado!");
                      }}
                      title="Copiar PIX"
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                  )}
                  {c.pix_qr_code && (
                    <Button
                      size="sm"
                      variant="outline"
                      asChild
                      title="Ver QR Code"
                    >
                      <a href={`data:image/png;base64,${c.pix_qr_code}`} target="_blank" rel="noreferrer">
                        <QrCode className="h-4 w-4" />
                      </a>
                    </Button>
                  )}
                  {c.invoice_url && (
                    <Button size="sm" asChild>
                      <a href={c.invoice_url} target="_blank" rel="noreferrer">
                        Pagar
                      </a>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          title="Tudo em dia"
          description="Você não tem nenhuma cobrança em aberto. Bom treino!"
        />
      )}
    </AppShell>
  );
}
