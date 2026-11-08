import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill, type Tone } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { dateBR } from "@/lib/format";
import {
  NOME_MODULO,
  podeAvancarEntrega,
  ROTULO_SITUACAO_ENTREGA,
  SITUACAO_ENTREGA,
  type SituacaoEntrega,
} from "@/lib/consorcio/regras";
import { situacaoDaCota, type ParcelaLinha } from "@/lib/consorcio/financeiro";

export const Route = createFileRoute("/_authenticated/_admin/consorcio/entregas")({
  head: () => ({
    meta: [
      { title: `Entregas — ${NOME_MODULO}` },
      { name: "description", content: "Controle de entrega dos kimonos." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EntregasPage,
});

interface Entrega {
  id: string;
  status: SituacaoEntrega;
  contemplated_at: string | null;
  authorized_at: string | null;
  delivered_at: string | null;
  notes: string | null;
  consortium_members: {
    id: string;
    quota_number: number;
    status: string;
    kimono_model: string | null;
    kimono_size: string | null;
    kimono_color: string | null;
    students: { full_name: string } | null;
    consortium_groups: { code: string; name: string; unit: string } | null;
    consortium_installments: ParcelaLinha[];
  } | null;
}

const TOM: Record<SituacaoEntrega, Tone> = {
  aguardando_contemplacao: "muted",
  contemplado: "warning",
  em_validacao: "warning",
  liberado: "gold",
  entregue: "success",
};
const ACAO: Partial<Record<SituacaoEntrega, string>> = {
  contemplado: "Iniciar validação",
  em_validacao: "Liberar para entrega",
  liberado: "Registrar entrega",
};
const hojeBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

function EntregasPage() {
  const qc = useQueryClient();
  const { user } = useAuth();
  const hoje = hojeBRT();
  const [situacao, setSituacao] = useState<"" | SituacaoEntrega>("");
  const [busca, setBusca] = useState("");
  const [confirmar, setConfirmar] = useState<Entrega | null>(null);
  const [nota, setNota] = useState("");
  const [salvando, setSalvando] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["consorcio-entregas"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("consortium_deliveries")
        .select(
          "id, status, contemplated_at, authorized_at, delivered_at, notes, consortium_members(id, quota_number, status, kimono_model, kimono_size, kimono_color, students(full_name), consortium_groups(code, name, unit), consortium_installments(number, due_date, amount, status, paid_amount))",
        )
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as Entrega[];
    },
  });

  const contagem = useMemo(() => {
    const c = Object.fromEntries(SITUACAO_ENTREGA.map((s) => [s, 0])) as Record<SituacaoEntrega, number>;
    for (const e of data ?? []) if (e.consortium_members && !["desistente", "cancelado"].includes(e.consortium_members.status)) c[e.status]++;
    return c;
  }, [data]);

  const lista = (data ?? []).filter((e) => {
    const m = e.consortium_members;
    if (!m || ["desistente", "cancelado"].includes(m.status)) return false;
    if (situacao && e.status !== situacao) return false;
    const q = busca.trim().toLowerCase();
    return !q || (m.students?.full_name ?? "").toLowerCase().includes(q);
  });

  const avancar = async () => {
    if (!confirmar) return;
    const proximo = SITUACAO_ENTREGA[SITUACAO_ENTREGA.indexOf(confirmar.status) + 1]!;
    setSalvando(true);
    const { error } = await supabase
      .from("consortium_deliveries")
      .update({
        status: proximo,
        ...(proximo === "liberado" ? { authorized_by: user?.id ?? null } : {}),
        ...(proximo === "entregue" ? { delivered_by: user?.id ?? null } : {}),
        ...(nota.trim() ? { notes: nota.trim() } : {}),
      })
      .eq("id", confirmar.id);
    setSalvando(false);
    if (error) return void toast.error(error.message);
    toast.success(`Entrega: ${ROTULO_SITUACAO_ENTREGA[proximo]}.`);
    setConfirmar(null);
    setNota("");
    void qc.invalidateQueries({ queryKey: ["consorcio-entregas"] });
  };

  const atraso = confirmar?.consortium_members
    ? situacaoDaCota(confirmar.consortium_members.consortium_installments, hoje)
    : null;

  return (
    <AppShell>
      <PageHeader
        title="Entregas"
        description="Acompanhe cada kimono da contemplação até a entrega. A etapa só avança na ordem, e fica registrado quem autorizou e quem entregou."
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
        {SITUACAO_ENTREGA.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setSituacao(situacao === s ? "" : s)}
            className={`rounded-xl border p-3 text-left ${situacao === s ? "border-primary bg-primary/5" : "border-border bg-card"}`}
          >
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{ROTULO_SITUACAO_ENTREGA[s]}</p>
            <p className="num mt-1 text-2xl font-bold">{contagem[s]}</p>
          </button>
        ))}
      </div>

      <div className="mb-5 relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input className="pl-9" placeholder="Buscar por aluno" value={busca} onChange={(e) => setBusca(e.target.value)} />
      </div>

      {isLoading ? (
        <Skeleton className="h-40" />
      ) : !lista.length ? (
        <EmptyState title="Nenhuma entrega aqui" description={data?.length ? "Ajuste a busca ou o filtro." : "As entregas aparecem quando há participantes no grupo."} />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full min-w-[52rem] text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Cota</th>
                <th className="px-4 py-3">Participante</th>
                <th className="px-4 py-3">Grupo</th>
                <th className="px-4 py-3">Kimono</th>
                <th className="px-4 py-3">Contemplação</th>
                <th className="px-4 py-3">Autorização</th>
                <th className="px-4 py-3">Entrega</th>
                <th className="px-4 py-3">Situação</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {lista.map((e) => {
                const m = e.consortium_members!;
                return (
                  <tr key={e.id}>
                    <td className="num px-4 py-3 font-semibold">{m.quota_number}</td>
                    <td className="px-4 py-3 font-medium">{m.students?.full_name}</td>
                    <td className="px-4 py-3">
                      <p className="num text-xs text-muted-foreground">{m.consortium_groups?.code}</p>
                      <p>{m.consortium_groups?.unit}</p>
                    </td>
                    <td className="px-4 py-3">{[m.kimono_model, m.kimono_size, m.kimono_color].filter(Boolean).join(" · ") || "—"}</td>
                    <td className="px-4 py-3">{e.contemplated_at ? dateBR(e.contemplated_at) : "—"}</td>
                    <td className="px-4 py-3">{e.authorized_at ? dateBR(e.authorized_at.slice(0, 10)) : "—"}</td>
                    <td className="px-4 py-3">{e.delivered_at ? dateBR(e.delivered_at.slice(0, 10)) : "—"}</td>
                    <td className="px-4 py-3"><StatusPill tone={TOM[e.status]}>{ROTULO_SITUACAO_ENTREGA[e.status]}</StatusPill></td>
                    <td className="px-4 py-3 text-right">
                      {ACAO[e.status] && podeAvancarEntrega(e.status, SITUACAO_ENTREGA[SITUACAO_ENTREGA.indexOf(e.status) + 1]!) && (
                        <Button size="sm" onClick={() => setConfirmar(e)}>{ACAO[e.status]}</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={!!confirmar} onOpenChange={(a) => !a && setConfirmar(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>{confirmar ? ACAO[confirmar.status] : ""}</DialogTitle>
            <DialogDescription>
              Cota {confirmar?.consortium_members?.quota_number} · {confirmar?.consortium_members?.students?.full_name}. O seu usuário fica
              registrado como responsável por esta etapa.
            </DialogDescription>
          </DialogHeader>
          {atraso && atraso.situacao === "atrasado" && (
            <p className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs">
              Atenção: esta cota está em atraso ({atraso.vencidas} parcela(s) vencida(s)). Confira com o financeiro antes de liberar o kimono.
            </p>
          )}
          <label className="grid gap-1.5 text-sm">
            <span className="font-medium">Observação (opcional)</span>
            <Textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmar(null)} disabled={salvando}>Voltar</Button>
            <Button onClick={avancar} disabled={salvando}>
              {salvando ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
