import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { money } from "@/lib/format";
import { calcularDesistencia } from "@/lib/consorcio/regras";
import { desistirDaCotaFn } from "@/services/consorcio/financeiro.functions";

export interface CotaParaDesistir {
  id: string;
  quota_number: number;
  joined_at: string;
  group_id: string;
  studentName: string;
}

/** Mostra a conta da desistência (o que fica e o que volta) ANTES de confirmar. */
export function DesistenciaDialog({ cota, onFechar }: { cota: CotaParaDesistir | null; onFechar: () => void }) {
  const qc = useQueryClient();
  const desistir = useServerFn(desistirDaCotaFn);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["consorcio-desistencia", cota?.id],
    enabled: !!cota,
    queryFn: async () => {
      const [{ data: g }, { data: p }] = await Promise.all([
        supabase.from("consortium_groups").select("cancel_free_days, cancel_retention_pct").eq("id", cota!.group_id).single(),
        supabase.from("consortium_installments").select("status, amount, paid_amount").eq("member_id", cota!.id),
      ]);
      const lista = (p ?? []) as { status: string; amount: number; paid_amount: number | null }[];
      const pago = lista.filter((x) => x.status === "pago").reduce((t, x) => t + Math.round(Number(x.paid_amount ?? x.amount) * 100), 0) / 100;
      const abertas = lista.filter((x) => x.status === "pendente" || x.status === "vencido").length;
      return { g, pago, abertas };
    },
  });

  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const conta =
    cota && data?.g
      ? calcularDesistencia({
          pago: data.pago,
          adesao: cota.joined_at,
          hoje,
          diasSemCusto: Number(data.g.cancel_free_days),
          retencaoPct: Number(data.g.cancel_retention_pct),
        })
      : null;

  const confirmar = async () => {
    if (!cota) return;
    setEnviando(true);
    try {
      const r = await desistir({ data: { memberId: cota.id, nota: nota.trim() || null } });
      toast.success(
        r.devolver > 0 ? `Desistência registrada. Devolver ${money(r.devolver)} ao participante.` : "Desistência registrada.",
      );
      for (const k of ["consorcio-participantes", "consorcio-financeiro", "consorcio-grupos"]) void qc.invalidateQueries({ queryKey: [k] });
      setNota("");
      onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível registrar a desistência.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={!!cota} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Registrar desistência</DialogTitle>
          <DialogDescription>
            Cota {cota?.quota_number} · {cota?.studentName}. As parcelas que ainda não foram pagas são canceladas e a cota é liberada. Os
            demais participantes não mudam.
          </DialogDescription>
        </DialogHeader>

        {isLoading || !conta ? (
          <Loader2 className="mx-auto h-5 w-5 animate-spin" />
        ) : (
          <dl className="grid gap-2 rounded-lg border border-border bg-muted/20 p-4 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">Total já pago</dt><dd className="num font-semibold">{money(conta.pago)}</dd></div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{conta.semCusto ? "Dentro do prazo de arrependimento" : "Retido pelo grupo"}</dt>
              <dd className="num font-semibold">{conta.semCusto ? "sem retenção" : money(conta.retido)}</dd>
            </div>
            <div className="flex justify-between border-t border-border pt-2">
              <dt className="font-semibold">Devolver ao participante</dt>
              <dd className="num text-lg font-bold text-primary">{money(conta.devolver)}</dd>
            </div>
            <p className="text-xs text-muted-foreground">{data?.abertas ?? 0} parcela(s) em aberto serão canceladas (inclusive a cobrança no PIX).</p>
          </dl>
        )}

        <label className="grid gap-1.5 text-sm">
          <span className="font-medium">Observação (opcional)</span>
          <Textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} maxLength={300} />
        </label>

        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Voltar</Button>
          <Button variant="destructive" onClick={confirmar} disabled={enviando || !conta}>
            {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Confirmar desistência
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
