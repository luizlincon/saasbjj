import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Loader2, Lock, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { NOME_MODULO } from "@/lib/consorcio/regras";
import { motivoDeNaoContemplar, ROTULO_SITUACAO_FINANCEIRA, situacaoDaCota, type ParcelaLinha } from "@/lib/consorcio/financeiro";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/contemplacoes")({
  head: () => ({
    meta: [
      { title: `Contemplações — ${NOME_MODULO}` },
      { name: "description", content: "Registro das apurações e cotas contempladas." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ContemplacoesPage,
});

interface Apuracao {
  id: string;
  group_id: string;
  reference: string;
  authority: string | null;
  drawn_at: string;
  result: string;
  status: "rascunho" | "homologada";
  homologated_at: string | null;
  winner_member_id: string | null;
  consortium_members: { quota_number: number; students: { full_name: string } | null } | null;
}
interface Candidata {
  id: string;
  quota_number: number;
  students: { full_name: string } | null;
  consortium_installments: ParcelaLinha[];
}

const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function ContemplacoesPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [grupo, setGrupo] = useState("");
  const [novo, setNovo] = useState(false);
  const [trabalhando, setTrabalhando] = useState<string | null>(null);

  const { data: grupos } = useQuery({
    queryKey: ["consorcio-grupos-contemplacao"],
    queryFn: async () => {
      const { data, error } = await supabase.from("consortium_groups").select("id, code, name").order("created_at", { ascending: false });
      if (error) throw error;
      const lista = data ?? [];
      return lista;
    },
  });
  const grupoAtual = grupo || grupos?.[0]?.id || "";

  const { data: apuracoes, isLoading } = useQuery({
    queryKey: ["consorcio-apuracoes", grupoAtual],
    enabled: !!grupoAtual,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_draws")
        .select("id, group_id, reference, authority, drawn_at, result, status, homologated_at, winner_member_id, consortium_members:winner_member_id(quota_number, students(full_name))")
        .eq("group_id", grupoAtual)
        .order("drawn_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Apuracao[];
    },
  });
  const { data: candidatas } = useQuery({
    queryKey: ["consorcio-candidatas", grupoAtual, apuracoes?.length ?? 0],
    enabled: !!grupoAtual,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_members")
        .select("id, quota_number, students(full_name), consortium_installments(number, due_date, amount, status, paid_amount)")
        .eq("group_id", grupoAtual)
        .in("status", ["ativo", "quitado"])
        .order("quota_number");
      if (error) throw error;
      return data as unknown as Candidata[];
    },
  });

  const jaContempladas = new Set((apuracoes ?? []).map((a) => a.winner_member_id).filter(Boolean));
  const elegiveis = (candidatas ?? []).filter((c) => !jaContempladas.has(c.id));

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["consorcio-apuracoes"] });
    void qc.invalidateQueries({ queryKey: ["consorcio-candidatas"] });
  };

  const homologar = async (a: Apuracao) => {
    if (!confirm(`Homologar a apuração "${a.reference}"? Depois disso ela não pode mais ser alterada nem apagada.`)) return;
    setTrabalhando(a.id);
    const { error } = await supabase
      .from("consortium_draws")
      .update({ status: "homologada", homologated_by: user?.id ?? null, homologated_at: new Date().toISOString() })
      .eq("id", a.id);
    setTrabalhando(null);
    if (error) return void toast.error(error.message);
    toast.success("Apuração homologada. A cota passou para Contemplado em Entregas.");
    atualizar();
  };
  const apagar = async (a: Apuracao) => {
    if (!confirm(`Apagar o rascunho "${a.reference}"?`)) return;
    setTrabalhando(a.id);
    const { error } = await supabase.from("consortium_draws").delete().eq("id", a.id);
    setTrabalhando(null);
    if (error) return void toast.error(error.message);
    atualizar();
  };

  return (
    <AppShell>
      <PageHeader
        title="Contemplações"
        description="Registro do resultado oficial de cada apuração. O sistema não sorteia: você informa o resultado de uma fonte oficial e o histórico fica guardado."
        action={
          <Button onClick={() => setNovo(true)} disabled={!grupoAtual}>
            <Plus className="mr-2 h-4 w-4" /> Registrar apuração
          </Button>
        }
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={grupoAtual} onChange={(e) => setGrupo(e.target.value)}>
          {grupos?.map((g) => (
            <option key={g.id} value={g.id}>{g.code} · {g.name}</option>
          ))}
        </select>
        {!!candidatas && <p className="text-sm text-muted-foreground">{elegiveis.length} cota(s) ainda não foram contempladas</p>}
      </div>

      {isLoading || !grupos ? (
        <Skeleton className="h-40" />
      ) : !grupos.length ? (
        <EmptyState title="Nenhum grupo ainda" description="Crie um grupo em Grupos." />
      ) : !apuracoes?.length ? (
        <EmptyState title="Nenhuma apuração registrada" description="Quando houver o resultado oficial, registre aqui." />
      ) : (
        <ul className="grid gap-3">
          {apuracoes.map((a) => (
            <li key={a.id} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-display text-lg">{a.reference}</p>
                  <p className="text-xs text-muted-foreground">
                    {dataHora(a.drawn_at)}
                    {a.authority ? ` · ${a.authority}` : ""}
                  </p>
                </div>
                <StatusPill tone={a.status === "homologada" ? "success" : "warning"}>
                  {a.status === "homologada" ? (
                    <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Homologada</span>
                  ) : "Rascunho"}
                </StatusPill>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Resultado informado</dt>
                  <dd className="font-medium">{a.result}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Cota contemplada</dt>
                  <dd className="font-medium">
                    {a.consortium_members ? `Cota ${a.consortium_members.quota_number} · ${a.consortium_members.students?.full_name ?? ""}` : "—"}
                  </dd>
                </div>
              </dl>
              {a.status === "rascunho" ? (
                <div className="mt-4 flex gap-2">
                  <Button size="sm" disabled={trabalhando === a.id} onClick={() => homologar(a)}>
                    {trabalhando === a.id ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null} Homologar
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={trabalhando === a.id} onClick={() => apagar(a)}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Apagar rascunho
                  </Button>
                </div>
              ) : (
                <p className="mt-3 text-xs text-muted-foreground">
                  Homologada em {a.homologated_at ? dataHora(a.homologated_at) : "—"}. Registro definitivo: não pode ser alterado nem apagado.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      <NovaApuracao
        aberto={novo}
        grupoId={grupoAtual}
        elegiveis={elegiveis}
        userId={user?.id ?? null}
        onFechar={() => setNovo(false)}
        onSalvo={() => {
          setNovo(false);
          atualizar();
        }}
      />
    </AppShell>
  );
}

function NovaApuracao({ aberto, grupoId, elegiveis, userId, onFechar, onSalvo }: {
  aberto: boolean; grupoId: string; elegiveis: Candidata[]; userId: string | null; onFechar: () => void; onSalvo: () => void;
}) {
  const [referencia, setReferencia] = useState("");
  const [autoridade, setAutoridade] = useState("");
  const [quando, setQuando] = useState("");
  const [resultado, setResultado] = useState("");
  const [vencedora, setVencedora] = useState("");
  const [salvando, setSalvando] = useState(false);
  const hoje = hojeBRT();

  const opcoes = useMemo(
    () => elegiveis.map((c) => ({ c, s: situacaoDaCota(c.consortium_installments, hoje) })),
    [elegiveis, hoje],
  );
  const aptas = opcoes.filter((o) => !motivoDeNaoContemplar(o.s)).length;

  const salvar = async () => {
    if (!referencia.trim() || !quando || !resultado.trim() || !vencedora) return void toast.error("Preencha referência, data, resultado e a cota contemplada.");
    setSalvando(true);
    const { error } = await supabase.from("consortium_draws").insert({
      group_id: grupoId,
      reference: referencia.trim(),
      authority: autoridade.trim() || null,
      drawn_at: `${quando}:00-03:00`,
      result: resultado.trim(),
      winner_member_id: vencedora,
      created_by: userId,
    });
    setSalvando(false);
    if (error) return void toast.error(error.message);
    toast.success("Apuração registrada como rascunho. Confira e homologue.");
    setReferencia(""); setAutoridade(""); setQuando(""); setResultado(""); setVencedora("");
    onSalvo();
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Registrar apuração</DialogTitle>
          <DialogDescription>
            Informe o resultado oficial (por exemplo, o sorteio da Loteria Federal). Fica como rascunho até você homologar.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1.5">
            <span className="font-medium">Referência</span>
            <Input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ex.: Loteria Federal, concurso 6000" maxLength={120} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Quem apurou / fonte (opcional)</span>
            <Input value={autoridade} onChange={(e) => setAutoridade(e.target.value)} maxLength={120} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Data e hora do resultado</span>
            <Input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Resultado oficial</span>
            <Textarea rows={2} value={resultado} onChange={(e) => setResultado(e.target.value)} placeholder="Ex.: final 17" maxLength={300} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Cota contemplada</span>
            <select className="h-10 rounded-md border border-border bg-background px-3" value={vencedora} onChange={(e) => setVencedora(e.target.value)}>
              <option value="">Escolha a cota</option>
              {opcoes.map(({ c, s }) => (
                <option key={c.id} value={c.id} disabled={!!motivoDeNaoContemplar(s)}>
                  Cota {c.quota_number} · {c.students?.full_name} · {motivoDeNaoContemplar(s) ? `não pode: ${motivoDeNaoContemplar(s)}` : ROTULO_SITUACAO_FINANCEIRA[s.situacao]}
                </option>
              ))}
            </select>
          </label>
          {!opcoes.length ? (
            <p className="text-xs text-muted-foreground">Todas as cotas ativas deste grupo já foram contempladas.</p>
          ) : (
            <p className="text-xs text-muted-foreground">
              {aptas} de {opcoes.length} cota(s) podem ser contempladas. Quem está em atraso ou sem parcelas geradas não pode: regularize primeiro.
            </p>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={salvando}>Cancelar</Button>
          <Button onClick={salvar} disabled={salvando}>
            {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Salvar rascunho
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
