import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { descricaoCupom, MAXIMO_USOS_POR_CPF, normalizarCodigo, usosPorCpf, type TipoCupom } from "@/lib/cupom";
import { dateBR, hojeISO } from "@/lib/format";

export const Route = createFileRoute("/_authenticated/_admin/cupons")({
  head: () => ({
    meta: [
      { title: "Cupons — FlowFight Academy" },
      { name: "description", content: "Cupons de desconto da matrícula." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CuponsPage,
});

const VAZIO = { codigo: "", descricao: "", tipo: "percentual" as TipoCupom, valor: "", validade: "", limite: "", porCpf: "1" };

function CuponsPage() {
  const qc = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [f, setF] = useState(VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [editando, setEditando] = useState<{ id: string; usos: number; limite: string; porCpf: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["cupons-admin"],
    queryFn: async () => {
      const { data, error } = await supabase.from("cupons").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const recarregar = () => void qc.invalidateQueries({ queryKey: ["cupons-admin"] });

  const salvar = async (e: FormEvent) => {
    e.preventDefault();
    const codigo = normalizarCodigo(f.codigo);
    if (!codigo) return void toast.error("Código: 3 a 30 letras, números, - ou _ (sem espaços).");
    const valor = Number(f.valor.replace(",", "."));
    if (!(valor > 0)) return void toast.error("Informe o valor do desconto.");
    if (f.tipo === "percentual" && valor > 100) return void toast.error("O percentual não pode passar de 100.");
    const limite = f.limite ? Number(f.limite) : null;
    if (limite !== null && !(Number.isInteger(limite) && limite > 0)) return void toast.error("O limite de usos precisa ser um número inteiro maior que zero.");
    const porCpf = Number(f.porCpf || "1");
    if (!(Number.isInteger(porCpf) && porCpf >= 1 && porCpf <= MAXIMO_USOS_POR_CPF)) return void toast.error(`Usos por CPF: de 1 a ${MAXIMO_USOS_POR_CPF}.`);
    setSalvando(true);
    // Só manda a coluna nova quando é diferente do padrão (o cadastro de sempre não depende da migration nova).
    const { error } = await supabase.from("cupons").insert({ codigo, descricao: f.descricao.trim() || null, tipo: f.tipo, valor, validade_ate: f.validade || null, limite_usos: limite, ...(porCpf > 1 ? { max_usos_por_cpf: porCpf } : {}) });
    setSalvando(false);
    if (error) return void toast.error((error as { code?: string }).code === "23505" ? "Já existe um cupom com esse código." : "Não consegui salvar o cupom.");
    toast.success("Cupom criado. Vale na 1ª mensalidade da matrícula.");
    setF(VAZIO);
    setAberto(false);
    recarregar();
  };

  const alternar = async (id: string, ativo: boolean) => {
    const { error } = await supabase.from("cupons").update({ ativo }).eq("id", id);
    if (error) return void toast.error("Não consegui alterar.");
    recarregar();
  };

  const salvarLimite = async () => {
    if (!editando) return;
    const texto = editando.limite.trim();
    const limite = texto === "" ? null : Number(texto);
    if (limite !== null && !(Number.isInteger(limite) && limite > 0)) return void toast.error("O limite precisa ser um número inteiro maior que zero (ou vazio para sem limite).");
    if (limite !== null && limite < editando.usos) return void toast.error(`O cupom já foi usado ${editando.usos} ${editando.usos === 1 ? "vez" : "vezes"}: o limite não pode ser menor que isso.`);
    const porCpf = Number(editando.porCpf || "1");
    if (!(Number.isInteger(porCpf) && porCpf >= 1 && porCpf <= MAXIMO_USOS_POR_CPF)) return void toast.error(`Usos por CPF: de 1 a ${MAXIMO_USOS_POR_CPF}.`);
    // Só manda a coluna nova se mudou: editar só o limite total não depende da migration de usos por CPF.
    const atual = usosPorCpf(data?.find((x) => x.id === editando.id)?.max_usos_por_cpf);
    const { error } = await supabase.from("cupons").update({ limite_usos: limite, ...(porCpf !== atual ? { max_usos_por_cpf: porCpf } : {}) }).eq("id", editando.id);
    if (error) return void toast.error("Não consegui alterar. Se a migration de usos por CPF ainda não foi aplicada, aplique-a primeiro.");
    toast.success("Limites do cupom atualizados.");
    setEditando(null);
    recarregar();
  };

  const apagar = async (id: string, codigo: string) => {
    if (!window.confirm(`Apagar o cupom ${codigo}? Isto não pode ser desfeito.`)) return;
    const { error } = await supabase.from("cupons").delete().eq("id", id);
    if (error) return void toast.error("Não consegui apagar.");
    recarregar();
  };

  const hoje = hojeISO();

  return (
    <AppShell>
      <PageHeader
        title="Cupons"
        description="Desconto na matrícula. Vale só na 1ª mensalidade (a taxa de matrícula não recebe desconto); as mensalidades seguintes saem pelo valor normal do plano."
        action={
          <Button onClick={() => setAberto((v) => !v)}>
            <Plus className="mr-2 h-4 w-4" /> Novo cupom
          </Button>
        }
      />

      {aberto && (
        <form onSubmit={salvar} className="mb-8 grid gap-4 rounded-xl border border-border bg-card p-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="codigo">Código</Label>
            <Input id="codigo" value={f.codigo} onChange={(e) => setF({ ...f, codigo: e.target.value.toUpperCase() })} placeholder="BEMVINDO10" maxLength={30} autoComplete="off" />
            <p className="text-xs text-muted-foreground">O cliente digita este código na matrícula.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="descricao">Anotação interna (opcional)</Label>
            <Input id="descricao" value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} maxLength={120} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tipo">Tipo de desconto</Label>
            <select id="tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoCupom })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-base md:text-sm">
              <option value="percentual">Percentual (%)</option>
              <option value="valor">Valor fixo (R$)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="valor">{f.tipo === "percentual" ? "Percentual" : "Valor em reais"}</Label>
            <Input id="valor" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder={f.tipo === "percentual" ? "10" : "30,00"} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="validade">Vale até (opcional)</Label>
            <Input id="validade" type="date" value={f.validade} min={hoje} onChange={(e) => setF({ ...f, validade: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="limite">Limite de usos (opcional)</Label>
            <Input id="limite" inputMode="numeric" value={f.limite} onChange={(e) => setF({ ...f, limite: e.target.value.replace(/\D/g, "") })} placeholder="Sem limite" />
            <p className="text-xs text-muted-foreground">Cada CPF usa o mesmo cupom uma vez só.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="porcpf">Usos por CPF</Label>
            <Input id="porcpf" inputMode="numeric" value={f.porCpf} onChange={(e) => setF({ ...f, porCpf: e.target.value.replace(/\D/g, "") })} placeholder="1" />
            <p className="text-xs text-muted-foreground">Quantas vezes o mesmo CPF pode usar (ex.: mãe com 2 filhos = 2).</p>
          </div>
          <div className="flex gap-3 sm:col-span-2">
            <Button type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Criar cupom"}</Button>
            <Button type="button" variant="outline" onClick={() => setAberto(false)}>Cancelar</Button>
          </div>
        </form>
      )}

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : data && data.length > 0 ? (
        <div className="space-y-3">
          {data.map((c) => {
            const vencido = !!c.validade_ate && c.validade_ate < hoje;
            const esgotado = c.limite_usos !== null && c.usos >= c.limite_usos;
            const tom = !c.ativo || vencido || esgotado ? "muted" : "success";
            const rotulo = !c.ativo ? "Pausado" : vencido ? "Vencido" : esgotado ? "Esgotado" : "Valendo";
            return (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-base font-semibold">{c.codigo}</span>
                    <StatusPill tone={tom}>{rotulo}</StatusPill>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {descricaoCupom({ tipo: c.tipo as TipoCupom, valor: Number(c.valor) })} · usado {c.usos}
                    {c.limite_usos !== null ? ` de ${c.limite_usos}` : ""} {c.usos === 1 ? "vez" : "vezes"}
                    {usosPorCpf(c.max_usos_por_cpf) > 1 ? ` · até ${usosPorCpf(c.max_usos_por_cpf)} usos por CPF` : ""}
                    {c.validade_ate ? ` · vale até ${dateBR(c.validade_ate)}` : ""}
                  </p>
                  {c.descricao && <p className="text-xs text-muted-foreground">{c.descricao}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {editando?.id === c.id ? (
                    <div className="flex items-center gap-2">
                      <Input
                        aria-label={`Limite de usos do cupom ${c.codigo}`}
                        className="h-9 w-40"
                        inputMode="numeric"
                        autoFocus
                        placeholder="Total (vazio = sem limite)"
                        value={editando.limite}
                        onChange={(e) => setEditando({ ...editando, limite: e.target.value.replace(/\D/g, "") })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void salvarLimite();
                          if (e.key === "Escape") setEditando(null);
                        }}
                      />
                      <Input
                        aria-label={`Usos por CPF do cupom ${c.codigo}`}
                        className="h-9 w-28"
                        inputMode="numeric"
                        placeholder="Por CPF"
                        value={editando.porCpf}
                        onChange={(e) => setEditando({ ...editando, porCpf: e.target.value.replace(/\D/g, "") })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void salvarLimite();
                          if (e.key === "Escape") setEditando(null);
                        }}
                      />
                      <Button size="sm" onClick={() => void salvarLimite()}>Salvar</Button>
                      <Button size="sm" variant="outline" onClick={() => setEditando(null)}>Cancelar</Button>
                    </div>
                  ) : (
                    <Button variant="outline" size="sm" onClick={() => setEditando({ id: c.id, usos: c.usos, limite: c.limite_usos === null ? "" : String(c.limite_usos), porCpf: String(usosPorCpf(c.max_usos_por_cpf)) })}>
                      <Pencil className="mr-2 h-4 w-4" /> Limites
                    </Button>
                  )}
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    Ativo <Switch checked={c.ativo} onCheckedChange={(v) => void alternar(c.id, v)} aria-label={`Ativar o cupom ${c.codigo}`} />
                  </label>
                  <Button variant="outline" size="icon" onClick={() => void apagar(c.id, c.codigo)} aria-label={`Apagar o cupom ${c.codigo}`}>
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState title="Nenhum cupom ainda" description="Crie o primeiro: o cliente digita o código ao se matricular e ganha desconto na 1ª mensalidade." />
      )}
    </AppShell>
  );
}
