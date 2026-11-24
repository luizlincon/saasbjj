import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { NOME_MODULO, ROTULO_SITUACAO_ENTREGA, type SituacaoEntrega } from "@/lib/consorcio/regras";
import { diasEntreDatas, ROTULO_SITUACAO_FINANCEIRA, situacaoDaCota, type ParcelaLinha } from "@/lib/consorcio/financeiro";
import { dataCsv, paraCsv, reais, type Celula } from "@/lib/consorcio/csv";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/relatorios")({
  head: () => ({
    meta: [
      { title: `Relatórios — ${NOME_MODULO}` },
      { name: "description", content: "Relatórios do clube do kimono para baixar em planilha." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: RelatoriosPage,
});

type Tabela = { colunas: string[]; linhas: Celula[][] };
type Filtros = { grupo: string; de: string; ate: string; hoje: string };
type Linha = Record<string, any>;

const ROTULO_PARCELA: Record<string, string> = { pago: "Paga", pendente: "A vencer", vencido: "Vencida", cancelado: "Cancelada" };
const nome = (m: Linha | null | undefined) => (m?.["students"]?.["full_name"] as string | undefined) ?? "";
const grupoDe = (m: Linha | null | undefined) => (m?.["consortium_groups"]?.["code"] as string | undefined) ?? "";

/** Cada relatório sabe buscar os seus dados e montar a tabela. */
const RELATORIOS: { id: string; titulo: string; descricao: string; carregar: (f: Filtros) => Promise<Tabela> }[] = [
  {
    id: "arrecadacao",
    titulo: "Arrecadação",
    descricao: "Todos os pagamentos recebidos, com forma e origem (PIX automático do Asaas ou baixa manual). Período pela data do pagamento.",
    carregar: async (f) => {
      let q = supabase
        .from("consortium_payments")
        .select("paid_at, amount, method, source, note, consortium_installments(number, consortium_members(quota_number, group_id, students(full_name), consortium_groups(code)))")
        .order("paid_at");
      if (f.de) q = q.gte("paid_at", `${f.de}T00:00:00-03:00`);
      if (f.ate) q = q.lte("paid_at", `${f.ate}T23:59:59-03:00`);
      const { data, error } = await q;
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((p) => !f.grupo || p["consortium_installments"]?.["consortium_members"]?.["group_id"] === f.grupo)
        .map((p) => {
          const m = p["consortium_installments"]?.["consortium_members"];
          return [dataCsv(p["paid_at"]), grupoDe(m), m?.["quota_number"], nome(m), p["consortium_installments"]?.["number"], p["method"], p["source"] === "asaas" ? "Automático" : "Manual", reais(p["amount"]), p["note"]] as Celula[];
        });
      return { colunas: ["Data", "Grupo", "Cota", "Participante", "Parcela", "Forma", "Origem", "Valor", "Observação"], linhas };
    },
  },
  {
    id: "parcelas",
    titulo: "Parcelas",
    descricao: "Todas as parcelas com situação. Período pelo vencimento.",
    carregar: async (f) => {
      let q = supabase
        .from("consortium_installments")
        .select("number, due_date, amount, status, paid_at, paid_amount, consortium_members(quota_number, group_id, students(full_name), consortium_groups(code))")
        .order("due_date");
      if (f.de) q = q.gte("due_date", f.de);
      if (f.ate) q = q.lte("due_date", f.ate);
      const { data, error } = await q;
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((p) => !f.grupo || p["consortium_members"]?.["group_id"] === f.grupo)
        .map((p) => {
          const atrasada = (p["status"] === "pendente" || p["status"] === "vencido") && p["due_date"] < f.hoje;
          return [grupoDe(p["consortium_members"]), p["consortium_members"]?.["quota_number"], nome(p["consortium_members"]), p["number"], dataCsv(p["due_date"]), reais(p["amount"]), atrasada ? "Em atraso" : ROTULO_PARCELA[p["status"]] ?? p["status"], dataCsv(p["paid_at"]), p["paid_amount"] === null ? "" : reais(p["paid_amount"])] as Celula[];
        });
      return { colunas: ["Grupo", "Cota", "Participante", "Parcela", "Vencimento", "Valor", "Situação", "Pago em", "Valor pago"], linhas };
    },
  },
  {
    id: "inadimplencia",
    titulo: "Inadimplência",
    descricao: "Parcelas vencidas e não pagas, com dias de atraso e telefone do pagador para cobrança.",
    carregar: async (f) => {
      let q = supabase
        .from("consortium_installments")
        .select("number, due_date, amount, status, consortium_members(quota_number, group_id, students(full_name, phone), guardians:payer_guardian_id(full_name, phone), consortium_groups(code))")
        .in("status", ["pendente", "vencido"])
        .lt("due_date", f.hoje)
        .order("due_date");
      if (f.de) q = q.gte("due_date", f.de);
      if (f.ate) q = q.lte("due_date", f.ate);
      const { data, error } = await q;
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((p) => !f.grupo || p["consortium_members"]?.["group_id"] === f.grupo)
        .map((p) => {
          const m = p["consortium_members"];
          const pagador = m?.["guardians"] ?? m?.["students"];
          return [grupoDe(m), m?.["quota_number"], nome(m), pagador?.["full_name"], pagador?.["phone"], p["number"], dataCsv(p["due_date"]), reais(p["amount"]), diasEntreDatas(p["due_date"], f.hoje)] as Celula[];
        });
      return { colunas: ["Grupo", "Cota", "Participante", "Pagador", "Telefone", "Parcela", "Vencimento", "Valor", "Dias de atraso"], linhas };
    },
  },
  {
    id: "participantes",
    titulo: "Participantes",
    descricao: "Cotas ativas com kimono, adesão, aceite do regulamento e situação financeira.",
    carregar: async (f) => {
      const { data, error } = await supabase
        .from("consortium_members")
        .select("quota_number, group_id, status, joined_at, kimono_model, kimono_size, kimono_color, regulation_accepted_at, students(full_name, phone), consortium_groups(code, unit), consortium_installments(number, due_date, amount, status, paid_amount)")
        .order("quota_number");
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((m) => !f.grupo || m["group_id"] === f.grupo)
        .map((m) => {
          const s = situacaoDaCota(m["consortium_installments"] as ParcelaLinha[], f.hoje);
          return [m["consortium_groups"]?.["code"], m["consortium_groups"]?.["unit"], m["quota_number"], m["students"]?.["full_name"], m["students"]?.["phone"], m["kimono_model"], m["kimono_size"], m["kimono_color"], dataCsv(m["joined_at"]), dataCsv(m["regulation_accepted_at"]), m["status"], ROTULO_SITUACAO_FINANCEIRA[s.situacao], reais(s.valorPago), reais(s.valorEmAberto)] as Celula[];
        });
      return { colunas: ["Grupo", "Unidade", "Cota", "Participante", "Telefone", "Modelo", "Tamanho", "Cor", "Adesão", "Regulamento aceito em", "Situação da cota", "Situação financeira", "Pago", "Em aberto"], linhas };
    },
  },
  {
    id: "contemplacoes",
    titulo: "Contemplações",
    descricao: "Histórico das apurações, com resultado e cota contemplada. Período pela data da apuração.",
    carregar: async (f) => {
      let q = supabase
        .from("consortium_draws")
        .select("reference, authority, drawn_at, result, status, homologated_at, group_id, consortium_groups(code), consortium_members:winner_member_id(quota_number, students(full_name))")
        .order("drawn_at");
      if (f.de) q = q.gte("drawn_at", `${f.de}T00:00:00-03:00`);
      if (f.ate) q = q.lte("drawn_at", `${f.ate}T23:59:59-03:00`);
      const { data, error } = await q;
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((d) => !f.grupo || d["group_id"] === f.grupo)
        .map((d) => [d["consortium_groups"]?.["code"], d["reference"], d["authority"], dataCsv(d["drawn_at"]), d["result"], d["consortium_members"]?.["quota_number"], d["consortium_members"]?.["students"]?.["full_name"], d["status"] === "homologada" ? "Homologada" : "Rascunho", dataCsv(d["homologated_at"])] as Celula[]);
      return { colunas: ["Grupo", "Referência", "Fonte", "Data", "Resultado", "Cota contemplada", "Participante", "Situação", "Homologada em"], linhas };
    },
  },
  {
    id: "entregas",
    titulo: "Entregas",
    descricao: "Situação de cada kimono: contemplação, autorização e entrega.",
    carregar: async (f) => {
      const { data, error } = await supabase
        .from("consortium_deliveries")
        .select("status, contemplated_at, authorized_at, delivered_at, consortium_members(quota_number, group_id, kimono_model, kimono_size, kimono_color, students(full_name), consortium_groups(code))")
        .order("created_at");
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((e) => !f.grupo || e["consortium_members"]?.["group_id"] === f.grupo)
        .map((e) => {
          const m = e["consortium_members"];
          return [grupoDe(m), m?.["quota_number"], nome(m), m?.["kimono_model"], m?.["kimono_size"], m?.["kimono_color"], ROTULO_SITUACAO_ENTREGA[e["status"] as SituacaoEntrega], dataCsv(e["contemplated_at"]), dataCsv(e["authorized_at"]), dataCsv(e["delivered_at"])] as Celula[];
        });
      return { colunas: ["Grupo", "Cota", "Participante", "Modelo", "Tamanho", "Cor", "Situação", "Contemplada em", "Autorizada em", "Entregue em"], linhas };
    },
  },
  {
    id: "desistencias",
    titulo: "Desistências e devoluções",
    descricao: "Quanto cada desistente pagou, o que ficou retido e o que deve ser (ou já foi) devolvido. Período pela data da desistência.",
    carregar: async (f) => {
      let q = supabase
        .from("consortium_withdrawals")
        .select("requested_at, group_id, paid_total, free_period, retained, refund_due, refund_status, refunded_at, note, consortium_members(quota_number, students(full_name), consortium_groups(code))")
        .order("requested_at");
      if (f.de) q = q.gte("requested_at", `${f.de}T00:00:00-03:00`);
      if (f.ate) q = q.lte("requested_at", `${f.ate}T23:59:59-03:00`);
      const { data, error } = await q;
      if (error) throw error;
      const linhas = ((data ?? []) as Linha[])
        .filter((w) => !f.grupo || w["group_id"] === f.grupo)
        .map((w) => [grupoDe(w["consortium_members"]), w["consortium_members"]?.["quota_number"], nome(w["consortium_members"]), dataCsv(w["requested_at"]), reais(w["paid_total"]), w["free_period"] ? "Sim" : "Não", reais(w["retained"]), reais(w["refund_due"]), w["refund_status"], dataCsv(w["refunded_at"]), w["note"]] as Celula[]);
      return { colunas: ["Grupo", "Cota", "Participante", "Desistiu em", "Total pago", "Sem custo", "Retido", "A devolver", "Devolução", "Devolvido em", "Observação"], linhas };
    },
  },
];

const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function RelatoriosPage() {
  const [id, setId] = useState(RELATORIOS[0]!.id);
  const [grupo, setGrupo] = useState("");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [baixando, setBaixando] = useState(false);
  const rel = RELATORIOS.find((r) => r.id === id)!;
  const filtros: Filtros = { grupo, de, ate, hoje: hojeBRT() };

  const { data: grupos } = useQuery({
    queryKey: ["consorcio-grupos-relatorio"],
    queryFn: async () => {
      const { data, error } = await supabase.from("consortium_groups").select("id, code, name").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const { data: tabela, isFetching, error } = useQuery({
    queryKey: ["consorcio-relatorio", id, grupo, de, ate],
    queryFn: () => rel.carregar(filtros),
  });

  const baixar = () => {
    if (!tabela) return;
    setBaixando(true);
    try {
      const blob = new Blob([paraCsv(tabela.colunas, tabela.linhas)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `clube-do-kimono-${id}-${filtros.hoje}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      toast.error("Não foi possível gerar o arquivo.");
    } finally {
      setBaixando(false);
    }
  };

  return (
    <AppShell>
      <PageHeader title="Relatórios" description="Escolha o relatório, filtre se quiser e baixe em planilha (CSV, abre direto no Excel)." />

      <div className="mb-3 flex flex-wrap gap-2">
        {RELATORIOS.map((r) => (
          <button
            key={r.id}
            type="button"
            onClick={() => setId(r.id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold ${id === r.id ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground"}`}
          >
            {r.titulo}
          </button>
        ))}
      </div>
      <p className="mb-4 text-sm text-muted-foreground">{rel.descricao}</p>

      <div className="mb-5 flex flex-wrap items-end gap-3">
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
          <option value="">Todos os grupos</option>
          {grupos?.map((g) => <option key={g.id} value={g.id}>{g.code} · {g.name}</option>)}
        </select>
        <label className="grid gap-0.5 text-xs text-muted-foreground">De<Input type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label className="grid gap-0.5 text-xs text-muted-foreground">Até<Input type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <Button onClick={baixar} disabled={!tabela || !tabela.linhas.length || baixando}>
          {baixando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Baixar CSV
        </Button>
        {isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </div>

      {error ? (
        <p className="text-sm text-destructive">Não foi possível carregar este relatório.</p>
      ) : tabela && !tabela.linhas.length ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">Nenhum registro com esses filtros.</p>
      ) : tabela ? (
        <>
          <p className="mb-2 text-xs text-muted-foreground">{tabela.linhas.length} registro(s){tabela.linhas.length > 100 ? " — mostrando os 100 primeiros; o arquivo traz todos" : ""}</p>
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full min-w-[40rem] text-xs">
              <thead className="border-b border-border text-left uppercase tracking-wider text-muted-foreground">
                <tr>{tabela.colunas.map((c) => <th key={c} className="px-3 py-2">{c}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-border">
                {tabela.linhas.slice(0, 100).map((l, i) => (
                  <tr key={i}>{l.map((c, j) => <td key={j} className="px-3 py-2">{typeof c === "number" ? String(c).replace(".", ",") : (c ?? "")}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </AppShell>
  );
}
