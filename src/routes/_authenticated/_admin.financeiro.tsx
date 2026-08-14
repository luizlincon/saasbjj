import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { CHARGE_STATUS, type ChargeStatus } from "@/lib/checkmat";
import { dateBR, money, toISODate } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { ExternalLink, Banknote } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useServerFn } from "@tanstack/react-start";
import { receivePaymentManually } from "@/services/admin-payments.functions";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

export const Route = createFileRoute("/_authenticated/_admin/financeiro")({
  head: () => ({
    meta: [
      { title: "Financeiro — Progressive BJJ" },
      { name: "description", content: "Cobranças, recebimentos e fluxo financeiro da academia." },
      { property: "og:title", content: "Financeiro — Progressive BJJ" },
      { property: "og:description", content: "Cobranças, recebimentos e fluxo financeiro." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FinanceiroPage,
});

const FILTERS: { value: ChargeStatus | "todos"; label: string }[] = [
  { value: "todos", label: "Todas" },
  { value: "pendente", label: "Em aberto" },
  { value: "vencido", label: "Vencidas" },
  { value: "pago", label: "Pagas" },
];

function FinanceiroPage() {
  const [status, setStatus] = useState<ChargeStatus | "todos">("todos");
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [selectedCharge, setSelectedCharge] = useState<any>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<string>("dinheiro");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const queryClient = useQueryClient();
  const receivePayment = useServerFn(receivePaymentManually);

  const handleReceiveManual = async () => {
    if (!selectedCharge) return;
    setIsSubmitting(true);
    try {
      await receivePayment({
        data: {
          chargeId: selectedCharge.id,
          paymentMethod: paymentMethod as any,
        }
      });
      toast.success("Recebimento registrado com sucesso! O sistema atualizará o status em instantes.");
      setIsModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["charges"] });
    } catch (err: any) {
      toast.error(err.message || "Erro ao registrar recebimento.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const { data, isLoading } = useQuery({
    queryKey: ["charges", month, status],
    queryFn: async () => {
      const [y, m] = month.split("-").map(Number);
      const start = toISODate(new Date(y!, m! - 1, 1));
      const end = toISODate(new Date(y!, m!, 0));
      let query = supabase
        .from("charges")
        .select("id, amount, due_date, paid_at, status, description, invoice_url, asaas_payment_id, students(id, full_name)")
        .gte("due_date", start)
        .lte("due_date", end)
        .order("due_date");
      if (status !== "todos") query = query.eq("status", status);
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const total = (data ?? []).reduce((s, c) => s + Number(c.amount), 0);
  const paid = (data ?? []).filter((c) => c.status === "pago").reduce((s, c) => s + Number(c.amount), 0);

  return (
    <AppShell>
      <PageHeader
        title="Financeiro"
        description="Mensalidades, taxas e recebimentos do período."
        action={
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
          />
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-3">
        <SummaryCard label="Previsto" value={money(total)} />
        <SummaryCard label="Recebido" value={money(paid)} tone="success" />
        <SummaryCard label="Em aberto" value={money(total - paid)} tone="danger" />
      </div>

      <div className="mb-4 flex flex-wrap gap-1.5">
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

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : data?.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {data.map((c) => {
            const st = CHARGE_STATUS[c.status];
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.students?.full_name}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.description ?? "Mensalidade"} · vence {dateBR(c.due_date)}
                  </p>
                </div>
                <span className="num text-sm">{money(c.amount)}</span>
                <StatusPill tone={st.tone}>{st.label}</StatusPill>
                
                <div className="flex gap-1">
                  {(c.status === "pendente" || c.status === "vencido") && c.asaas_payment_id && (
                    <Button
                      size="icon"
                      variant="ghost"
                      title="Receber Manualmente"
                      onClick={() => {
                        setSelectedCharge(c);
                        setIsModalOpen(true);
                      }}
                    >
                      <Banknote className="h-4 w-4" />
                    </Button>
                  )}

                  {c.invoice_url && (
                    <Button size="icon" variant="ghost" asChild title="Ver Fatura">
                      <a href={c.invoice_url} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-4 w-4" />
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
          title="Nenhuma cobrança no período"
          description="As cobranças aparecem aqui assim que forem geradas para o mês selecionado."
        />
      )}

      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Confirmar Recebimento Manual</DialogTitle>
            <DialogDescription>
              Você está confirmando que este pagamento foi recebido presencialmente. A cobrança será registrada como recebida no ASAAS.
            </DialogDescription>
          </DialogHeader>
          
          {selectedCharge && (
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <span className="text-right text-sm font-medium text-muted-foreground">Aluno:</span>
                <span className="col-span-3 text-sm">{selectedCharge.students?.full_name}</span>
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <span className="text-right text-sm font-medium text-muted-foreground">Valor:</span>
                <span className="col-span-3 text-sm font-semibold">{money(selectedCharge.amount)}</span>
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <span className="text-right text-sm font-medium text-muted-foreground">Vencimento:</span>
                <span className="col-span-3 text-sm">{dateBR(selectedCharge.due_date)}</span>
              </div>
              <div className="grid grid-cols-4 items-center gap-4">
                <span className="text-right text-sm font-medium text-muted-foreground">Forma:</span>
                <div className="col-span-3">
                  <Select value={paymentMethod} onValueChange={setPaymentMethod}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione a forma" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="dinheiro">Dinheiro</SelectItem>
                      <SelectItem value="debito">Cartão de Débito</SelectItem>
                      <SelectItem value="transferencia">Transferência Bancária</SelectItem>
                      <SelectItem value="pix">PIX Externo</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsModalOpen(false)} disabled={isSubmitting}>
              Cancelar
            </Button>
            <Button onClick={handleReceiveManual} disabled={isSubmitting}>
              {isSubmitting ? "Processando..." : "Confirmar Recebimento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}

function SummaryCard({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: string;
  tone?: "default" | "success" | "danger";
}) {
  const cls = tone === "success" ? "text-success" : tone === "danger" ? "text-primary" : "text-foreground";
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <p className="eyebrow text-muted-foreground">{label}</p>
      <p className={`num mt-2 text-2xl ${cls}`}>{value}</p>
    </div>
  );
}
