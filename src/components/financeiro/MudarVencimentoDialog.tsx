import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dateBR, hojeISO, money } from "@/lib/format";
import { comODia, type EscopoVencimento } from "@/lib/vencimento";
import { alterarVencimentoFn } from "@/services/matricula-trava.functions";

export interface CobrancaParaVencimento {
  id: string;
  amount: number | string;
  due_date: string;
  description?: string | null;
  enrollment_id?: string | null;
}

/** Último dia do mês da cobrança: a data nova fica sempre dentro do mesmo mês (o sistema não pula nem repete mensalidade). */
function fimDoMes(iso: string): string {
  return comODia(iso, 31);
}

/**
 * Mudar o vencimento de uma mensalidade em aberto. Duas opções: só esta mensalidade ou esta e as seguintes (muda o dia de
 * vencimento da matrícula; as mensalidades já criadas e as próximas passam a vencer no dia novo).
 */
export function MudarVencimentoDialog({ cobranca, onFechar, onFeito }: { cobranca: CobrancaParaVencimento | null; onFechar: () => void; onFeito: () => void }) {
  const mudar = useServerFn(alterarVencimentoFn);
  const [data, setData] = useState("");
  const [escopo, setEscopo] = useState<EscopoVencimento>("so_esta");

  useEffect(() => {
    if (cobranca) {
      setData(cobranca.due_date);
      setEscopo("so_esta");
    }
  }, [cobranca]);

  const fechar = () => onFechar();
  const dia = data ? Number(data.slice(8, 10)) : 0;
  const diaForaDoPadrao = escopo === "esta_e_futuras" && dia > 28;
  const hoje = hojeISO();
  // Do primeiro dia do mês da mensalidade (ou de hoje, se hoje for depois) até o último dia desse mês.
  const primeiroDoMes = cobranca ? `${cobranca.due_date.slice(0, 7)}-01` : undefined;
  const minimo = primeiroDoMes && hoje > primeiroDoMes ? hoje : primeiroDoMes;

  const confirmar = useMutation({
    mutationFn: () => mudar({ data: { chargeId: cobranca!.id, novaData: data, escopo } }),
    onSuccess: (r) => {
      const partes = [`Vencimento alterado para ${dateBR(data)}${r.alteradas > 1 ? ` (e mais ${r.alteradas - 1} mensalidade(s) seguintes)` : ""}.`];
      if (r.novoDia) partes.push(`As próximas passam a vencer todo dia ${r.novoDia}.`);
      if (r.puladas.length) partes.push(`${r.puladas.length} seguinte(s) ficaram como estavam (${r.puladas[0]!.motivo}).`);
      if (r.falhas.length) toast.error(`${partes.join(" ")} Atenção (${r.falhas.length}): ${r.falhas.slice(0, 3).join(" · ")}`);
      else toast.success(partes.join(" "));
      fechar();
      onFeito();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const invalido = !cobranca || !data || data === cobranca.due_date || data < hoje || diaForaDoPadrao;

  return (
    <Dialog open={!!cobranca} onOpenChange={(o) => { if (!o && !confirmar.isPending) fechar(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mudar vencimento</DialogTitle>
          <DialogDescription>
            {cobranca && `${cobranca.description ?? "Mensalidade"} · vence em ${dateBR(cobranca.due_date)} · ${money(cobranca.amount)}.`} A data nova vale também para o PIX
            e a fatura que o cliente já recebeu (o QR Code continua o mesmo).
          </DialogDescription>
        </DialogHeader>

        <label className="block text-sm">
          <span className="mb-1 block font-medium">Novo vencimento</span>
          <Input
            type="date"
            value={data}
            min={minimo}
            max={cobranca ? fimDoMes(cobranca.due_date) : undefined}
            onChange={(ev) => setData(ev.target.value)}
            disabled={confirmar.isPending}
            aria-label="Novo vencimento"
          />
          <span className="mt-1 block text-xs text-muted-foreground">Precisa ficar no mesmo mês da mensalidade e não pode ser uma data que já passou.</span>
        </label>

        {cobranca?.enrollment_id && (
          <fieldset className="space-y-2 text-sm" disabled={confirmar.isPending}>
            <legend className="mb-1 font-medium">Vale para</legend>
            <label className="flex items-start gap-3 rounded-md border border-border p-3">
              <input type="radio" name="escopo-vencimento" className="mt-1" checked={escopo === "so_esta"} onChange={() => setEscopo("so_esta")} />
              <span>
                <span className="block font-medium">Só esta mensalidade</span>
                <span className="block text-xs text-muted-foreground">As seguintes continuam vencendo no dia de sempre.</span>
              </span>
            </label>
            <label className="flex items-start gap-3 rounded-md border border-border p-3">
              <input type="radio" name="escopo-vencimento" className="mt-1" checked={escopo === "esta_e_futuras"} onChange={() => setEscopo("esta_e_futuras")} />
              <span>
                <span className="block font-medium">Esta e todas as seguintes</span>
                <span className="block text-xs text-muted-foreground">
                  O dia de vencimento da matrícula muda{data && !diaForaDoPadrao ? ` para o dia ${dia}` : ""}: as mensalidades já criadas e as próximas passam a vencer nele.
                </span>
              </span>
            </label>
            {diaForaDoPadrao && <p className="text-xs text-destructive">Para valer nas seguintes, escolha um dia entre 1 e 28.</p>}
          </fieldset>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={fechar} disabled={confirmar.isPending}>Voltar</Button>
          <Button onClick={() => confirmar.mutate()} disabled={invalido || confirmar.isPending}>
            {confirmar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Alterando...</> : "Mudar vencimento"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
