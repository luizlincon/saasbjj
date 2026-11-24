import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Ban, Loader2, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { cotaPelaRegra, NOME_MODULO } from "@/lib/consorcio/regras";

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
  status: "rascunho" | "homologada" | "anulada";
  homologated_at: string | null;
  winner_member_id: string | null;
  lottery_number: string | null;
  eligible_member_ids: string[] | null;
  void_reason: string | null;
  consortium_members: { quota_number: number; students: { full_name: string } | null } | null;
}
interface Cota {
  id: string;
  quota_number: number;
  students: { full_name: string } | null;
}

const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function ContemplacoesPage() {
  const qc = useQueryClient();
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
        .select("id, group_id, reference, authority, drawn_at, result, status, homologated_at, winner_member_id, lottery_number, eligible_member_ids, void_reason, consortium_members:winner_member_id(quota_number, students(full_name))")
        .eq("group_id", grupoAtual)
        .order("drawn_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Apuracao[];
    },
  });
  const { data: cotas } = useQuery({
    queryKey: ["consorcio-candidatas", grupoAtual, apuracoes?.length ?? 0],
    enabled: !!grupoAtual,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_members")
        .select("id, quota_number, students(full_name)")
        .eq("group_id", grupoAtual)
        .order("quota_number");
      if (error) throw error;
      return data as unknown as Cota[];
    },
  });
  const porId = new Map((cotas ?? []).map((c) => [c.id, c]));
  const jaContempladas = new Set((apuracoes ?? []).filter((a) => a.status === "homologada").map((a) => a.winner_member_id).filter(Boolean));
  const naoContempladas = (cotas ?? []).filter((c) => !jaContempladas.has(c.id)).length;

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["consorcio-apuracoes"] });
    void qc.invalidateQueries({ queryKey: ["consorcio-candidatas"] });
  };

  const homologar = async (a: Apuracao) => {
    if (!confirm(`Homologar a apuração "${a.reference}"? Depois disso ela não pode mais ser alterada nem apagada.`)) return;
    setTrabalhando(a.id);
    // O banco recalcula a cota pela regra na homologação (com os pagamentos conciliados até agora) e congela o resultado.
    const { error } = await supabase.from("consortium_draws").update({ status: "homologada" }).eq("id", a.id);
    setTrabalhando(null);
    if (error) return void toast.error(error.message);
    toast.success("Apuração homologada. A cota passou para Contemplado em Entregas.");
    atualizar();
  };
  const anular = async (a: Apuracao) => {
    const motivo = window.prompt(`Anular o rascunho "${a.reference}". Qual o motivo? (fica no histórico)`)?.trim();
    if (!motivo) return;
    setTrabalhando(a.id);
    const { error } = await supabase.from("consortium_draws").update({ status: "anulada", void_reason: motivo }).eq("id", a.id);
    setTrabalhando(null);
    if (error) return void toast.error(error.message);
    atualizar();
  };

  return (
    <AppShell>
      <PageHeader
        title="Contemplações"
        description="Você informa o número oficial da Loteria Federal e o sistema aplica a regra fixa do regulamento: número mod quantidade de cotas aptas. Ninguém escolhe a cota."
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
        {!!cotas && <p className="text-sm text-muted-foreground">{naoContempladas} cota(s) ainda não foram contempladas</p>}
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
                <StatusPill tone={a.status === "homologada" ? "success" : a.status === "anulada" ? "muted" : "warning"}>
                  {a.status === "homologada" ? (
                    <span className="inline-flex items-center gap-1"><Lock className="h-3 w-3" /> Homologada</span>
                  ) : a.status === "anulada" ? "Anulada" : "Rascunho"}
                </StatusPill>
              </div>
              <dl className="mt-3 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-muted-foreground">Número oficial e conta</dt>
                  <dd className="font-medium">{a.result}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Cota contemplada</dt>
                  <dd className="font-medium">
                    {a.consortium_members ? `Cota ${a.consortium_members.quota_number} · ${a.consortium_members.students?.full_name ?? ""}` : "—"}
                  </dd>
                </div>
              </dl>
              {!!a.eligible_member_ids?.length && (
                <p className="mt-2 text-xs text-muted-foreground">
                  Cotas aptas na data do sorteio, na ordem da regra: {a.eligible_member_ids.map((id, i) => `${i}→${porId.get(id)?.quota_number ?? "?"}`).join(" · ")}
                </p>
              )}
              {a.status === "anulada" ? (
                <p className="mt-3 text-xs text-muted-foreground">Anulada. Motivo: {a.void_reason}</p>
              ) : a.status === "rascunho" ? (
                <div className="mt-4 flex gap-2">
                  <Button size="sm" disabled={trabalhando === a.id} onClick={() => homologar(a)}>
                    {trabalhando === a.id ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : null} Homologar
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" disabled={trabalhando === a.id} onClick={() => anular(a)}>
                    <Ban className="mr-1.5 h-3.5 w-3.5" /> Anular rascunho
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
        cotas={cotas ?? []}
        onFechar={() => setNovo(false)}
        onSalvo={() => {
          setNovo(false);
          atualizar();
        }}
      />
    </AppShell>
  );
}

function NovaApuracao({ aberto, grupoId, cotas, onFechar, onSalvo }: {
  aberto: boolean; grupoId: string; cotas: Cota[]; onFechar: () => void; onSalvo: () => void;
}) {
  const [referencia, setReferencia] = useState("");
  const [autoridade, setAutoridade] = useState("Loteria Federal (Caixa)");
  const [quando, setQuando] = useState("");
  const [numero, setNumero] = useState("");
  const [salvando, setSalvando] = useState(false);
  const porId = useMemo(() => new Map(cotas.map((c) => [c.id, c])), [cotas]);
  const numeroLimpo = numero.replace(/\D/g, "");

  // Prévia: as mesmas cotas aptas que o banco vai usar (função consortium_cotas_aptas), na data/hora informada.
  const { data: aptas, isFetching } = useQuery({
    queryKey: ["consorcio-aptas", grupoId, quando],
    enabled: aberto && !!grupoId && !!quando,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("consortium_cotas_aptas", { p_group: grupoId, p_drawn_at: `${quando}:00-03:00` });
      if (error) throw error;
      return (data ?? []) as string[];
    },
  });
  let previa: string | null = null;
  if (aptas && numeroLimpo) {
    try {
      const r = cotaPelaRegra(numeroLimpo, aptas);
      const c = porId.get(r.cota);
      previa = `${numeroLimpo} mod ${aptas.length} = ${r.posicao} → cota ${c?.quota_number ?? "?"}${c?.students?.full_name ? ` · ${c.students.full_name}` : ""}`;
    } catch (e) {
      previa = (e as Error).message;
    }
  }

  const salvar = async () => {
    if (!referencia.trim() || !quando || !numeroLimpo) return void toast.error("Preencha a referência, a data e hora e o número oficial.");
    setSalvando(true);
    const { error } = await supabase.from("consortium_draws").insert({
      group_id: grupoId,
      reference: referencia.trim(),
      authority: autoridade.trim() || null,
      drawn_at: `${quando}:00-03:00`,
      lottery_number: numeroLimpo,
      result: "calculado pelo banco",
    });
    setSalvando(false);
    if (error) {
      return void toast.error(error.message.includes("consortium_draws_referencia_uidx") ? "Essa referência já foi usada neste grupo." : error.message);
    }
    toast.success("Apuração registrada como rascunho. Confira e homologue.");
    setReferencia(""); setQuando(""); setNumero("");
    onSalvo();
  };

  return (
    <Dialog open={aberto} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>Registrar apuração</DialogTitle>
          <DialogDescription>
            Informe o número oficial do 1º prêmio da Loteria Federal. O sistema lista as cotas aptas na data do sorteio (em dia e com ao menos uma parcela paga) e aplica a regra: número mod quantidade de aptas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1.5">
            <span className="font-medium">Referência</span>
            <Input value={referencia} onChange={(e) => setReferencia(e.target.value)} placeholder="Ex.: Loteria Federal, concurso 6000" maxLength={120} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Fonte</span>
            <Input value={autoridade} onChange={(e) => setAutoridade(e.target.value)} maxLength={120} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Data e hora do sorteio oficial</span>
            <Input type="datetime-local" value={quando} max={`${hojeBRT()}T23:59`} onChange={(e) => setQuando(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Número oficial (1º prêmio)</span>
            <Input inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex.: 48217" maxLength={12} />
          </label>
          <div className="rounded-md border border-border bg-muted/40 p-3 text-xs">
            {!quando ? (
              <p className="text-muted-foreground">Informe a data e hora para ver as cotas aptas.</p>
            ) : isFetching ? (
              <p className="text-muted-foreground">Conferindo as cotas aptas…</p>
            ) : aptas ? (
              <div className="grid gap-1">
                <p>{aptas.length} cota(s) apta(s) nessa data: {aptas.map((id, i) => `${i}→${porId.get(id)?.quota_number ?? "?"}`).join(" · ") || "nenhuma"}</p>
                {previa && <p className="font-medium">Resultado pela regra: {previa}</p>}
                <p className="text-muted-foreground">Na homologação o banco refaz a conta com os pagamentos conciliados até lá e congela o resultado.</p>
              </div>
            ) : null}
          </div>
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
