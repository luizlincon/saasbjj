import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  AlertTriangle,
  TrendingUp,
  CheckCircle2,
   Clock3,
  ScanFace,
  ArrowUpRight,
  BellRing,
  Store,
  ArrowRight,
} from "lucide-react";
import { AppShell, PageHeader, EmptyState } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { money, dateBR, daysBetween, hojeISO } from "@/lib/format";
import { STUDENT_STATUS, beltLabel, weekdaysLabel } from "@/lib/checkmat";
import { upgradeSuggestion } from "@/lib/billing";
import { resumirParcelas, type ResumoParcelas, type SituacaoParcela } from "@/lib/parcelas";
import { FotoPerfilDialog } from "@/components/alunos/FotoPerfilEditor";
import { salvarFotoAlunoFn } from "@/services/aluno-foto.functions";
import { toast } from "sonner";
import { contarAlunos, resumoFinanceiro } from "@/lib/painel";
import {
  incluiHoje,
  periodoDe,
  periodoDoMes,
  periodoPersonalizado,
  rotuloPresencas,
  rotuloPrevisao,
  type Periodo,
  type TipoPeriodo,
} from "@/lib/periodo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useNaoIdentificados } from "@/components/biometrics/useNaoIdentificados";
import { doDia } from "@/components/biometrics/nao-identificados";
import { Skeleton } from "@/components/ui/skeleton";
import { AvisosProfessorCard } from "@/components/avisos/AvisosProfessorCard";
import { useServerFn } from "@tanstack/react-start";
import { BotaoCheckin } from "@/components/frequencia/BotaoCheckin";
import { CartaoEvolucao } from "@/components/frequencia/CartaoEvolucao";
import { minhaEvolucao } from "@/services/frequencia.functions";

export const Route = createFileRoute("/_authenticated/painel")({
  head: () => ({
    meta: [
      { title: "Painel — Progressive BJJ" },
      { name: "description", content: "Visão geral da academia Progressive / Checkmat." },
      { property: "og:title", content: "Painel — Progressive BJJ" },
      { property: "og:description", content: "Visão geral da academia Progressive / Checkmat." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: PainelPage,
});

function PainelPage() {
  const { isAdmin, isTeacher, isAdminMaster, loading } = useAuth();

  return (
    <AppShell>
      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-10 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-28 w-full" />
            ))}
          </div>
        </div>
      ) : (isAdmin || isAdminMaster) ? (
        <AdminDashboard />
      ) : isTeacher ? (
        <TeacherDashboard />
      ) : (
        <StudentDashboard />
      )}
    </AppShell>
  );
}

/* ---------------- ADMIN ---------------- */

function AdminDashboard() {
  const today = hojeISO();
  const naoIdentificados = useNaoIdentificados().lista;

  // O painel SEMPRE abre no mês atual (o estado não é guardado em lugar nenhum). O filtro vale só enquanto a tela está aberta.
  const [tipo, setTipo] = useState<TipoPeriodo>("mes");
  const [de, setDe] = useState(() => periodoDoMes(today).inicio);
  const [ate, setAte] = useState(() => periodoDoMes(today).fim);
  const periodo: Periodo | null = tipo === "personalizado" ? periodoPersonalizado(de, ate) : periodoDe(tipo, today);
  // Datas inválidas no personalizado: segue mostrando o último período válido (o mês atual) e avisa no filtro.
  const periodoAtivo: Periodo = periodo ?? periodoDoMes(today);

  const { data, isLoading } = useQuery({
    queryKey: ["admin-dashboard", today, periodoAtivo.inicio, periodoAtivo.fim],
    queryFn: async () => {
      const { inicio, fim } = periodoAtivo;
      const [studentsRaw, charges, attendancePeriod, attendanceToday] = await Promise.all([
        supabase.from("students").select("status"),
        // Cobranças com vencimento no período e toda dívida em aberto, de qualquer mês (para o total vencido).
        supabase
          .from("charges")
          .select("amount, due_date, status")
          .or(`and(due_date.gte.${inicio},due_date.lte.${fim}),status.in.(vencido,pendente)`),
        supabase.from("attendance").select("id", { count: "exact", head: true }).gte("attended_on", inicio).lte("attended_on", fim),
        supabase.from("attendance").select("id", { count: "exact", head: true }).eq("attended_on", today),
      ]);

      if (studentsRaw.error) throw studentsRaw.error;
      if (charges.error) throw charges.error;

      const alunos = contarAlunos(studentsRaw.data ?? []);
      const fin = resumoFinanceiro(charges.data ?? [], today, periodoAtivo);

      return {
        active: alunos.ativos,
        overdue: alunos.inadimplentes,
        fin,
        attendancePeriod: attendancePeriod.count ?? 0,
        attendanceToday: attendanceToday.count ?? 0,
      };
    },
  });

  const { isAdmin, isAdminMaster } = useAuth();
  // Leads (matrícula não paga e aula experimental): só a administração enxerga (RLS); para o professor a contagem é 0.
  const { data: leadsAbertos } = useQuery({
    queryKey: ["leads-abertos"],
    queryFn: async () => {
      const { count } = await supabase.from("leads").select("id", { count: "exact", head: true }).in("status", ["novo", "contatado"]);
      return count ?? 0;
    },
  });
  const { data: opportunities } = useQuery({
    queryKey: ["upgrade-opportunities"],
    queryFn: async () => {
      const since = hojeISO(new Date(Date.now() - 7 * 86_400_000));
      const { data: rows, error } = await supabase
        .from("enrollments")
        .select("student_id, students(full_name), plans(code, name)")
        .eq("status", "ativa");
      if (error) throw error;
      const { data: att } = await supabase
        .from("attendance")
        .select("student_id")
        .gte("attended_on", since);

      const counts = new Map<string, number>();
      (att ?? []).forEach((a) => counts.set(a.student_id, (counts.get(a.student_id) ?? 0) + 1));

      return (rows ?? [])
        .map((r) => {
          const freq = counts.get(r.student_id) ?? 0;
          const sug = upgradeSuggestion(r.plans?.code ?? "", freq);
          if (!sug) return null;
          return { id: r.student_id, name: r.students?.full_name ?? "Aluno", reason: sug.reason, suggest: sug.suggest };
        })
        .filter(Boolean) as { id: string; name: string; reason: string; suggest: string }[];
    },
  });

  const { data: overdueList } = useQuery({
    queryKey: ["overdue-preview"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("charges")
        .select("id, amount, due_date, students(id, full_name)")
        .in("status", ["vencido", "pendente"])
        .lt("due_date", hojeISO())
        .order("due_date")
        .limit(5);
      if (error) throw error;
      return data;
    },
  });

  return (
    <>
      <PageHeader
        title="Painel da academia"
        description="A situação completa da Progressive em poucos segundos."
      />
      <AvisosProfessorCard somenteSemProfessor />

      <FiltroPeriodo
        tipo={tipo}
        aoMudarTipo={(novo) => {
          setTipo(novo);
          if (novo === "personalizado") {
            // Começa no mês atual; a pessoa ajusta as datas.
            setDe(periodoDoMes(today).inicio);
            setAte(periodoDoMes(today).fim);
          }
        }}
        de={de}
        ate={ate}
        aoMudarDatas={(novoDe, novoAte) => {
          setDe(novoDe);
          setAte(novoAte);
        }}
        valido={periodo !== null}
        rotulo={periodoAtivo.rotulo}
      />

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <MetricCard
              label="Alunos ativos"
              value={String(data?.active ?? 0)}
              icon={Users}
              to="/alunos"
              hint="Hoje · em dia e inadimplentes (treinando)"
            />
            <MetricCard
              label="Inadimplentes"
              value={String(data?.overdue ?? 0)}
              icon={AlertTriangle}
              tone="danger"
              to="/inadimplencia"
              hint="Hoje · alunos com mensalidade em atraso"
            />
            <MetricCard
              label={rotuloPresencas(periodoAtivo.tipo)}
              value={String(data?.attendancePeriod ?? 0)}
              icon={CheckCircle2}
              to="/turmas"
              hint={
                incluiHoje(periodoAtivo, today)
                  ? `Hoje: ${data?.attendanceToday ?? 0} · reconhecimento, chamada e lançamento manual`
                  : "Reconhecimento, chamada e lançamento manual"
              }
            />
            <MetricCard
              label="Oportunidades"
              value={String((opportunities?.length ?? 0) + (leadsAbertos ?? 0))}
              icon={TrendingUp}
              tone="gold"
              {...(isAdmin || isAdminMaster ? { to: "/oportunidades" } : {})}
              hint={`${opportunities?.length ?? 0} de upgrade (alunos treinando acima do plano) · ${leadsAbertos ?? 0} lead(s): matrícula não paga ou aula experimental`}
            />
            <MetricCard
              label={rotuloPrevisao(periodoAtivo.tipo)}
              value={money(data?.fin.receita)}
              icon={TrendingUp}
              to="/financeiro"
              hint="Recebido + a vencer + vencido do período"
            />
            <MetricCard
              label="Recebido"
              value={money(data?.fin.recebido)}
              icon={CheckCircle2}
              tone="success"
              hint="Pago, com vencimento no período"
            />
            <MetricCard label="A vencer" value={money(data?.fin.aVencer)} icon={Clock3} hint="Ainda no prazo, com vencimento no período" />
            <MetricCard
              label="Vencido"
              value={money(data?.fin.vencidoPeriodo)}
              icon={AlertTriangle}
              tone="danger"
              to="/inadimplencia"
              hint={
                (data?.fin.vencidoTotal ?? 0) > (data?.fin.vencidoPeriodo ?? 0)
                  ? `Atrasado no período. Dívida total, de todos os meses: ${money(data?.fin.vencidoTotal)}`
                  : "Atrasado, com vencimento no período"
              }
            />
            <MetricCard
              label="Não identificados hoje"
              value={naoIdentificados.isError ? "—" : String(doDia(naoIdentificados.data?.itens ?? [], today).length)}
              icon={ScanFace}
              to="/nao-identificados"
              hint={naoIdentificados.isError ? "Serviço de reconhecimento indisponível" : "Hoje · rostos sem reconhecer; ficam 24 h para conferência"}
            />
          </div>

          <div className="mt-8 grid gap-5 lg:grid-cols-2">
            <section className="rounded-lg border border-border bg-card">
              <header className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-lg">Cobranças em atraso</h2>
                <Link to="/inadimplencia" className="text-xs font-semibold text-accent">
                  Ver todas
                </Link>
              </header>
              {overdueList?.length ? (
                <ul className="divide-y divide-border">
                  {overdueList.map((c) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{c.students?.full_name}</p>
                        <p className="text-xs text-muted-foreground">
                          Venceu em {dateBR(c.due_date)} · {daysBetween(c.due_date)} dias
                        </p>
                      </div>
                      <span className="num text-sm text-destructive">{money(c.amount)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                  Nenhuma cobrança em atraso. Academia em dia.
                </p>
              )}
            </section>

            <section className="rounded-lg border border-border bg-card">
              <header className="flex items-center justify-between border-b border-border px-5 py-4">
                <h2 className="text-lg">Oportunidades de upgrade</h2>
                <BellRing className="h-4 w-4 text-gold" />
              </header>
              {opportunities?.length ? (
                <ul className="divide-y divide-border">
                  {opportunities.slice(0, 5).map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{o.name}</p>
                        <p className="text-xs text-muted-foreground">{o.reason}</p>
                      </div>
                      <StatusPill tone="gold">{o.suggest}</StatusPill>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-5 py-10 text-center text-sm text-muted-foreground">
                  Nenhuma oportunidade identificada no momento.
                </p>
              )}
            </section>
          </div>
        </>
      )}
    </>
  );
}

const OPCOES_PERIODO: ReadonlyArray<{ tipo: TipoPeriodo; texto: string }> = [
  { tipo: "mes", texto: "Mês atual" },
  { tipo: "mes_anterior", texto: "Mês anterior" },
  { tipo: "ano", texto: "Ano" },
  { tipo: "personalizado", texto: "Personalizado" },
];

/** Escolha do período do painel. Sempre abre no mês atual; o período personalizado tem as duas datas. */
function FiltroPeriodo({
  tipo,
  aoMudarTipo,
  de,
  ate,
  aoMudarDatas,
  valido,
  rotulo,
}: {
  tipo: TipoPeriodo;
  aoMudarTipo: (t: TipoPeriodo) => void;
  de: string;
  ate: string;
  aoMudarDatas: (de: string, ate: string) => void;
  valido: boolean;
  rotulo: string;
}) {
  return (
    <section aria-label="Período do painel" className="mb-6 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="eyebrow mr-2 text-muted-foreground">Período</span>
        {OPCOES_PERIODO.map((o) => (
          <Button
            key={o.tipo}
            type="button"
            size="sm"
            variant={tipo === o.tipo ? "default" : "outline"}
            aria-pressed={tipo === o.tipo}
            onClick={() => aoMudarTipo(o.tipo)}
          >
            {o.texto}
          </Button>
        ))}
        <span className="ml-auto text-sm font-medium" data-testid="periodo-rotulo">
          {rotulo}
        </span>
      </div>

      {tipo === "personalizado" && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-xs text-muted-foreground">
            De
            <Input type="date" value={de} onChange={(e) => aoMudarDatas(e.target.value, ate)} className="w-40" />
          </label>
          <label className="grid gap-1 text-xs text-muted-foreground">
            Até
            <Input type="date" value={ate} onChange={(e) => aoMudarDatas(de, e.target.value)} className="w-40" />
          </label>
          {!valido && (
            <p role="alert" className="text-sm text-destructive">
              Datas inválidas: o início precisa ser antes do fim. Mostrando o mês atual.
            </p>
          )}
        </div>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        O período vale para presenças e valores. Alunos ativos, inadimplentes, oportunidades e não identificados mostram sempre a
        situação de hoje.
      </p>
    </section>
  );
}

function MetricCard({
  label,
  value,
  icon: Icon,
  tone = "default",
  to,
  hint,
}: {
  label: string;
  value: string;
  icon: typeof Users;
  tone?: "default" | "danger" | "success" | "gold";
  to?: string;
  hint?: string;
}) {
  const toneClass =
    tone === "danger"
      ? "text-destructive"
      : tone === "success"
        ? "text-accent"
        : tone === "gold"
          ? "text-gold-foreground"
          : "text-foreground";

  const content = (
    <div className="h-full rounded-lg border border-border bg-card p-5 transition-shadow hover:shadow-elevate">
      <div className="flex items-center justify-between">
        <span className="eyebrow text-muted-foreground">{label}</span>
        <Icon className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className={`num mt-3 text-3xl ${toneClass}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      {to && (
        <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-accent">
          Abrir <ArrowUpRight className="h-3 w-3" />
        </span>
      )}
    </div>
  );

  return to ? (
    <Link to={to} className="block">
      {content}
    </Link>
  ) : (
    content
  );
}

/* ---------------- PROFESSOR ---------------- */

function TeacherDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ["teacher-dashboard"],
    queryFn: async () => {
      const { data: classes, error } = await supabase
        .from("classes")
        .select("id, name, weekdays, start_time, end_time, class_enrollments(student_id, active)")
        .eq("active", true);
      if (error) throw error;
      return classes;
    },
  });

  return (
    <>
      <PageHeader title="Minhas turmas" description="Acompanhe seus alunos e registre a evolução." />
      <AvisosProfessorCard />
      {isLoading ? (
        <Skeleton className="h-40 w-full" />
      ) : data?.length ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((c) => (
            <Link
              key={c.id}
              to="/turmas"
              className="rounded-lg border border-border bg-card p-5 transition-shadow hover:shadow-elevate"
            >
              <p className="num text-2xl">{c.start_time.slice(0, 5)}</p>
              <p className="mt-2 font-semibold">{c.name}</p>
              <p className="mt-1 text-sm text-muted-foreground">{weekdaysLabel(c.weekdays)}</p>
              <p className="eyebrow mt-4 text-accent">
                {c.class_enrollments.filter((e) => e.active).length} alunos
              </p>
            </Link>
          ))}
        </div>
      ) : (
        <EmptyState
          title="Você ainda não tem turmas"
          description="Assim que a administração vincular turmas ao seu perfil, elas aparecem aqui."
        />
      )}
    </>
  );
}

/* ---------------- ALUNO / RESPONSÁVEL ---------------- */

function StudentDashboard() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ["student-dashboard", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data: students, error } = await supabase
        .from("students")
        .select("id, full_name, status, belt, degree, is_minor, photo_url, enrollments(id, status, due_day, plans(name))")
        .order("full_name");
      if (error) throw error;
      const ids = (students ?? []).map((s) => s.id);
      const { data: charges } = ids.length
        ? await supabase
            .from("charges")
            .select("id, student_id, amount, due_date, status, description")
            .in("student_id", ids)
            .order("due_date", { ascending: false })
            .limit(60)
        : { data: [] };
      return { students: students ?? [], charges: charges ?? [] };
    },
  });

  const qc = useQueryClient();
  const salvarFoto = useServerFn(salvarFotoAlunoFn);
  const [fotoDe, setFotoDe] = useState<string | null>(null);
  const buscarEvolucao = useServerFn(minhaEvolucao);
  const { data: evolucoes } = useQuery({
    queryKey: ["minha-evolucao", user?.id],
    enabled: !!user,
    queryFn: () => buscarEvolucao(),
  });

  if (isLoading) return <Skeleton className="h-48 w-full" />;

  if (!data?.students.length) {
    return (
      <EmptyState
        title="Nenhuma matrícula vinculada"
        description="Sua conta ainda não está ligada a um aluno. Conclua sua matrícula ou fale com a recepção."
        action={
          <Link
            to="/matricula"
            search={{ plano: "" }}
            className="rounded-md bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            Fazer matrícula
          </Link>
        }
      />
    );
  }

  return (
    <>
      <PageHeader title="Minha conta" description="Seus treinos, sua evolução e suas cobranças." />
      <div className="space-y-6">
        <BotaoCheckin alunos={data.students.map((s) => ({ id: s.id, nome: s.full_name }))} />
        {data.students.map((s) => {
          const info = STUDENT_STATUS[s.status];
          const evolucao = evolucoes?.find((e) => e.studentId === s.id);
          const doAluno = data.charges.filter((c) => c.student_id === s.id);
          const pending = doAluno.filter((c) => c.status === "vencido" || c.status === "pendente");
          const resumo = resumirParcelas(doAluno, hojeISO());
          return (
            <section key={s.id} className="rounded-lg border border-border bg-card">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setFotoDe(s.id)}
                    className="relative h-14 w-14 shrink-0 overflow-hidden rounded-full border border-border bg-muted/20"
                    aria-label={`Alterar a foto de ${s.full_name}`}
                    title="Alterar foto"
                  >
                    {s.photo_url ? (
                      <img src={s.photo_url} alt={s.full_name} className="h-full w-full object-cover" />
                    ) : (
                      <span className="flex h-full w-full items-center justify-center text-[10px] uppercase tracking-wide text-muted-foreground">Foto</span>
                    )}
                  </button>
                  <div>
                    <h2 className="flex items-center gap-2 text-xl">
                      {s.full_name}
                      {s.is_minor && <StatusPill tone="gold">Kids</StatusPill>}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {beltLabel(s.belt, s.degree)} · {s.enrollments[0]?.plans?.name ?? "Sem plano ativo"}
                    </p>
                    <button type="button" onClick={() => setFotoDe(s.id)} className="text-xs text-muted-foreground underline underline-offset-4">
                      {s.photo_url ? "Trocar foto" : "Enviar minha foto"}
                    </button>
                  </div>
                </div>
                <StatusPill tone={info.tone}>{info.label}</StatusPill>
              </header>
              <div className="space-y-4 px-5 py-4">
                {evolucao && (
                  <CartaoEvolucao
                    titulo="Minha jornada de faixa"
                    belt={evolucao.belt}
                    degree={evolucao.degree}
                    evolucao={evolucao.evolucao}
                    presencasNoAno={evolucao.presencasNoAno}
                  />
                )}
                <ResumoFinanceiroAluno resumo={resumo} nome={s.full_name} alunoId={s.id} menor={s.is_minor} />
                {resumo.proxima === null && resumo.total === 0 && pending.length === 0 && (
                  <p className="text-sm text-muted-foreground">Nenhuma cobrança em aberto. Bom treino!</p>
                )}
              </div>
            </section>
          );
        })}
        <Link
          to="/loja"
          className="group flex items-center justify-between gap-4 rounded-3xl border border-border bg-card p-5 transition-shadow hover:shadow-elevate"
        >
          <div className="flex items-center gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Store className="h-6 w-6" />
            </span>
            <div>
              <p className="eyebrow text-muted-foreground">+Progressive Shop</p>
              <p className="text-base font-semibold">Camisetas e kimonos da equipe</p>
              <p className="text-xs text-muted-foreground">Peça pelo celular, pague no PIX e retire na academia.</p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </Link>
      </div>
      <FotoPerfilDialog
        aberto={!!fotoDe}
        onFechar={() => setFotoDe(null)}
        fotoAtual={data.students.find((s) => s.id === fotoDe)?.photo_url ?? null}
        onSalvar={async (foto) => {
          await salvarFoto({ data: { studentId: fotoDe!, foto } });
          await qc.invalidateQueries({ queryKey: ["student-dashboard"] });
          toast.success(foto ? "Foto atualizada." : "Foto removida.");
        }}
      />
    </>
  );
}

const ROTULO_PARCELA: Record<SituacaoParcela, { texto: string; classe: string }> = {
  paga: { texto: "Paga · mês em dia", classe: "text-emerald-500" },
  vencida: { texto: "Vencida", classe: "font-semibold text-destructive" },
  em_aberto: { texto: "Em aberto", classe: "text-muted-foreground" },
};

/** Cartão da mensalidade: clicável (vai à tela de pagamento do aluno) quando há cobrança em aberto. */
function CartaoMensalidade({ aberto, alunoId, children }: { aberto: boolean; alunoId: string; children: ReactNode }) {
  if (!aberto) return <div className="rounded-md border border-border bg-muted/20 p-4">{children}</div>;
  return (
    <Link
      to="/regularizacao"
      hash={`aluno-${alunoId}`}
      className="group flex items-center justify-between gap-3 rounded-md border border-border bg-muted/20 p-4 transition-colors hover:border-primary/60 hover:bg-muted/40"
    >
      <div>{children}</div>
      <span className="flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
        Ver e pagar
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

/**
 * Cobranças do aluno como fatura de cartão: "parcela 1/12". Em aberto (dentro do prazo) é cor comum; vermelho só para
 * vencida (pendência de verdade); paga em verde.
 */
function ResumoFinanceiroAluno({ resumo, nome, alunoId, menor }: { resumo: ResumoParcelas; nome: string; alunoId: string; menor: boolean }) {
  if (resumo.total === 0) return null;
  const { proxima } = resumo;
  const emDia = resumo.vencidas === 0;
  return (
    <div className="space-y-3">
      {resumo.vencidas > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/5 p-4">
          <div>
            <p className="text-sm font-semibold text-destructive">{menor ? "Pendência financeira do aluno" : "Você tem pendência financeira"}</p>
            <p className="text-xs text-muted-foreground">
              {resumo.vencidas} parcela(s) vencida(s){proxima ? ` · a mais antiga venceu em ${dateBR(proxima.vencimento)}` : ""}
            </p>
          </div>
          {/* Leva direto ao bloco deste aluno: cada um tem o próprio PIX. */}
          <Link to="/regularizacao" hash={`aluno-${alunoId}`} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            Regularizar {nome.split(" ")[0]}
          </Link>
        </div>
      )}
      {emDia && (
        // Com cobrança em aberto o cartão leva ao pagamento (PIX, cartão, segunda via); sem nada a pagar fica só o texto.
        <CartaoMensalidade aberto={!!proxima} alunoId={alunoId}>
          <p className="text-sm font-semibold">
            {resumo.pagas > 0 && <span className="text-emerald-500">Pagamento em dia · </span>}
            {resumo.parcelado ? `${resumo.pagas}/${resumo.total} parcelas pagas` : proxima ? "Mensalidade em aberto" : "Mensalidade paga"}
          </p>
          {proxima ? (
            <p className="text-xs text-muted-foreground">
              Próxima: {resumo.parcelado ? `parcela ${proxima.numero}/${resumo.total} · ` : ""}
              {money(proxima.valor)} · vence em {dateBR(proxima.vencimento)}
            </p>
          ) : (
            <p className="text-xs text-muted-foreground">Nenhuma cobrança em aberto. Bom treino!</p>
          )}
        </CartaoMensalidade>
      )}
      {resumo.parcelado && (
        <details className="rounded-md border border-border">
          <summary className="cursor-pointer px-4 py-2.5 text-sm text-muted-foreground">Ver as {resumo.total} parcelas</summary>
          <ul className="divide-y divide-border border-t border-border text-sm">
            {resumo.parcelas.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span>
                  {p.numero}/{resumo.total} · {dateBR(p.vencimento)}
                </span>
                <span className="flex items-center gap-3">
                  <span>{money(p.valor)}</span>
                  <span className={ROTULO_PARCELA[p.situacao].classe}>{ROTULO_PARCELA[p.situacao].texto}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
