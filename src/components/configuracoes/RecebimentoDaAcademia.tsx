import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { AsaasDaAcademia } from "@/components/configuracoes/AsaasDaAcademia";
import { money } from "@/lib/format";
import { TIPOS_DE_CHAVE } from "@/lib/recebimento";
import type { TipoChavePix } from "@/lib/repasse";
import { statusAsaasFn } from "@/services/integracoes.functions";
import { salvarRecebimentoFn, statusRecebimentoFn } from "@/services/recebimento.functions";

const SITUACAO: Record<string, string> = { concluido: "Pago", enviado: "Enviado", em_andamento: "Processando", incerto: "Em conferência", falhou: "Falhou, vamos tentar de novo" };

/**
 * Onde o dono diz para onde vai o dinheiro. Academia que já usa conta própria (ou a da plataforma) continua com a tela antiga.
 */
export function RecebimentoDaAcademia() {
  const asaas = useServerFn(statusAsaasFn);
  const { data, isLoading } = useQuery({ queryKey: ["asaas-da-academia"], queryFn: () => asaas() });
  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (data?.chaveFinal || data?.usaChaveGlobal) return <AsaasDaAcademia />;
  return <DadosDeRecebimentoForm />;
}

function DadosDeRecebimentoForm() {
  const qc = useQueryClient();
  const status = useServerFn(statusRecebimentoFn);
  const salvar = useServerFn(salvarRecebimentoFn);
  const [nome, setNome] = useState("");
  const [cpf, setCpf] = useState("");
  const [pixTipo, setPixTipo] = useState<TipoChavePix>("CPF");
  const [pixChave, setPixChave] = useState("");
  const [editando, setEditando] = useState(false);
  const { data, isLoading, isError } = useQuery({ queryKey: ["recebimento"], queryFn: () => status() });
  const gravar = useMutation({
    mutationFn: () => salvar({ data: { nome, cpf, pixTipo, pixChave } }),
    onSuccess: () => {
      toast.success("Dados de recebimento salvos.");
      setEditando(false);
      setCpf("");
      setPixChave("");
      void qc.invalidateQueries({ queryKey: ["recebimento"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (isError || !data) return null;
  const mostrarFormulario = !data.cadastro || editando;

  return (
    <section className="max-w-2xl space-y-4 rounded-lg border border-border bg-card p-6">
      <div>
        <h2 className="text-lg">Receber pagamentos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          O FlowFight recebe as mensalidades dos seus alunos e transfere por Pix para você nos dias 6, 11, 16, 21 e 26, já descontada a tarifa de cada cobrança.
        </p>
      </div>
      {!data.ativo && (
        <p className="rounded-md border border-border bg-background p-3 text-sm">Os recebimentos ainda estão sendo ativados. Você já pode deixar seus dados cadastrados.</p>
      )}
      {!mostrarFormulario && data.cadastro && (
        <div className="space-y-2 text-sm">
          <p><strong>{data.cadastro.nome}</strong></p>
          <p className="text-muted-foreground">CPF {data.cadastro.cpf} · Chave Pix {data.cadastro.pixChave}</p>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => { setNome(data.cadastro!.nome); setEditando(true); }}>
            Alterar dados
          </Button>
        </div>
      )}
      {mostrarFormulario && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); gravar.mutate(); }}>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Nome completo</span>
            <Input value={nome} onChange={(e) => setNome(e.target.value)} autoComplete="name" required />
          </label>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">CPF</span>
            <Input value={cpf} onChange={(e) => setCpf(e.target.value)} inputMode="numeric" placeholder="000.000.000-00" required />
          </label>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Tipo de chave Pix</span>
            <select value={pixTipo} onChange={(e) => setPixTipo(e.target.value as TipoChavePix)} className="h-11 w-full rounded-md border border-input bg-background px-3 text-sm">
              {TIPOS_DE_CHAVE.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
            </select>
          </label>
          <label className="block text-sm">
            <span className="eyebrow mb-1.5 block text-muted-foreground">Chave Pix</span>
            <Input value={pixChave} onChange={(e) => setPixChave(e.target.value)} required />
            <span className="mt-1 block text-xs text-muted-foreground">Confira com atenção. Depois de uma troca de chave, o próximo repasse só sai após 24 horas.</span>
          </label>
          <div className="flex gap-2">
            <Button type="submit" className="min-h-11" disabled={gravar.isPending}>
              {gravar.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
            </Button>
            {editando && <Button type="button" variant="ghost" className="min-h-11" onClick={() => setEditando(false)}>Cancelar</Button>}
          </div>
        </form>
      )}
      {data.repasses.length > 0 && (
        <div className="text-sm">
          <p className="eyebrow mb-1.5 text-muted-foreground">Repasses</p>
          <ul className="divide-y divide-border">
            {data.repasses.map((r) => (
              <li key={r.data} className="flex justify-between gap-3 py-2">
                <span>{r.data.split("-").reverse().join("/")}</span>
                <span>{SITUACAO[r.status] ?? r.status}</span>
                <strong>{money(r.valor)}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
