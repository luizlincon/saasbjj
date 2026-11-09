import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { CHARGE_STATUS } from "@/lib/checkmat";
import { dateBR, money } from "@/lib/format";
import { agruparPorAluno, ROTULO_TIPO, type RelacaoDependente } from "@/lib/cobrancas-por-aluno";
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
        .select("id, amount, due_date, status, description, invoice_url, pix_qr_code, pix_copy_paste, student_id, students(id, full_name, is_minor)")
        .in("status", ["pendente", "vencido"])
        .order("due_date");
      if (error) throw error;
      // Vínculo de cada dependente com o titular (filho(a) ou cônjuge), para rotular cada bloco.
      const { data: vinculos } = await supabase.from("guardian_students").select("student_id, relationship");
      const relacoes = new Map<string, RelacaoDependente>();
      for (const v of vinculos ?? []) {
        if (v.relationship === "conjuge" || v.relationship === "filho(a)") relacoes.set(String(v.student_id), v.relationship);
      }
      return { cobrancas: data ?? [], relacoes };
    },
  });

  const grupos = data ? agruparPorAluno(data.cobrancas, data.relacoes) : [];

  return (
    <AppShell>
      <PageHeader
        title="Regularização"
        description="Suas cobranças em aberto e o link de pagamento de cada uma. Cada aluno tem o próprio PIX: o do titular e o dos dependentes são separados."
      />
      {isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : grupos.length ? (
        <div className="space-y-6">
          {grupos.map((g) => (
            <section key={g.studentId} id={`aluno-${g.studentId}`} aria-labelledby={`titulo-${g.studentId}`} className="scroll-mt-24 overflow-hidden rounded-lg border border-border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/30 px-5 py-3">
                <div className="flex items-center gap-3">
                  <h2 id={`titulo-${g.studentId}`} className="font-display text-lg">
                    {g.nome}
                  </h2>
                  <StatusPill tone={g.tipo === "kids" ? "gold" : "muted"}>{ROTULO_TIPO[g.tipo]}</StatusPill>
                </div>
                <p className="text-sm text-muted-foreground">
                  {g.cobrancas.length} em aberto · <span className="num font-semibold text-foreground">{money(g.total)}</span>
                </p>
              </header>
              <ul className="divide-y divide-border">
                {g.cobrancas.map((c) => {
                  const st = CHARGE_STATUS[c.status as keyof typeof CHARGE_STATUS];
                  return (
                    <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-4">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{c.description ?? "Mensalidade"}</p>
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
                              toast.success(`PIX de ${g.nome.split(" ")[0]} copiado!`);
                            }}
                            title={`Copiar PIX de ${g.nome}`}
                            aria-label={`Copiar PIX de ${g.nome}`}
                          >
                            <Copy className="h-4 w-4" />
                          </Button>
                        )}
                        {c.pix_qr_code && (
                          <Button size="sm" variant="outline" asChild title={`Ver QR Code de ${g.nome}`}>
                            <a href={`data:image/png;base64,${c.pix_qr_code}`} target="_blank" rel="noreferrer" aria-label={`Ver QR Code de ${g.nome}`}>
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
            </section>
          ))}
        </div>
      ) : (
        <EmptyState title="Tudo em dia" description="Você não tem nenhuma cobrança em aberto. Bom treino!" />
      )}
    </AppShell>
  );
}
