import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, UserX } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { dateBR, hojeISO, money } from "@/lib/format";
import { cancelarMatriculaFn, historicoCancelamentosFn } from "@/services/matricula-trava.functions";

interface MatriculaDaFicha {
  id: string;
  status: string;
  monthly_amount: number | string;
  plans?: { name: string } | null;
}
interface CobrancaDaFicha {
  id: string;
  amount: number | string;
  due_date: string;
  status: string;
  enrollment_id?: string | null;
}

const ROTULO_STATUS: Record<string, string> = { ativa: "Ativa", pendente: "Pendente", suspensa: "Travada", cancelada: "Cancelada", encerrada: "Encerrada" };

/**
 * Aba "Cancelamento" da ficha do aluno (só administração): o aluno pediu para sair, mesmo estando em dia. Para de cobrar de vez:
 * cancela as mensalidades que ainda não foram pagas no Asaas, o débito do PIX Automático e o cartão guardado, e deixa de contar no
 * caixa. O que já foi pago não é mexido.
 */
export function CancelamentoMatricula({ studentId, matriculas, cobrancas }: { studentId: string; matriculas: MatriculaDaFicha[]; cobrancas: CobrancaDaFicha[] }) {
  const qc = useQueryClient();
  const cancelar = useServerFn(cancelarMatriculaFn);
  const buscarHistorico = useServerFn(historicoCancelamentosFn);
  const [alvo, setAlvo] = useState<MatriculaDaFicha | null>(null);
  const [vencidas, setVencidas] = useState<"manter" | "liquidar">("manter");
  const [motivo, setMotivo] = useState("");

  const { data: historico } = useQuery({ queryKey: ["cancelamentos", studentId], queryFn: () => buscarHistorico({ data: { studentId } }) });

  const hoje = hojeISO();
  const abertasDe = (id: string) => cobrancas.filter((c) => c.enrollment_id === id && (c.status === "pendente" || c.status === "vencido"));
  const resumo = alvo
    ? (() => {
        const abertas = abertasDe(alvo.id);
        const vencidasLista = abertas.filter((c) => c.status === "vencido" || c.due_date < hoje);
        const futuras = abertas.filter((c) => !(c.status === "vencido" || c.due_date < hoje));
        const soma = (l: CobrancaDaFicha[]) => l.reduce((t, c) => t + Number(c.amount), 0);
        return { futuras: futuras.length, valorFuturas: soma(futuras), vencidas: vencidasLista.length, valorVencidas: soma(vencidasLista) };
      })()
    : null;

  const fechar = () => {
    setAlvo(null);
    setVencidas("manter");
    setMotivo("");
  };

  const confirmar = useMutation({
    mutationFn: () => cancelar({ data: { enrollmentId: alvo!.id, vencidas, motivo: motivo.trim() || null } }),
    onSuccess: (r) => {
      toast.success(`Matrícula cancelada. ${r.canceladas} cobrança(s) cancelada(s) no Asaas (${money(r.valor)}).${r.mantidas ? ` ${r.mantidas} vencida(s) mantida(s).` : ""}`);
      fechar();
      void qc.invalidateQueries({ queryKey: ["student", studentId] });
      void qc.invalidateQueries({ queryKey: ["cancelamentos", studentId] });
      void qc.invalidateQueries({ queryKey: ["formas-aluno-admin", studentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelaveis = matriculas.filter((m) => m.status === "ativa" || m.status === "pendente" || m.status === "suspensa");

  return (
    <div className="space-y-5">
      <section className="rounded-lg border border-border bg-card">
        <header className="flex items-center gap-2 border-b border-border px-5 py-3">
          <UserX className="h-4 w-4 text-destructive" aria-hidden />
          <h2 className="font-display text-lg">Cancelar matrícula</h2>
        </header>
        <p className="px-5 pt-4 text-sm text-muted-foreground">
          Use quando o aluno pedir para sair, mesmo estando em dia. As mensalidades que ainda não foram pagas são canceladas no Asaas, o PIX
          Automático e o cartão guardado são desligados e nada mais é cobrado nem entra no caixa. O que já foi pago não é mexido.
        </p>
        <ul className="divide-y divide-border">
          {matriculas.length === 0 && <li className="px-5 py-4 text-sm text-muted-foreground">Nenhuma matrícula registrada.</li>}
          {matriculas.map((m) => {
            const abertas = abertasDe(m.id);
            const pode = cancelaveis.includes(m);
            return (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
                <div className="min-w-0 text-sm">
                  <p className="font-medium">
                    {m.plans?.name ?? "Plano"} · {money(m.monthly_amount)}/mês
                  </p>
                  <p className="text-muted-foreground">
                    {ROTULO_STATUS[m.status] ?? m.status}
                    {pode ? ` · ${abertas.length} cobrança(s) em aberto` : ""}
                  </p>
                </div>
                {pode && (
                  <Button variant="destructive" size="sm" onClick={() => setAlvo(m)}>
                    Cancelar matrícula
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {!!historico?.length && (
        <section className="rounded-lg border border-border bg-card">
          <header className="border-b border-border px-5 py-3">
            <h2 className="font-display text-lg">Histórico de cancelamentos</h2>
          </header>
          <ul className="divide-y divide-border text-sm">
            {historico.map((h) => (
              <li key={h.id} className="px-5 py-3">
                <p className="font-medium">{dateBR(h.cancelado_em.slice(0, 10))}</p>
                <p className="text-muted-foreground">
                  {h.cobrancas_canceladas} cobrança(s) cancelada(s) ({money(h.valor_cancelado)}) · vencidas {h.vencidas === "liquidar" ? "perdoadas" : "mantidas"}
                  {h.motivo ? ` · ${h.motivo}` : ""}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Dialog open={!!alvo} onOpenChange={(o) => { if (!o && !confirmar.isPending) fechar(); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancelar matrícula</DialogTitle>
            <DialogDescription>
              {alvo?.plans?.name ?? "Plano"} · {alvo ? money(alvo.monthly_amount) : ""}/mês. Esta ação não pode ser desfeita: para voltar, o aluno faz uma matrícula nova.
            </DialogDescription>
          </DialogHeader>
          {resumo && (
            <ul className="space-y-1 rounded-md border border-border bg-muted/20 p-3 text-sm">
              <li>
                {resumo.futuras} mensalidade(s) a vencer ({money(resumo.valorFuturas)}): <strong>serão canceladas no Asaas</strong>.
              </li>
              <li>PIX Automático e cartão guardado, se houver: desligados.</li>
              <li>Mensalidades já pagas: não mudam.</li>
            </ul>
          )}
          {!!resumo?.vencidas && (
            <fieldset className="space-y-2 text-sm">
              <legend className="mb-1 font-medium">
                O aluno tem {resumo.vencidas} mensalidade(s) vencida(s) ({money(resumo.valorVencidas)}). O que fazer?
              </legend>
              <label className="flex items-start gap-2">
                <input type="radio" name="vencidas" checked={vencidas === "manter"} onChange={() => setVencidas("manter")} className="mt-1" />
                <span>
                  <strong>Manter</strong> (continuam devidas, para cobrar o aluno)
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input type="radio" name="vencidas" checked={vencidas === "liquidar"} onChange={() => setVencidas("liquidar")} className="mt-1" />
                <span>
                  <strong>Perdoar</strong> (cancelar também as vencidas: o aluno não deve mais)
                </span>
              </label>
            </fieldset>
          )}
          <Input value={motivo} onChange={(ev) => setMotivo(ev.target.value)} maxLength={300} placeholder="Motivo do cancelamento (opcional)" aria-label="Motivo do cancelamento" disabled={confirmar.isPending} />
          <DialogFooter>
            <Button variant="ghost" onClick={fechar} disabled={confirmar.isPending}>Voltar</Button>
            <Button variant="destructive" onClick={() => confirmar.mutate()} disabled={confirmar.isPending}>
              {confirmar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Cancelando...</> : "Confirmar cancelamento"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
