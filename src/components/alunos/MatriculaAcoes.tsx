import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarPlus, Lock, RotateCcw, Unlock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { brtParts } from "@/lib/brt";
import { dateBR } from "@/lib/format";
import { diasTravada } from "@/services/matricula-trava-dias";
import {
  anteciparMensalidadeFn,
  destravarMatriculaFn,
  reativarMatriculaFn,
  travarMatriculaFn,
} from "@/services/matricula-trava.functions";

export interface TravaAberta {
  travada_em: string;
  motivo: string | null;
}

/** Botões da matrícula (só administração): antecipar a próxima parcela, TRAVAR e destravar. */
export function MatriculaAcoes({
  enrollmentId,
  status,
  trava,
}: {
  enrollmentId: string;
  status: string;
  trava: TravaAberta | null;
}) {
  const qc = useQueryClient();
  const travarFn = useServerFn(travarMatriculaFn);
  const destravarFn = useServerFn(destravarMatriculaFn);
  const anteciparFn = useServerFn(anteciparMensalidadeFn);
  const reativarFn = useServerFn(reativarMatriculaFn);
  const [aberto, setAberto] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [vencidas, setVencidas] = useState<"liquidar" | "manter">("manter");
  const [ocupado, setOcupado] = useState(false);

  const rodar = async (acao: () => Promise<unknown>, ok: string) => {
    setOcupado(true);
    try {
      await acao();
      toast.success(ok);
      void qc.invalidateQueries({ queryKey: ["student"] });
      setAberto(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupado(false);
    }
  };

  if (status === "suspensa" && trava) {
    const hoje = brtParts(new Date()).todayISO;
    const desde = brtParts(new Date(trava.travada_em)).todayISO;
    const dias = diasTravada(desde, hoje);
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-warning/40 bg-warning/10 px-4 py-3">
        <Lock className="h-4 w-4 text-warning" />
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">
            Matrícula travada há {dias} {dias === 1 ? "dia" : "dias"}
          </p>
          <p className="text-xs text-muted-foreground">
            Desde {dateBR(desde)}
            {trava.motivo ? ` · ${trava.motivo}` : ""}. Sem cobranças novas enquanto estiver travada.
          </p>
        </div>
        <Button
          size="sm"
          disabled={ocupado}
          onClick={() =>
            rodar(
              () => destravarFn({ data: { enrollmentId } }),
              "Matrícula destravada. A cobrança volta no próximo vencimento.",
            )
          }
        >
          <Unlock className="mr-1.5 h-3.5 w-3.5" /> Destravar
        </Button>
      </div>
    );
  }

  if (status === "cancelada" || status === "encerrada") {
    return (
      <div className="mt-4 flex flex-wrap items-center gap-3 rounded-md border border-border bg-muted/20 px-4 py-3">
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">Matrícula cancelada</p>
          <p className="text-xs text-muted-foreground">
            Reativar volta o aluno para ativo e cobra a partir do próximo vencimento. As mensalidades canceladas não voltam, e o PIX Automático ou cartão, se
            havia, precisam ser religados.
          </p>
        </div>
        <Button
          size="sm"
          disabled={ocupado}
          onClick={() =>
            rodar(async () => {
              const r = await reativarFn({ data: { enrollmentId } });
              toast.info(r.proximoVencimento ? `Próxima cobrança: ${dateBR(r.proximoVencimento)}.` : "A próxima cobrança já existia.");
            }, "Matrícula reativada.")
          }
        >
          <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> {ocupado ? "Reativando..." : "Reativar matrícula"}
        </Button>
      </div>
    );
  }

  if (status !== "ativa") return null;

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button
        size="sm"
        variant="outline"
        disabled={ocupado}
        onClick={() =>
          rodar(async () => {
            const r = await anteciparFn({ data: { enrollmentId } });
            if (!r.geradas) throw new Error("A próxima parcela já existe.");
          }, "Próxima parcela gerada. Já dá para pagar pelo link.")
        }
      >
        <CalendarPlus className="mr-1.5 h-3.5 w-3.5" /> Antecipar próxima parcela
      </Button>
      <Button size="sm" variant="destructive" onClick={() => setAberto(true)}>
        <Lock className="mr-1.5 h-3.5 w-3.5" /> TRAVAR MATRÍCULA
      </Button>

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Travar matrícula</DialogTitle>
            <DialogDescription>
              O aluno fica inativo e as cobranças que ainda não venceram são canceladas. A contagem de
              dias parado começa agora, para o contato de reativação.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1 text-sm">
            <label className="grid gap-1.5">
              <span className="font-medium">Motivo (opcional)</span>
              <Textarea
                rows={2}
                maxLength={300}
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                placeholder="Ex.: viagem, lesão, sem condições no momento"
              />
            </label>
            <fieldset className="grid gap-2">
              <legend className="mb-1 font-medium">E as cobranças que já venceram?</legend>
              <label className="flex cursor-pointer gap-2 rounded-md border border-border p-3">
                <input
                  type="radio"
                  name="vencidas"
                  checked={vencidas === "manter"}
                  onChange={() => setVencidas("manter")}
                />
                <span>
                  <strong>Continuar cobrando o cliente</strong>
                  <span className="block text-xs text-muted-foreground">
                    As vencidas ficam em aberto e aparecem em Inadimplência para você cobrar no WhatsApp.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer gap-2 rounded-md border border-border p-3">
                <input
                  type="radio"
                  name="vencidas"
                  checked={vencidas === "liquidar"}
                  onChange={() => setVencidas("liquidar")}
                />
                <span>
                  <strong>Liquidar (cancelar as vencidas)</strong>
                  <span className="block text-xs text-muted-foreground">
                    O aluno não deve mais nada. Não dá para desfazer.
                  </span>
                </span>
              </label>
            </fieldset>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAberto(false)} disabled={ocupado}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={ocupado}
              onClick={() =>
                rodar(async () => {
                  const r = await travarFn({ data: { enrollmentId, motivo: motivo || null, vencidas } });
                  toast.info(
                    `${r.canceladas} cobrança(s) cancelada(s)${r.mantidas ? `, ${r.mantidas} vencida(s) mantida(s)` : ""}.`,
                  );
                }, "Matrícula travada.")
              }
            >
              {ocupado ? "Travando..." : "Travar matrícula"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
