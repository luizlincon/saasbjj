import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BadgePercent } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { calcularDesconto, descricaoDoDesconto, type ModoDesconto } from "@/lib/desconto-matricula";
import { dateBR, money } from "@/lib/format";
import { aplicarDescontoFn, descontoDaMatriculaFn } from "@/services/desconto-matricula.functions";

/**
 * Ficha do aluno (só administração): desconto interno na mensalidade desta matrícula. O desconto é sempre sobre o valor CHEIO e
 * substitui o anterior (0 remove). Vale para as próximas cobranças; marcando a opção, as cobranças em aberto são recriadas.
 */
export function DescontoMatricula({ matriculaId, studentId }: { matriculaId: string; studentId: string }) {
  const qc = useQueryClient();
  const ler = useServerFn(descontoDaMatriculaFn);
  const aplicar = useServerFn(aplicarDescontoFn);
  const [aberto, setAberto] = useState(false);
  const [modo, setModo] = useState<ModoDesconto>("valor");
  const [quantia, setQuantia] = useState("");
  const [motivo, setMotivo] = useState("");
  const [recriar, setRecriar] = useState(true);

  const { data } = useQuery({ queryKey: ["desconto-matricula", matriculaId], queryFn: () => ler({ data: { matriculaId } }), retry: false });

  const numero = Number(quantia.replace(/\./g, "").replace(",", "."));
  const previa = data && quantia.trim() !== "" ? calcularDesconto({ mensalAtual: data.mensal, descontoAtual: data.desconto, modo, quantia: numero }) : null;

  const salvar = useMutation({
    mutationFn: () => aplicar({ data: { matriculaId, modo, quantia: numero, motivo: motivo.trim() || null, recriarEmAberto: recriar } }),
    onSuccess: (r) => {
      toast.success(`Mensalidade agora é ${money(r.novoMensal)}.${r.cobrancasRecriadas ? ` ${r.cobrancasRecriadas} cobrança(s) em aberto serão recriadas com o novo valor em alguns minutos.` : ""}`);
      setAberto(false);
      void qc.invalidateQueries({ queryKey: ["desconto-matricula", matriculaId] });
      void qc.invalidateQueries({ queryKey: ["student", studentId] });
      void qc.invalidateQueries({ queryKey: ["formas-aluno-admin", studentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!data?.disponivel) return null;

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
      <p className="text-muted-foreground">
        <BadgePercent className="mr-1 inline h-4 w-4" aria-hidden />
        {data.desconto > 0 ? (
          <>
            Desconto: <strong className="text-foreground">{descricaoDoDesconto(data.desconto, data.cheio)}</strong> (cheio {money(data.cheio)}
            {data.motivo ? ` · ${data.motivo}` : ""}
            {data.definidoEm ? ` · ${dateBR(data.definidoEm)}` : ""})
          </>
        ) : (
          "Sem desconto"
        )}
      </p>
      {data.podeAplicar && (
        <Button type="button" size="sm" variant="outline" onClick={() => { setQuantia(""); setMotivo(""); setRecriar(true); setAberto(true); }}>
          {data.desconto > 0 ? "Alterar desconto" : "Dar desconto"}
        </Button>
      )}

      <Dialog open={aberto} onOpenChange={(o) => { if (!salvar.isPending) setAberto(o); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Desconto na mensalidade</DialogTitle>
            <DialogDescription>
              Valor cheio {money(data.cheio)}. O desconto novo substitui o atual (não soma). Digite 0 para remover.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="flex gap-2" role="radiogroup" aria-label="Tipo de desconto">
              {(["valor", "percentual"] as const).map((m) => (
                <button key={m} type="button" role="radio" aria-checked={modo === m} onClick={() => setModo(m)} className={`min-h-11 flex-1 border px-3 text-sm font-medium ${modo === m ? "border-foreground bg-foreground text-background" : "border-border hover:border-foreground"}`}>
                  {m === "valor" ? "Em reais (R$)" : "Percentual (%)"}
                </button>
              ))}
            </div>
            <div>
              <Label htmlFor="desc-quantia">{modo === "valor" ? "Desconto por mês (R$)" : "Desconto (%)"}</Label>
              <Input id="desc-quantia" inputMode="decimal" value={quantia} onChange={(e) => setQuantia(e.target.value)} placeholder={modo === "valor" ? "50,00" : "10"} autoFocus />
            </div>
            {previa && (previa.ok ? (
              <p className="text-sm">
                Desconto de <strong>{money(previa.desconto)}</strong>: a mensalidade passa de {money(data.mensal)} para <strong>{money(previa.novoMensal)}</strong>.
              </p>
            ) : (
              <p className="text-sm text-destructive">{previa.motivo}</p>
            ))}
            <div>
              <Label htmlFor="desc-motivo">Motivo (opcional)</Label>
              <Input id="desc-motivo" value={motivo} maxLength={200} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: irmão, bolsa, acordo" />
            </div>
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" checked={recriar} onChange={(e) => setRecriar(e.target.checked)} className="mt-1 h-4 w-4" />
              <span>Recriar as cobranças em aberto com o valor novo (o PIX/QR já enviado deixa de valer). Desmarcado, só as próximas cobranças usam o valor novo.</span>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={salvar.isPending} onClick={() => setAberto(false)}>Cancelar</Button>
            <Button type="button" disabled={salvar.isPending || !previa?.ok} onClick={() => salvar.mutate()}>
              {salvar.isPending ? "Salvando…" : "Aplicar desconto"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
