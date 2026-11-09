import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormularioCartao, CARTAO_VAZIO } from "@/components/cartao/FormularioCartao";
import { validarCartao, ROTULO_BANDEIRA, type Bandeira, type DadosCartao } from "@/lib/cartao";
import { trocarCartaoFn } from "@/services/cartao.functions";
import { money } from "@/lib/format";

interface Linha {
  id: string;
  monthly_amount: number;
  students: { full_name: string } | null;
  cartoes_salvos: { brand: string | null; last4: string | null; status: string; motivo_recusa: string | null } | null;
}

const rotuloBandeira = (b: string | null) => (b && b in ROTULO_BANDEIRA ? ROTULO_BANDEIRA[b as Bandeira] : "Cartão");

/** Cartões salvos das matrículas pagas no cartão (uma cobrança mensal por aluno) e a troca do cartão. Só a RLS decide o que aparece. */
export function CartoesSalvosPainel() {
  const qc = useQueryClient();
  const trocar = useServerFn(trocarCartaoFn);
  const [alvo, setAlvo] = useState<Linha | null>(null);
  const [form, setForm] = useState<DadosCartao>(CARTAO_VAZIO);

  const { data } = useQuery({
    queryKey: ["cartoes-salvos"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("enrollments")
        .select("id, monthly_amount, students(full_name), cartoes_salvos:cartao_id(brand, last4, status, motivo_recusa)")
        .eq("payment_method", "cartao_credito")
        .in("status", ["ativa", "pendente", "suspensa"]);
      if (error) throw error;
      return (data ?? []) as unknown as Linha[];
    },
  });

  const salvar = useMutation({
    mutationFn: async () => {
      const v = validarCartao(form);
      if (!v.ok) throw new Error(v.erro);
      return trocar({ data: { matriculaId: alvo!.id, cartao: v.cartao } });
    },
    onSuccess: (r) => {
      setForm(CARTAO_VAZIO); // o número não fica na memória da tela
      setAlvo(null);
      toast.success(`Cartão ${r.last4 ? `final ${r.last4} ` : ""}guardado. As próximas mensalidades saem nele.`);
      qc.invalidateQueries({ queryKey: ["cartoes-salvos"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!data?.length) return null;

  return (
    <section aria-label="Cartão de crédito" className="mb-6 rounded-lg border border-border bg-card">
      <header className="flex items-center gap-2 border-b border-border px-5 py-3">
        <CreditCard className="h-4 w-4 text-primary" aria-hidden />
        <h2 className="font-display text-lg">Cartão de crédito</h2>
      </header>
      <ul className="divide-y divide-border">
        {data.map((m) => {
          const c = m.cartoes_salvos;
          const recusado = c?.status === "recusado";
          return (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
              <div>
                <p className="font-medium">{m.students?.full_name}</p>
                <p className="text-sm text-muted-foreground">
                  {c && c.status !== "removido"
                    ? `${rotuloBandeira(c.brand)}${c.last4 ? ` final ${c.last4}` : ""} · ${money(m.monthly_amount)} todo mês, automático`
                    : "Nenhum cartão guardado: as mensalidades chegam como fatura."}
                </p>
                {recusado && (
                  <p className="mt-1 text-sm text-destructive" role="alert">
                    O último débito foi recusado. Troque o cartão para voltar à cobrança automática.
                  </p>
                )}
              </div>
              <Button size="sm" variant={recusado || !c ? "default" : "outline"} onClick={() => { setForm(CARTAO_VAZIO); setAlvo(m); }}>
                {c && c.status !== "removido" ? "Trocar cartão" : "Cadastrar cartão"}
              </Button>
            </li>
          );
        })}
      </ul>

      <Dialog open={!!alvo} onOpenChange={(o) => { if (!o && !salvar.isPending) { setAlvo(null); setForm(CARTAO_VAZIO); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cartão de {alvo?.students?.full_name}</DialogTitle>
            <DialogDescription>O cartão novo passa a valer nas próximas mensalidades. Nada é cobrado agora.</DialogDescription>
          </DialogHeader>
          <FormularioCartao valor={form} onChange={setForm} {...(alvo ? { valorMensal: money(alvo.monthly_amount) } : {})} desabilitado={salvar.isPending} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setAlvo(null)} disabled={salvar.isPending}>Cancelar</Button>
            <Button onClick={() => salvar.mutate()} disabled={salvar.isPending}>
              {salvar.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Guardando...</> : "Guardar cartão"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
