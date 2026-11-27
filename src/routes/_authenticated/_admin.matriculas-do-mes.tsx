import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Loader2, MessageCircle, Send, X } from "lucide-react";
import { AppShell, EmptyState, PageHeader } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/integrations/supabase/client";
import { reenviarBoasVindasFn } from "@/services/matriculas-do-mes.functions";
import { dateBR, money } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  ETAPAS,
  etapasConcluidas,
  intervaloDoMes,
  linkWhatsApp,
  nomeDoMes,
  origemDaMatricula,
  proximaAcao,
  resumoDaJornada,
  ROTULO_BOAS_VINDAS,
  ROTULO_ORIGEM,
  situacaoBoasVindas,
  somarMes,
  type Jornada,
  type OrigemMatricula,
} from "@/lib/matriculas-do-mes";

export const Route = createFileRoute("/_authenticated/_admin/matriculas-do-mes")({
  head: () => ({
    meta: [
      { title: "Matrículas do mês — Progressive BJJ" },
      { name: "description", content: "Quem entrou no mês e como foi a experiência depois do pagamento." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MatriculasDoMesPage,
});

interface Linha {
  enrollmentId: string;
  studentId: string;
  nome: string;
  plano: string;
  valor: number;
  criadaEm: string;
  telefone: string | null;
  emailDeLogin: string | null;
  origem: OrigemMatricula;
  pagoEm: string | null;
  jornada: Jornada;
}

/** Data e hora exatas (Brasília), ex.: 24/11/2026 às 14:32. */
const dataHora = (iso: string) => {
  const d = new Date(iso);
  const dia = d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
  const hora = d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
  return `${dia} às ${hora}`;
};
const mesAtualBRT = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
const ids = <T,>(lista: T[], f: (x: T) => string | null | undefined) => [...new Set(lista.map(f).filter((x): x is string => !!x))];

async function carregar(mes: string): Promise<Linha[]> {
  const { inicio, fim } = intervaloDoMes(mes);
  const { data: mats, error } = await supabase
    .from("enrollments")
    .select("id, student_id, status, monthly_amount, created_at, payer_guardian_id, plans(name), students(full_name, phone, user_id, email)")
    .gte("created_at", inicio)
    .lt("created_at", fim)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const matriculas = (mats ?? []) as unknown as Array<{
    id: string; student_id: string; status: string; monthly_amount: number; created_at: string; payer_guardian_id: string | null;
    plans: { name: string } | null; students: { full_name: string; phone: string | null; user_id: string | null; email: string | null } | null;
  }>;
  if (matriculas.length === 0) return [];
  const alunos = ids(matriculas, (m) => m.student_id);
  const responsaveis = ids(matriculas, (m) => m.payer_guardian_id);

  const [cobr, avisos, rostos, presencas, resp] = await Promise.all([
    supabase.from("charges").select("enrollment_id, status, paid_at, origin, notes").in("enrollment_id", matriculas.map((m) => m.id)),
    supabase.from("notificacoes").select("student_id, canal, status").eq("tipo", "matricula_confirmada").in("student_id", alunos),
    supabase.from("facial_profiles").select("student_id").eq("active", true).in("student_id", alunos),
    // Só a partir do mês da matrícula (o 1º treino depois de entrar): sem isso, o histórico antigo de quem já treinava
    // passava do limite de 1000 linhas da API e alunos ficavam sem "Já treinou".
    supabase.from("attendance").select("student_id, attended_on").in("student_id", alunos).gte("attended_on", inicio.slice(0, 10)).order("attended_on", { ascending: true }).limit(5000),
    responsaveis.length
      ? supabase.from("guardians").select("id, user_id, phone, email").in("id", responsaveis)
      : Promise.resolve({ data: [] as Array<{ id: string; user_id: string | null; phone: string | null; email: string | null }>, error: null }),
  ]);
  for (const r of [cobr, avisos, rostos, presencas, resp]) if (r.error) throw r.error;

  const cobrancasPor = new Map<string, Array<{ status: string; paid_at: string | null; origin: string | null; notes: string | null }>>();
  for (const c of cobr.data ?? []) cobrancasPor.set(c.enrollment_id!, [...(cobrancasPor.get(c.enrollment_id!) ?? []), c]);
  const avisosPor = new Map<string, Array<{ canal: string; status: string }>>();
  for (const a of avisos.data ?? []) avisosPor.set(a.student_id!, [...(avisosPor.get(a.student_id!) ?? []), a]);
  const comRosto = new Set((rostos.data ?? []).map((r) => r.student_id));
  const primeiro = new Map<string, string>();
  for (const p of presencas.data ?? []) if (!primeiro.has(p.student_id)) primeiro.set(p.student_id, p.attended_on);
  const respPor = new Map((resp.data ?? []).map((g) => [g.id, g]));

  return matriculas.map((m) => {
    const cobrancas = cobrancasPor.get(m.id) ?? [];
    const pagas = cobrancas.filter((c) => c.status === "pago" && c.paid_at).sort((a, b) => a.paid_at!.localeCompare(b.paid_at!));
    const responsavel = m.payer_guardian_id ? respPor.get(m.payer_guardian_id) : undefined;
    return {
      enrollmentId: m.id,
      studentId: m.student_id,
      nome: m.students?.full_name ?? "Aluno",
      plano: m.plans?.name ?? "",
      valor: Number(m.monthly_amount),
      criadaEm: m.created_at,
      telefone: m.students?.phone || responsavel?.phone || null,
      emailDeLogin: responsavel?.email || m.students?.email || null,
      origem: origemDaMatricula(cobrancas),
      pagoEm: pagas[0]?.paid_at ?? null,
      jornada: {
        pago: m.status === "ativa" || pagas.length > 0,
        boasVindas: situacaoBoasVindas(avisosPor.get(m.student_id) ?? []),
        acessoCriado: !!(m.students?.user_id || responsavel?.user_id),
        rostoCadastrado: comRosto.has(m.student_id),
        primeiroTreino: primeiro.get(m.student_id) ?? null,
      },
    };
  });
}

function MatriculasDoMesPage() {
  const [mes, setMes] = useState(mesAtualBRT);
  const [verMassa, setVerMassa] = useState(false);
  const { data, isLoading, isError, error } = useQuery({ queryKey: ["matriculas-do-mes", mes], queryFn: () => carregar(mes) });
  const qc = useQueryClient();
  const reenviarFn = useServerFn(reenviarBoasVindasFn);
  const [reenviando, setReenviando] = useState<string | null>(null);
  const reenviar = async (studentId: string) => {
    setReenviando(studentId);
    try {
      const r = await reenviarFn({ data: { studentId } });
      toast.success(r.naFila > 0 ? "Boas-vindas de volta na fila: sai em até 15 minutos." : "As boas-vindas já foram entregues ou já estão na fila.");
      void qc.invalidateQueries({ queryKey: ["matriculas-do-mes"] });
    } catch (e) {
      toast.error((e as Error).message || "Não consegui reenviar.");
    } finally {
      setReenviando(null);
    }
  };

  const todas = data ?? [];
  const massa = todas.filter((l) => l.origem === "massa").length;
  const lista = useMemo(() => todas.filter((l) => verMassa || l.origem !== "massa"), [todas, verMassa]);
  const resumo = resumoDaJornada(lista.map((l) => l.jornada));
  const completas = lista.filter((l) => etapasConcluidas(l.jornada) === ETAPAS.length).length;

  return (
    <AppShell>
      <PageHeader
        title="Matrículas do mês"
        description="Quem entrou e como está a experiência depois do pagamento: boas-vindas, acesso ao portal, rosto cadastrado e primeiro treino."
      />

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-md border border-border">
          <button type="button" aria-label="Mês anterior" className="flex h-10 w-10 items-center justify-center hover:bg-muted/40" onClick={() => setMes((m) => somarMes(m, -1))}>
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-40 px-2 text-center text-sm font-medium capitalize">{nomeDoMes(mes)}</span>
          <button type="button" aria-label="Próximo mês" className="flex h-10 w-10 items-center justify-center hover:bg-muted/40 disabled:opacity-40" disabled={mes >= mesAtualBRT()} onClick={() => setMes((m) => somarMes(m, 1))}>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        {massa > 0 && (
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={verMassa} onChange={(e) => setVerMassa(e.target.checked)} className="h-4 w-4" />
            Mostrar o cadastro em massa ({massa} alunos que já treinavam)
          </label>
        )}
      </div>

      {isLoading ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <EmptyState title="Não consegui carregar as matrículas" description={(error as Error)?.message ?? "Tente de novo."} />
      ) : lista.length === 0 ? (
        <EmptyState title={`Nenhuma matrícula nova em ${nomeDoMes(mes)}`} {...(massa ? { description: "Só houve o cadastro em massa neste mês. Marque a opção acima para ver." } : {})} />
      ) : (
        <>
          <section aria-label="Resumo" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">Entraram</p>
              <p className="font-display text-3xl tabular-nums">{lista.length}</p>
              <p className="text-xs text-muted-foreground">{completas} com a jornada completa</p>
            </div>
            {resumo.map((r) => (
              <div key={r.rotulo} className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs text-muted-foreground">{r.rotulo}</p>
                <p className="font-display text-3xl tabular-nums">
                  {r.feitos}
                  <span className="text-base text-muted-foreground">/{r.total}</span>
                </p>
                <div className="mt-2 h-1.5 overflow-hidden rounded bg-muted/40" aria-hidden>
                  <div className="h-full bg-success" style={{ width: `${r.total ? (r.feitos / r.total) * 100 : 0}%` }} />
                </div>
              </div>
            ))}
          </section>

          <ul className="grid gap-3">
            {lista.map((l) => {
              const acao = proximaAcao(l.jornada);
              const primeiroNome = l.nome.split(/\s+/)[0] ?? "";
              const zap = linkWhatsApp(
                l.telefone,
                l.jornada.primeiroTreino
                  ? `Olá, ${primeiroNome}! Aqui é da Progressive. Como estão sendo os primeiros treinos? Queremos saber se está tudo certo com você.`
                  : `Olá, ${primeiroNome}! Seja bem-vindo(a) à Progressive! Sua matrícula está confirmada. Quando vai ser o seu primeiro treino? Estamos te esperando.`,
              );
              return (
                <li key={l.enrollmentId} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link to="/alunos/$id" params={{ id: l.studentId }} className="font-medium hover:underline">{l.nome}</Link>
      <p className="text-xs text-muted-foreground">
                        {ROTULO_ORIGEM[l.origem]} · {l.plano}{l.valor ? ` · ${money(l.valor)}/mês` : ""}
                      </p>
                      <p className="mt-1 text-sm">
                        <span className="text-muted-foreground">Cadastro: </span>
                        <span className="font-medium tabular-nums">{dataHora(l.criadaEm)}</span>
                        {l.pagoEm && (
                          <>
                            <span className="text-muted-foreground"> · Pagamento: </span>
                            <span className="font-medium tabular-nums">{dataHora(l.pagoEm)}</span>
                          </>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Usuário (login): {l.emailDeLogin ?? "sem e-mail cadastrado"}
                      </p>
                    </div>
                    <StatusPill tone={etapasConcluidas(l.jornada) === ETAPAS.length ? "success" : l.jornada.pago ? "warning" : "danger"}>
                      {etapasConcluidas(l.jornada)}/{ETAPAS.length} etapas
                    </StatusPill>
                  </div>

                  <ol className="mt-3 flex flex-wrap gap-2" aria-label="Jornada do aluno">
                    {ETAPAS.map((e) => {
                      const ok = e.ok(l.jornada);
                      const texto =
                        e.chave === "boasVindas" ? ROTULO_BOAS_VINDAS[l.jornada.boasVindas]
                        : e.chave === "primeiroTreino" && l.jornada.primeiroTreino ? `1º treino em ${dateBR(l.jornada.primeiroTreino)}`
                        : e.rotulo;
                      return (
                        <li key={e.chave} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs", ok ? "border-success/40 bg-success/10 text-success" : "border-border text-muted-foreground")}>
                          {ok ? <Check className="h-3.5 w-3.5" aria-hidden /> : <X className="h-3.5 w-3.5" aria-hidden />}
                          <span className="sr-only">{ok ? "Feito:" : "Pendente:"}</span>
                          {texto}
                        </li>
                      );
                    })}
                  </ol>

                  {(acao || zap) && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <p className="text-sm">{acao ? <><span className="text-muted-foreground">Próximo passo: </span>{acao}</> : <span className="text-success">Jornada completa</span>}</p>
                      <div className="flex flex-wrap gap-2">
                      {l.jornada.pago && (l.jornada.boasVindas === "falhou" || l.jornada.boasVindas === "nao_enviada") && (
                        <button type="button" disabled={reenviando === l.studentId} onClick={() => void reenviar(l.studentId)} className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted/40 disabled:opacity-60">
                          {reenviando === l.studentId ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
                          Reenviar boas-vindas
                        </button>
                      )}
                      {zap && (
                        <a href={zap} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 rounded-md border border-border px-3 py-1.5 text-sm hover:bg-muted/40">
                          <MessageCircle className="h-4 w-4" aria-hidden />
                          {l.jornada.primeiroTreino ? "Perguntar como está" : "Dar boas-vindas"}
                        </a>
                      )}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </AppShell>
  );
}
