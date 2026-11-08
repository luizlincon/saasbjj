import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";
import { money } from "@/lib/format";
import type { ItemReajuste, ModoReajuste, PedidoReajuste } from "@/lib/reajuste";
import { aplicarReajusteFn, preverReajusteFn } from "@/services/reajuste.functions";

const CICLOS: BillingCycle[] = ["mensal", "semestral", "anual"];

interface PlanoLeve {
  id: string;
  name: string;
}

/** Reajuste de preços em massa: escolhe o que mudar, vê quantos alunos serão afetados e só então confirma. */
export function ReajusteDialog({
  aberto,
  onFechar,
  planos,
}: {
  aberto: boolean;
  onFechar: () => void;
  planos: PlanoLeve[];
}) {
  const qc = useQueryClient();
  const prever = useServerFn(preverReajusteFn);
  const aplicar = useServerFn(aplicarReajusteFn);
  const [planoId, setPlanoId] = useState<string>("todos");
  const [ciclos, setCiclos] = useState<BillingCycle[]>(["mensal", "semestral", "anual"]);
  const [modo, setModo] = useState<ModoReajuste>("somar");
  const [quantia, setQuantia] = useState("10");
  const [ocupado, setOcupado] = useState(false);
  const [previa, setPrevia] = useState<{ itens: ItemReajuste[]; ignorados: string[]; totalAlunos: number } | null>(null);

  useEffect(() => {
    if (!aberto) setPrevia(null);
  }, [aberto]);

  const numero = Number(quantia.trim().replace(",", "."));
  const pedido = (): PedidoReajuste => ({
    planIds: planoId === "todos" ? null : [planoId],
    ciclos,
    modo,
    quantia: numero,
  });
  const valido = quantia.trim() !== "" && Number.isFinite(numero) && ciclos.length > 0;

  const calcular = async () => {
    setOcupado(true);
    try {
      setPrevia(await prever({ data: pedido() }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível calcular.");
    } finally {
      setOcupado(false);
    }
  };

  const confirmar = async (aplicarAosAlunos: boolean) => {
    setOcupado(true);
    try {
      const r = await aplicar({ data: { pedido: pedido(), aplicarAosAlunos } });
      toast.success(
        aplicarAosAlunos
          ? `${r.planos} preço(s) atualizado(s) e ${r.alunos} aluno(s) reajustado(s). Vale a partir da próxima mensalidade.`
          : `${r.planos} preço(s) atualizado(s). Só valem para novas matrículas.`,
      );
      void qc.invalidateQueries({ queryKey: ["plans-admin"] });
      onFechar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível aplicar.");
    } finally {
      setOcupado(false);
    }
  };

  const rotuloQuantia = modo === "percentual" ? "Percentual (%)" : modo === "definir" ? "Novo valor mensal (R$)" : "Valor a somar (R$)";

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Reajustar valores</DialogTitle>
          <DialogDescription>
            Mude o preço de vários planos de uma vez. Antes de gravar, você vê quantos alunos serão afetados e confirma.
          </DialogDescription>
        </DialogHeader>

        {!previa ? (
          <div className="grid gap-4 text-sm">
            <label className="grid gap-1.5">
              <span className="font-medium">Plano</span>
              <select
                className="h-10 rounded-md border border-border bg-background px-3"
                value={planoId}
                onChange={(e) => setPlanoId(e.target.value)}
              >
                <option value="todos">Todos os planos</option>
                {planos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="grid gap-1.5">
              <legend className="mb-1 font-medium">Ciclos</legend>
              <div className="flex flex-wrap gap-4">
                {CICLOS.map((c) => (
                  <label key={c} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={ciclos.includes(c)}
                      onChange={(e) => setCiclos(e.target.checked ? [...ciclos, c] : ciclos.filter((x) => x !== c))}
                    />
                    {CYCLE_LABEL[c]}
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1.5">
                <span className="font-medium">Tipo de reajuste</span>
                <select
                  className="h-10 rounded-md border border-border bg-background px-3"
                  value={modo}
                  onChange={(e) => setModo(e.target.value as ModoReajuste)}
                >
                  <option value="somar">Somar um valor (R$)</option>
                  <option value="percentual">Aumentar em %</option>
                  <option value="definir">Definir novo valor</option>
                </select>
              </label>
              <label className="grid gap-1.5">
                <span className="font-medium">{rotuloQuantia}</span>
                <Input inputMode="decimal" value={quantia} onChange={(e) => setQuantia(e.target.value)} />
              </label>
            </div>
            <p className="text-xs text-muted-foreground">
              Para dar desconto, use um valor negativo (ex.: -10). O valor é sempre por mês.
            </p>
          </div>
        ) : (
          <div className="grid gap-4 text-sm">
            {previa.itens.length === 0 ? (
              <p className="rounded-md bg-muted p-3">Nenhum preço mudaria com esses dados.</p>
            ) : (
              <>
                <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
                  {previa.itens.map((i) => (
                    <li key={i.priceId} className="flex items-center justify-between gap-3 px-3 py-2">
                      <span>
                        <strong>{i.planName}</strong> · {CYCLE_LABEL[i.cycle]}
                        <span className="block text-xs text-muted-foreground">
                          {i.alunos} {i.alunos === 1 ? "aluno" : "alunos"}
                        </span>
                      </span>
                      <span className="num whitespace-nowrap">
                        {money(i.de)} → <strong>{money(i.para)}</strong>
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="rounded-md border border-border bg-background p-3">
                  {previa.totalAlunos === 1 ? "Existe" : "Existem"} <strong>{previa.totalAlunos}</strong>{" "}
                  {previa.totalAlunos === 1 ? "aluno" : "alunos"} nesses planos. Deseja alterar o valor{" "}
                  {previa.totalAlunos === 1 ? "dele" : "deles"} também? A mudança vale a partir da <strong>próxima mensalidade</strong>;
                  as que já foram geradas não mudam.
                </p>
              </>
            )}
            {previa.ignorados.length > 0 && (
              <p className="text-xs text-destructive">Ignorados: {previa.ignorados.join("; ")}.</p>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:justify-between">
          {!previa ? (
            <>
              <Button variant="outline" onClick={onFechar}>
                Cancelar
              </Button>
              <Button onClick={calcular} disabled={!valido || ocupado}>
                {ocupado ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <TrendingUp className="mr-2 h-4 w-4" />}
                Ver o que vai mudar
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={() => setPrevia(null)} disabled={ocupado}>
                Voltar
              </Button>
              {previa.itens.length > 0 && (
                <div className="flex flex-wrap justify-end gap-2">
                  <Button variant="outline" disabled={ocupado} onClick={() => void confirmar(false)}>
                    Só novas matrículas
                  </Button>
                  <Button disabled={ocupado} onClick={() => void confirmar(true)}>
                    {ocupado && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    {previa.totalAlunos === 1 ? "Alterar também o aluno" : `Alterar também os ${previa.totalAlunos} alunos`}
                  </Button>
                </div>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
