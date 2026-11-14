import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dateBR, money } from "@/lib/format";
import { cancelarCobrancasFn } from "@/services/matricula-trava.functions";

export interface CobrancaParaCancelar {
  id: string;
  amount: number | string;
  due_date: string;
  description?: string | null;
  enrollment_id?: string | null;
}

/**
 * Cancelar mensalidade em aberto: sai do Asaas e deixa de contar no caixa. Pode valer só para esta cobrança ou para ela e todas
 * as seguintes ainda em aberto. Não impede o sistema de gerar mensalidades novas: para isso, travar a matrícula.
 */
export function CancelarCobrancaDialog({ cobranca, onFechar, onFeito }: { cobranca: CobrancaParaCancelar | null; onFechar: () => void; onFeito: () => void }) {
  const cancelar = useServerFn(cancelarCobrancasFn);
  const [seguintes, setSeguintes] = useState(false);
  const [motivo, setMotivo] = useState("");

  const fechar = () => {
    setSeguintes(false);
    setMotivo("");
    onFechar();
  };

  const confirmar = useMutation({
    mutationFn: () => cancelar({ data: { chargeId: cobranca!.id, ateAsSeguintes: seguintes, motivo: motivo.trim() || null } }),
    onSuccess: (r) => {
      if (r.falhas.length) toast.error(`${r.canceladas} cancelada(s), mas o Asaas recusou uma: ${r.falhas[0]}`);
      else toast.success(`${r.canceladas} cobrança(s) cancelada(s) no Asaas e fora do caixa (${money(r.valor)}).`);
      fechar();
      onFeito();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={!!cobranca} onOpenChange={(o) => { if (!o && !confirmar.isPending) fechar(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar mensalidade</DialogTitle>
          <DialogDescription>
            {cobranca && `${cobranca.description ?? "Mensalidade"} · vence em ${dateBR(cobranca.due_date)} · ${money(cobranca.amount)}.`} A cobrança é cancelada no
            Asaas (o cliente não consegue mais pagar) e deixa de contar no caixa. Não dá para desfazer.
          </DialogDescription>
        </DialogHeader>
        {cobranca?.enrollment_id && (
          <label className="flex items-start gap-3 text-sm">
            <Checkbox checked={seguintes} onCheckedChange={(v) => setSeguintes(v === true)} className="mt-0.5" />
            <span>Cancelar também todas as mensalidades seguintes que ainda estão em aberto.</span>
          </label>
        )}
        <Input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} maxLength={200} placeholder="Motivo (opcional)" aria-label="Motivo do cancelamento" disabled={confirmar.isPending} />
        <p className="text-xs text-muted-foreground">
          O sistema continua gerando as próximas mensalidades. Para parar de vez, use "Travar matrícula" na aba Matrícula.
        </p>
        <DialogFooter>
          <Button variant="ghost" onClick={fechar} disabled={confirmar.isPending}>Voltar</Button>
          <Button variant="destructive" onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
            {confirmar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Cancelando...</> : "Cancelar mensalidade"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
