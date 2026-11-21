import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { money } from "@/lib/format";
import { NOME_MODULO, ROTULO_SITUACAO_ENTREGA, SITUACAO_ENTREGA, type SituacaoEntrega } from "@/lib/consorcio/regras";
import { ROTULO_SITUACAO_FINANCEIRA, type ParcelaLinha, type SituacaoFinanceira } from "@/lib/consorcio/financeiro";
import { calcularDashboard, type CotaDash } from "@/lib/consorcio/dashboard";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/dashboard")({
  head: () => ({
    meta: [
      { title: `Dashboard — ${NOME_MODULO}` },
      { name: "description", content: "Indicadores do clube do kimono." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DashboardPage,
});

interface LinhaCota {
  id: string;
  student_id: string;
  group_id: string;
  consortium_groups: { code: string; status: string; unit: string; total_amount: number; admin_fee_amount: number } | null;
  consortium_installments: ParcelaLinha[];
  consortium_deliveries: { status: SituacaoEntrega } | { status: SituacaoEntrega }[] | null;
}

const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function DashboardPage() {
  const hoje = hojeBRT();
  const [unidade, setUnidade] = useState("");
  const [grupo, setGrupo] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [situacao, setSituacao] = useState<"" | SituacaoFinanceira>("");

  const { data, isLoading } = useQuery({
    queryKey: ["consorcio-dashboard"],
    queryFn: async () => {
      const [{ data: cotas, error: e1 }, { data: apur, error: e2 }] = await Promise.all([
        supabase
          .from("consortium_members")
          .select(
            "id, student_id, group_id, consortium_groups(code, status, unit, total_amount, admin_fee_amount), consortium_installments(number, due_date, amount, status, paid_amount), consortium_deliveries(status)",
          )
          .not("status", "in", "(desistente,cancelado)"),
        supabase.from("consortium_draws").select("group_id").eq("status", "homologada"),
      ]);
      if (e1) throw e1;
      if (e2) throw e2;
      return { cotas: cotas as unknown as LinhaCota[], apuracoes: (apur ?? []) as { group_id: string }[] };
    },
  });

  const cotas: CotaDash[] = useMemo(
    () =>
      (data?.cotas ?? []).map((m) => {
        const ent = Array.isArray(m.consortium_deliveries) ? m.consortium_deliveries[0] : m.consortium_deliveries;
        return {
          id: m.id,
          studentId: m.student_id,
          groupId: m.group_id,
          groupCode: m.consortium_groups?.code ?? "",
          groupStatus: m.consortium_groups?.status ?? "",
          unit: m.consortium_groups?.unit ?? "",
          totalAmount: Number(m.consortium_groups?.total_amount ?? 0),
          feeAmount: Number(m.consortium_groups?.admin_fee_amount ?? 0),
          parcelas: m.consortium_installments,
          entrega: ent?.status ?? null,
        };
      }),
    [data],
  );
  const porGrupo = useMemo(() => {
    const r: Record<string, number> = {};
    for (const a of data?.apuracoes ?? []) r[a.group_id] = (r[a.group_id] ?? 0) + 1;
    return r;
  }, [data]);
  const unidades = [...new Set(cotas.map((c) => c.unit).filter(Boolean))];
  const grupos = [...new Map(cotas.map((c) => [c.groupId, c.groupCode])).entries()];

  const r = useMemo(
    () => calcularDashboard(cotas, porGrupo, { unidade, grupo, de, ate, situacao }, hoje),
    [cotas, porGrupo, unidade, grupo, de, ate, situacao, hoje],
  );

  return (
    <AppShell>
      <PageHeader title="Dashboard" description="Visão geral do clube do kimono. Os filtros valem para todos os indicadores; o período usa o vencimento das parcelas." />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={unidade} onChange={(e) => setUnidade(e.target.value)}>
          <option value="">Todas as unidades</option>
          {unidades.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
          <option value="">Todos os grupos</option>
          {grupos.map(([id, code]) => <option key={id} value={id}>{code}</option>)}
        </select>
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={situacao} onChange={(e) => setSituacao(e.target.value as never)}>
          <option value="">Todas as situações</option>
          {(Object.keys(ROTULO_SITUACAO_FINANCEIRA) as SituacaoFinanceira[]).map((k) => <option key={k} value={k}>{ROTULO_SITUACAO_FINANCEIRA[k]}</option>)}
        </select>
        <label className="grid gap-0.5 text-xs text-muted-foreground">Vencimento de<Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="grid gap-0.5 text-xs text-muted-foreground">até<Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
      </div>

      {isLoading ? (
        <Skeleton className="h-64" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <Indicador rotulo="Grupos ativos" valor={String(r.gruposAtivos)} />
            <Indicador rotulo="Participantes" valor={String(r.participantes)} sub="alunos distintos" />
            <Indicador rotulo="Cotas" valor={String(r.cotas)} sub="ativas" />
            <Indicador rotulo="Valor contratado" valor={money(r.valorContratado)} />
            <Indicador rotulo="Total recebido" valor={money(r.totalRecebido)} tom="ok" />
            <Indicador rotulo="Total em aberto" valor={money(r.totalEmAberto)} />
            <Indicador rotulo="Taxa administrativa" valor={money(r.taxaAdministrativaContratada)} sub={`${money(r.taxaAdministrativaRecebida)} já recebida`} />
            <Indicador rotulo="Contemplações" valor={String(r.contemplacoes)} sub="apurações homologadas" />
            <Indicador rotulo="Entregas" valor={String(r.entregas)} sub="kimonos entregues" />
            <Indicador rotulo="Inadimplência" valor={`${String(r.inadimplenciaPct).replace(".", ",")}%`} sub={`${money(r.inadimplenciaValor)} · ${r.cotasInadimplentes} cotas`} tom={r.inadimplenciaValor > 0 ? "alerta" : "ok"} />
          </div>

          <section className="mt-6 rounded-xl border border-border bg-card p-4">
            <h2 className="mb-3 text-sm font-semibold">Entregas por etapa</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {SITUACAO_ENTREGA.map((s) => (
                <div key={s}>
                  <p className="text-xs text-muted-foreground">{ROTULO_SITUACAO_ENTREGA[s]}</p>
                  <p className="num text-xl font-bold">{r.entregasPorEtapa[s]}</p>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
    </AppShell>
  );
}

function Indicador({ rotulo, valor, sub, tom }: { rotulo: string; valor: string; sub?: string; tom?: "ok" | "alerta" }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{rotulo}</p>
      <p className={`num mt-1 text-2xl font-bold ${tom === "alerta" ? "text-destructive" : tom === "ok" ? "text-success" : ""}`}>{valor}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}
