import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Copy, ExternalLink, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { dateBR, money } from "@/lib/format";
import { NOME_MODULO } from "@/lib/consorcio/regras";
import {
  resumoDoGrupo,
  ROTULO_SITUACAO_FINANCEIRA,
  situacaoDaCota,
  type ParcelaLinha,
  type SituacaoFinanceira,
} from "@/lib/consorcio/financeiro";
import {
  baixarParcelaFn,
  cobrarParcelaFn,
  gerarParcelasDaCotaFn,
  registrarDevolucaoFn,
} from "@/services/consorcio/financeiro.functions";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/financeiro")({
  head: () => ({
    meta: [
      { title: `Financeiro — ${NOME_MODULO}` },
      { name: "description", content: "Acompanhamento das parcelas do clube do kimono, separado das mensalidades." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: FinanceiroPage,
});

interface ParcelaCompleta extends ParcelaLinha {
  id: string;
  asaas_payment_id: string | null;
  invoice_url: string | null;
  pix_copy_paste: string | null;
}
interface CotaFinanceira {
  id: string;
  group_id: string;
  quota_number: number;
  status: string;
  students: { full_name: string } | null;
  consortium_groups: { code: string; name: string } | null;
  consortium_installments: ParcelaCompleta[];
}
interface Devolucao {
  id: string;
  paid_total: number;
  retained: number;
  refund_due: number;
  refund_status: string;
  requested_at: string;
  consortium_members: { quota_number: number; students: { full_name: string } | null; consortium_groups: { code: string } | null } | null;
}

const TOM: Record<SituacaoFinanceira, Tone> = { sem_parcelas: "muted", em_dia: "success", atrasado: "danger", quitado: "gold" };
const TOM_PARCELA: Record<string, Tone> = { pago: "success", pendente: "muted", vencido: "danger", cancelado: "muted" };
const ROTULO_PARCELA: Record<string, string> = { pago: "Paga", pendente: "A vencer", vencido: "Vencida", cancelado: "Cancelada" };

const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function FinanceiroPage() {
  const qc = useQueryClient();
  const hoje = hojeBRT();
  const [grupo, setGrupo] = useState("");
  const [situacao, setSituacao] = useState<"" | SituacaoFinanceira>("");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);

  const { data: cotas, isLoading } = useQuery({
    queryKey: ["consorcio-financeiro"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_members")
        .select(
          "id, group_id, quota_number, status, students(full_name), consortium_groups(code, name), consortium_installments(id, number, due_date, amount, status, paid_amount, asaas_payment_id, invoice_url, pix_copy_paste)",
        )
        .not("status", "in", "(desistente,cancelado)")
        .order("quota_number");
      if (error) throw error;
      return data as unknown as CotaFinanceira[];
    },
  });
  const { data: devolucoes } = useQuery({
    queryKey: ["consorcio-devolucoes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_withdrawals")
        .select("id, paid_total, retained, refund_due, refund_status, requested_at, consortium_members(quota_number, students(full_name), consortium_groups(code))")
        .eq("refund_status", "pendente")
        .order("requested_at");
      if (error) throw error;
      return data as unknown as Devolucao[];
    },
  });

  const linhas = useMemo(
    () =>
      (cotas ?? [])
        .filter((c) => !grupo || c.group_id === grupo)
        .map((c) => ({ c, s: situacaoDaCota(c.consortium_installments, hoje) })),
    [cotas, grupo, hoje],
  );
  const resumo = useMemo(() => resumoDoGrupo(linhas.map((l) => l.s)), [linhas]);
  const visiveis = linhas.filter(
    ({ c, s }) =>
      (!situacao || s.situacao === situacao) &&
      (!busca.trim() || (c.students?.full_name ?? "").toLowerCase().includes(busca.trim().toLowerCase())),
  );
  const grupos = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of cotas ?? []) if (c.consortium_groups) m.set(c.group_id, `${c.consortium_groups.code} · ${c.consortium_groups.name}`);
    return [...m.entries()];
  }, [cotas]);
  const cotaAberta = cotas?.find((c) => c.id === aberta) ?? null;

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["consorcio-financeiro"] });
    void qc.invalidateQueries({ queryKey: ["consorcio-devolucoes"] });
  };

  return (
    <AppShell>
      <PageHeader
        title="Financeiro"
        description="Parcelas do clube do kimono. Fica separado das mensalidades: não afeta presença, cobrança de mensalidade nem inadimplência do aluno."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Cartao rotulo="Previsto" valor={money(resumo.previsto)} sub={`${resumo.cotas} cotas ativas`} />
        <Cartao rotulo="Arrecadado" valor={money(resumo.arrecadado)} tom="ok" sub={`${resumo.quitadas} quitadas`} />
        <Cartao rotulo="A receber" valor={money(resumo.aReceber)} sub={`${resumo.emDia} em dia`} />
        <Cartao rotulo="Em atraso" valor={money(resumo.emAtraso)} {...(resumo.emAtraso > 0 ? { tom: "alerta" as const } : {})} sub={`${resumo.atrasadas} cotas`} />
      </div>

      {!!devolucoes?.length && (
        <section className="mb-6 rounded-xl border border-warning/40 bg-warning/5 p-4">
          <h2 className="mb-2 text-sm font-semibold">Devoluções pendentes ({devolucoes.length})</h2>
          <ul className="divide-y divide-border text-sm">
            {devolucoes.map((d) => (
              <DevolucaoItem key={d.id} d={d} onFeito={atualizar} />
            ))}
          </ul>
        </section>
      )}

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Buscar por aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
        </div>
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={grupo} onChange={(e) => setGrupo(e.target.value)}>
          <option value="">Todos os grupos</option>
          {grupos.map(([id, nome]) => (
            <option key={id} value={id}>{nome}</option>
          ))}
        </select>
        <select className="h-10 rounded-md border border-border bg-background px-3 text-base md:text-sm" value={situacao} onChange={(e) => setSituacao(e.target.value as never)}>
          <option value="">Todas as situações</option>
          {(Object.keys(ROTULO_SITUACAO_FINANCEIRA) as SituacaoFinanceira[]).map((k) => (
            <option key={k} value={k}>{ROTULO_SITUACAO_FINANCEIRA[k]}</option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <Skeleton className="h-48" />
      ) : !visiveis.length ? (
        <EmptyState title="Nada por aqui" description={cotas?.length ? "Ajuste a busca ou os filtros." : "Quando houver participantes, as parcelas aparecem aqui."} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[46rem] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Cota</th>
                <th className="px-4 py-3">Aluno</th>
                <th className="px-4 py-3">Pagas</th>
                <th className="px-4 py-3">Pago</th>
                <th className="px-4 py-3">Em aberto</th>
                <th className="px-4 py-3">Próximo venc.</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {visiveis.map(({ c, s }) => (
                <tr key={c.id}>
                  <td className="num px-4 py-3 font-semibold">
                    {c.quota_number}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">{c.consortium_groups?.code}</span>
                  </td>
                  <td className="px-4 py-3 font-medium">{c.students?.full_name}</td>
                  <td className="num px-4 py-3">{s.pagas}/{s.pagas + s.emAberto}</td>
                  <td className="num px-4 py-3">{money(s.valorPago)}</td>
                  <td className="num px-4 py-3">{money(s.valorEmAberto)}</td>
                  <td className="px-4 py-3">{s.proximoVencimento ? dateBR(s.proximoVencimento) : "—"}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={TOM[s.situacao]}>{ROTULO_SITUACAO_FINANCEIRA[s.situacao]}</StatusPill>
                    {s.diasDeAtraso > 0 && <span className="ml-2 text-xs text-destructive">{s.diasDeAtraso} d</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button size="sm" variant="outline" onClick={() => setAberta(c.id)}>Parcelas</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ParcelasDialog cota={cotaAberta} hoje={hoje} onFechar={() => setAberta(null)} onMudou={atualizar} />
    </AppShell>
  );
}

function Cartao({ rotulo, valor, sub, tom }: { rotulo: string; valor: string; sub?: string; tom?: "ok" | "alerta" }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <p className="text-xs uppercase tracking-wider text-muted-foreground">{rotulo}</p>
      <p className={`num mt-1 text-2xl font-bold ${tom === "alerta" ? "text-destructive" : tom === "ok" ? "text-success" : ""}`}>{valor}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function DevolucaoItem({ d, onFeito }: { d: Devolucao; onFeito: () => void }) {
  const registrar = useServerFn(registrarDevolucaoFn);
  const [enviando, setEnviando] = useState(false);
  const marcar = async (status: "devolvido" | "dispensado") => {
    setEnviando(true);
    try {
      await registrar({ data: { withdrawalId: d.id, status } });
      toast.success(status === "devolvido" ? "Devolução registrada." : "Devolução dispensada.");
      onFeito();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível registrar.");
    } finally {
      setEnviando(false);
    }
  };
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-2">
      <div>
        <p className="font-medium">
          Cota {d.consortium_members?.quota_number} · {d.consortium_members?.students?.full_name}
          <span className="ml-2 text-xs text-muted-foreground">{d.consortium_members?.consortium_groups?.code}</span>
        </p>
        <p className="text-xs text-muted-foreground">
          Pagou {money(d.paid_total)} · retido {money(d.retained)} · desistiu em {dateBR(d.requested_at.slice(0, 10))}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <span className="num font-bold">{money(d.refund_due)}</span>
        <Button size="sm" disabled={enviando} onClick={() => marcar("devolvido")}>Marcar devolvido</Button>
      </div>
    </li>
  );
}

function ParcelasDialog({ cota, hoje, onFechar, onMudou }: { cota: CotaFinanceira | null; hoje: string; onFechar: () => void; onMudou: () => void }) {
  const cobrar = useServerFn(cobrarParcelaFn);
  const gerar = useServerFn(gerarParcelasDaCotaFn);
  const [ocupada, setOcupada] = useState<string | null>(null);
  const [baixando, setBaixando] = useState<ParcelaCompleta | null>(null);
  const parcelas = [...(cota?.consortium_installments ?? [])].sort((a, b) => a.number - b.number);

  const rodar = async (chave: string, fn: () => Promise<unknown>, ok: string) => {
    setOcupada(chave);
    try {
      await fn();
      toast.success(ok);
      onMudou();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível concluir.");
    } finally {
      setOcupada(null);
    }
  };

  return (
    <Dialog open={!!cota} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Cota {cota?.quota_number} · {cota?.students?.full_name}</DialogTitle>
          <DialogDescription>{cota?.consortium_groups?.code} · parcelas do clube do kimono</DialogDescription>
        </DialogHeader>

        {!parcelas.length ? (
          <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm">
            <p className="mb-3 text-muted-foreground">Esta cota ainda não tem parcelas.</p>
            <Button disabled={!!ocupada} onClick={() => rodar("gerar", () => gerar({ data: { memberId: cota!.id } }), "Parcelas geradas.")}>
              {ocupada === "gerar" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Gerar parcelas
            </Button>
          </div>
        ) : (
          <ul className="divide-y divide-border rounded-lg border border-border text-sm">
            {parcelas.map((p) => {
              const atrasada = (p.status === "pendente" || p.status === "vencido") && p.due_date < hoje;
              const aberta = p.status === "pendente" || p.status === "vencido";
              return (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium">
                      Parcela {p.number} <span className="num ml-2 font-normal">{money(Number(p.amount))}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">Vence {dateBR(p.due_date)}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusPill tone={atrasada ? "danger" : (TOM_PARCELA[p.status] ?? "muted")}>
                      {atrasada ? "Em atraso" : (ROTULO_PARCELA[p.status] ?? p.status)}
                    </StatusPill>
                    {aberta && !p.asaas_payment_id && p.due_date >= hoje && (
                      <Button size="sm" variant="outline" disabled={!!ocupada} onClick={() => rodar(p.id, () => cobrar({ data: { installmentId: p.id } }), "Cobrança PIX gerada.")}>
                        {ocupada === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Gerar cobrança"}
                      </Button>
                    )}
                    {aberta && p.pix_copy_paste && (
                      <Button size="icon" variant="ghost" title="Copiar PIX copia e cola" onClick={() => { void navigator.clipboard.writeText(p.pix_copy_paste!); toast.success("Código PIX copiado."); }}>
                        <Copy className="h-4 w-4" />
                      </Button>
                    )}
                    {aberta && p.invoice_url && (
                      <a href={p.invoice_url} target="_blank" rel="noreferrer" title="Abrir cobrança" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent">
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    )}
                    {aberta && <Button size="sm" onClick={() => setBaixando(p)}>Receber</Button>}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
      <BaixaDialog parcela={baixando} hoje={hoje} onFechar={() => setBaixando(null)} onFeito={() => { setBaixando(null); onMudou(); }} />
    </Dialog>
  );
}

const FORMAS = [
  ["pix", "PIX"], ["dinheiro", "Dinheiro"], ["debito", "Débito"], ["transferencia", "Transferência"], ["cartao", "Cartão"], ["boleto", "Boleto"],
] as const;

function BaixaDialog({ parcela, hoje, onFechar, onFeito }: { parcela: ParcelaCompleta | null; hoje: string; onFechar: () => void; onFeito: () => void }) {
  const baixar = useServerFn(baixarParcelaFn);
  const [forma, setForma] = useState<(typeof FORMAS)[number][0]>("pix");
  const [data, setData] = useState(hoje);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);

  const confirmar = async () => {
    if (!parcela) return;
    setEnviando(true);
    try {
      await baixar({ data: { installmentId: parcela.id, forma, pagoEm: data, nota: nota.trim() || null } });
      toast.success("Pagamento registrado.");
      setNota("");
      onFeito();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível registrar.");
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Dialog open={!!parcela} onOpenChange={(a) => !a && onFechar()}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader>
          <DialogTitle>Receber parcela {parcela?.number}</DialogTitle>
          <DialogDescription>
            {parcela ? `${money(Number(parcela.amount))} · vence ${dateBR(parcela.due_date)}.` : ""} Se havia cobrança PIX, ela é encerrada.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 text-sm">
          <label className="grid gap-1.5">
            <span className="font-medium">Forma de pagamento</span>
            <select className="h-10 rounded-md border border-border bg-background px-3" value={forma} onChange={(e) => setForma(e.target.value as never)}>
              {FORMAS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Dia em que recebeu</span>
            <Input type="date" max={hoje} value={data} onChange={(e) => setData(e.target.value)} />
          </label>
          <label className="grid gap-1.5">
            <span className="font-medium">Observação (opcional)</span>
            <Textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onFechar} disabled={enviando}>Voltar</Button>
          <Button onClick={confirmar} disabled={enviando || !data}>
            {enviando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Confirmar recebimento
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
