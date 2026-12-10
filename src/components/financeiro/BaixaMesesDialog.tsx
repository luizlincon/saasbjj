import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { brtParts } from "@/lib/brt";
import { dateBR, money } from "@/lib/format";
import { MESES_MAXIMO } from "@/lib/baixa-antecipada";
import { baixarMesesFn, previaBaixaMesesFn } from "@/services/baixa-antecipada.functions";

export interface AlvoDaBaixaDeMeses {
  enrollmentId: string;
  plano: string | null;
}

const FORMAS = [
  { value: "cartao_credito", label: "Cartão de crédito" },
  { value: "pix", label: "PIX (recebido direto)" },
  { value: "dinheiro", label: "Dinheiro" },
  { value: "debito", label: "Cartão de débito" },
  { value: "transferencia", label: "Transferência bancária" },
] as const;

/**
 * Dar baixa em VÁRIOS meses de uma vez (o aluno pagou 6 ou 12 meses adiantado fora do Asaas). A lista de meses vem do servidor e é
 * mostrada ANTES de confirmar; o servidor só grava se a lista continuar igual. Nada é cobrado nem enviado ao aluno.
 */
export function BaixaMesesDialog({ alvo, onFechar, onFeito }: { alvo: AlvoDaBaixaDeMeses | null; onFechar: () => void; onFeito: () => void }) {
  const previa = useServerFn(previaBaixaMesesFn);
  const baixar = useServerFn(baixarMesesFn);
  const hoje = brtParts(new Date()).todayISO;
  const [meses, setMeses] = useState(6);
  const [forma, setForma] = useState<string>("cartao_credito");
  const [pagoEm, setPagoEm] = useState(hoje);

  useEffect(() => {
    if (alvo) {
      setMeses(6);
      setForma("cartao_credito");
      setPagoEm(hoje);
    }
  }, [alvo, hoje]);

  const lista = useQuery({
    queryKey: ["baixa-meses-previa", alvo?.enrollmentId, meses],
    queryFn: () => previa({ data: { enrollmentId: alvo!.enrollmentId, meses } }),
    enabled: !!alvo && Number.isInteger(meses) && meses >= 1 && meses <= MESES_MAXIMO,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });

  const confirmar = useMutation({
    mutationFn: () => baixar({ data: { enrollmentId: alvo!.enrollmentId, meses, forma: forma as never, pagoEm: pagoEm || hoje, assinatura: lista.data!.assinatura } }),
    onSuccess: (r) => {
      const feitos = r.encerradas + r.registradas;
      const texto = `${feitos} ${feitos === 1 ? "mês baixado" : "meses baixados"}${r.jaPagas ? ` (${r.jaPagas} já estavam pagos)` : ""}.`;
      if (r.falhas.length) {
        toast.error(`${texto} ATENÇÃO: ${r.falhas.length} não foram baixados (${r.falhas.slice(0, 3).map((f) => `${dateBR(f.dueDate)}: ${f.erro}`).join(" · ")}). Abra a tela de novo para terminar o que faltou.`, { duration: 20000 });
      } else {
        toast.success(texto);
      }
      onFechar();
      onFeito();
    },
    onError: (e: Error) => toast.error(e.message, { duration: 12000 }),
  });

  const erro = lista.error instanceof Error ? lista.error.message : null;
  const pronto = !!lista.data && !erro && !lista.isFetching;

  return (
    <Dialog open={!!alvo} onOpenChange={(aberto) => !aberto && !confirmar.isPending && onFechar()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Dar baixa em vários meses</DialogTitle>
          <DialogDescription>
            Use quando o aluno pagou adiantado FORA do Asaas (ex.: 6 ou 12 meses no cartão). Os meses são marcados como pagos e a mãe/pai
            não recebe cobrança nem aviso deles. Quando o ciclo acabar, a cobrança volta ao normal, pelo Asaas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 py-1 text-sm">
          <div className="grid grid-cols-[110px_1fr] items-center gap-3">
            <span className="text-muted-foreground">Quantos meses</span>
            <div className="flex flex-wrap items-center gap-2">
              {[6, 12].map((n) => (
                <Button key={n} type="button" size="sm" variant={meses === n ? "default" : "outline"} onClick={() => setMeses(n)} disabled={confirmar.isPending}>
                  {n} meses
                </Button>
              ))}
              <Input
                type="number"
                min={1}
                max={MESES_MAXIMO}
                className="h-9 w-20"
                value={Number.isFinite(meses) ? meses : ""}
                onChange={(e) => setMeses(e.target.value === "" ? Number.NaN : Number(e.target.value))}
                disabled={confirmar.isPending}
              />
            </div>
          </div>
          <div className="grid grid-cols-[110px_1fr] items-center gap-3">
            <span className="text-muted-foreground">Forma</span>
            <Select value={forma} onValueChange={setForma}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FORMAS.map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-[110px_1fr] items-center gap-3">
            <span className="text-muted-foreground">Recebido em</span>
            <Input type="date" value={pagoEm} max={hoje} onChange={(e) => setPagoEm(e.target.value)} />
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3">
            {lista.isFetching && (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Conferindo os meses...
              </p>
            )}
            {erro && !lista.isFetching && <p className="text-destructive">{erro}</p>}
            {pronto && lista.data && (
              <>
                <p className="mb-2 font-medium">
                  {lista.data.alvos.length} {lista.data.alvos.length === 1 ? "mês" : "meses"} · {lista.data.plano} · {money(lista.data.total)}
                </p>
                <ul className="max-h-48 space-y-1 overflow-y-auto">
                  {lista.data.alvos.map((a) => (
                    <li key={a.dueDate} className="flex items-center justify-between gap-3">
                      <span>{dateBR(a.dueDate)}</span>
                      <span className="text-xs text-muted-foreground">{a.chargeId ? "cobrança em aberto: será encerrada" : "ainda não existe: será registrado"}</span>
                      <span className="num">{money(a.amount)}</span>
                    </li>
                  ))}
                </ul>
                {lista.data.cortadosPeloFim > 0 && (
                  <p className="mt-2 text-xs text-amber-600">A matrícula termina antes: {lista.data.cortadosPeloFim} mês(es) ficaram de fora.</p>
                )}
                <p className="mt-2 text-xs text-muted-foreground">Os valores são os da mensalidade da matrícula; o caixa passa a mostrar esse total como recebido.</p>
              </>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={confirmar.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => confirmar.mutate()} disabled={!pronto || confirmar.isPending}>
            {confirmar.isPending ? "Registrando..." : pronto && lista.data ? `Dar baixa em ${lista.data.alvos.length} ${lista.data.alvos.length === 1 ? "mês" : "meses"}` : "Dar baixa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
