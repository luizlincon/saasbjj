import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowLeft, MessageCircle, Award, CalendarCheck2, Banknote, Ban, Camera, AlertTriangle, CheckCircle2, CalendarClock, PencilLine } from "lucide-react";
import { AppShell } from "@/components/layout/AppShell";
import { StatusPill } from "@/components/StatusPill";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { markAttendance as markAttendanceApi } from "@/services/attendance";
import { financialStatus } from "@/services/students";
import { StudentBiometrics } from "@/components/biometrics/StudentBiometrics";
import { CartaoEvolucao } from "@/components/frequencia/CartaoEvolucao";
import { brtParts } from "@/lib/brt";
import { BaixaManualDialog, type CobrancaParaBaixa } from "@/components/financeiro/BaixaManualDialog";
import { CancelarCobrancaDialog, type CobrancaParaCancelar } from "@/components/financeiro/CancelarCobrancaDialog";
import { MudarValorDialog, type AlvoDoValor } from "@/components/financeiro/MudarValorDialog";
import { BaixaMesesDialog, type AlvoDaBaixaDeMeses } from "@/components/financeiro/BaixaMesesDialog";
import { PREFIXO_TAXA_MATRICULA } from "@/lib/billing";
import { MudarVencimentoDialog, type CobrancaParaVencimento } from "@/components/financeiro/MudarVencimentoDialog";
import { BotaoCobrarWhatsapp } from "@/components/financeiro/BotaoCobrarWhatsapp";
import { semCanceladasSubstituidas } from "@/lib/cobrancas-visiveis";
import { MatriculaAcoes } from "@/components/alunos/MatriculaAcoes";
import { CancelamentoMatricula } from "@/components/alunos/CancelamentoMatricula";
import { FormaPagamentoAdmin } from "@/components/cartao/FormaPagamentoAdmin";
import { DescontoMatricula } from "@/components/alunos/DescontoMatricula";
import { FotoPerfilDialog } from "@/components/alunos/FotoPerfilEditor";
import { AcessoAoPortal } from "@/components/alunos/AcessoAoPortal";
import { EditarCadastroAluno } from "@/components/alunos/EditarCadastroAluno";
import { salvarFotoAlunoFn } from "@/services/aluno-foto.functions";
import { carregarEvolucao } from "@/lib/frequencia/carregar-evolucao";
import {
  STUDENT_STATUS,
  BELTS,
  GRAU_MAXIMO,
  faixasDoGrupo,
  grupoPorIdade,
  idadeEmAnos,
  BELT_SWATCH,
  beltLabel,
  CHARGE_STATUS,
  type Belt,
} from "@/lib/checkmat";
import { dateBR, hojeISO, money, maskPhone, ageFrom, toISODate } from "@/lib/format";
import { situacaoDaCobranca } from "@/lib/parcelas";
import { renderTemplate, whatsappLink } from "@/lib/whatsapp";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/_staff/alunos/$id")({
  head: () => ({
    meta: [
      { title: "Ficha do aluno — FlowFight Academy" },
      { name: "description", content: "Ficha completa do aluno: presenças, graduação e financeiro." },
      { property: "og:title", content: "Ficha do aluno — FlowFight Academy" },
      { property: "og:description", content: "Presenças, graduação e financeiro do aluno." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AlunoDetalhe,
});

const FORMA_ROTULO: Record<string, string> = {
  pix: "PIX",
  dinheiro: "Dinheiro",
  debito: "Débito",
  transferencia: "Transferência",
  cartao_credito: "Cartão de crédito",
};

function AlunoDetalhe() {
  const { id } = Route.useParams();
  const { isAdmin, isAdminMaster, isTeacher, pode } = useAuth();
  const qc = useQueryClient();
  const staff = isAdmin || isTeacher;
  const [baixa, setBaixa] = useState<CobrancaParaBaixa | null>(null);
  const [cancelando, setCancelando] = useState<CobrancaParaCancelar | null>(null);
  const [mudandoVencimento, setMudandoVencimento] = useState<CobrancaParaVencimento | null>(null);
  const [mudandoValor, setMudandoValor] = useState<AlvoDoValor | null>(null);
  const [baixandoMeses, setBaixandoMeses] = useState<AlvoDaBaixaDeMeses | null>(null);
  const [fotoAberta, setFotoAberta] = useState(false);
  const salvarFoto = useServerFn(salvarFotoAlunoFn);
  const hojeBRT = brtParts(new Date()).todayISO;

  const { data, isLoading } = useQuery({
    queryKey: ["student", id],
    queryFn: async () => {
      const [student, enrollments, attendance, charges, graduations, guardians, travas] = await Promise.all([
        supabase.from("students").select("*").eq("id", id).maybeSingle(),
        supabase
          .from("enrollments")
          .select("id, status, due_day, cycle, monthly_amount, start_date, plans(name, code)")
          .eq("student_id", id)
          .order("start_date", { ascending: false }),
        supabase
          .from("attendance")
          .select("id, attended_on, source, classes(name)")
          .eq("student_id", id)
          .order("attended_on", { ascending: false })
          .limit(30),
        supabase
          .from("charges")
          .select("id, amount, due_date, status, description, invoice_url, payment_method, paid_at, enrollment_id, product_id")
          .eq("student_id", id)
          .order("due_date", { ascending: false })
          .limit(60),
        supabase
          .from("graduations")
          .select("id, belt, degree, graduated_on, notes")
          .eq("student_id", id)
          .order("graduated_on", { ascending: false }),
        supabase
          .from("guardian_students")
          .select("relationship, is_payer, guardians(full_name, phone, email)")
          .eq("student_id", id),
        // Só a administração enxerga (RLS); para os demais volta vazio.
        supabase
          .from("matricula_travas")
          .select("enrollment_id, travada_em, motivo")
          .eq("student_id", id)
          .is("destravada_em", null),
      ]);
      if (student.error) throw student.error;
      return {
        student: student.data,
        enrollments: enrollments.data ?? [],
        attendance: attendance.data ?? [],
        charges: charges.data ?? [],
        graduations: graduations.data ?? [],
        guardians: guardians.data ?? [],
        travas: travas.data ?? [],
      };
    },
  });

  const markAttendance = useMutation({
    mutationFn: () => markAttendanceApi({ studentId: id }),
    onSuccess: (r) => {
      if (!r.criada) toast.info("Presença de hoje já registrada.");
      else if (r.pendencia) toast.warning(`Presença registrada${r.turma ? ` (${r.turma})` : ""}. Aluno com pendência: avise a recepção.`);
      else toast.success(r.turma ? `Presença registrada na turma ${r.turma}.` : "Presença registrada (avulsa, sem turma).");
      void qc.invalidateQueries({ queryKey: ["student", id] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (isLoading) {
    return (
      <AppShell>
        <Skeleton className="h-40 w-full" />
      </AppShell>
    );
  }

  const s = data?.student;
  if (!s) {
    return (
      <AppShell>
        <p className="text-sm text-muted-foreground">Aluno não encontrado.</p>
      </AppShell>
    );
  }

  const info = STUDENT_STATUS[s.status];
  const payer = data.guardians.find((g) => g.is_payer)?.guardians;
  const contactPhone = payer?.phone ?? s.phone;

  return (
    <AppShell>
      <Link to="/alunos" className="mb-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary">
        <ArrowLeft className="h-4 w-4" /> Voltar para alunos
      </Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-card p-6">
        <div className="flex items-start gap-4">
          {staff && (
            <button
              type="button"
              onClick={() => setFotoAberta(true)}
              className="group relative h-20 w-20 shrink-0 overflow-hidden rounded-full border-2 border-border bg-muted"
              title="Alterar foto do perfil"
              aria-label="Alterar foto do perfil"
            >
              {s.photo_url ? (
                <img src={s.photo_url} alt={s.full_name} className="h-full w-full object-cover" />
              ) : (
                <span className="flex h-full w-full items-center justify-center text-2xl font-semibold text-muted-foreground">
                  {s.full_name.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span className="absolute inset-x-0 bottom-0 flex justify-center bg-black/55 py-0.5 text-white opacity-0 transition-opacity group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                <Camera className="h-3.5 w-3.5" />
              </span>
            </button>
          )}
          <span
            className="mt-1 h-12 w-3 rounded-full border border-border"
            style={{ background: BELT_SWATCH[s.belt] }}
            aria-hidden
          />
          <div>
            <h1 className="font-display text-3xl leading-tight">{s.full_name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {beltLabel(s.belt, s.degree)}
              {s.birth_date && ` · ${ageFrom(s.birth_date)} anos`}
              {contactPhone && ` · ${maskPhone(contactPhone)}`}
            </p>
            {payer && (
              <p className="mt-1 text-xs text-muted-foreground">
                Responsável financeiro: {payer.full_name}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={info.tone}>{info.label}</StatusPill>
          {isAdminMaster && <EditarCadastroAluno aluno={{ id, full_name: s.full_name, phone: s.phone, birth_date: s.birth_date }} />}
          {staff && (
            <>
              <Button size="sm" onClick={() => markAttendance.mutate()} disabled={markAttendance.isPending}>
                <CalendarCheck2 className="mr-2 h-4 w-4" /> Presença de hoje
              </Button>
              {contactPhone && (
                <Button size="sm" variant="outline" asChild>
                  <a
                    href={
                      whatsappLink(
                        contactPhone,
                        renderTemplate("Olá {{nome}}, aqui é da FlowFight Academy!", {
                          nome: s.full_name.split(" ")[0] ?? "",
                        }),
                      ) ?? undefined
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle className="mr-2 h-4 w-4" /> WhatsApp
                  </a>
                </Button>
              )}
            </>
          )}
        </div>
      </header>

      {isAdmin && <AvisoFinanceiro charges={data.charges} hoje={hojeBRT} />}
      {isAdmin && (
        <div className="mb-6">
          <AcessoAoPortal studentId={id} />
        </div>
      )}

      <Tabs defaultValue="matricula">
        <TabsList>
          <TabsTrigger value="matricula">Matrícula</TabsTrigger>
          <TabsTrigger value="presencas">Presenças</TabsTrigger>
          <TabsTrigger value="graduacao">Graduação</TabsTrigger>
          <TabsTrigger value="financeiro">Financeiro</TabsTrigger>
          {staff && <TabsTrigger value="cancelamento">Cancelamento</TabsTrigger>}
        </TabsList>

        <TabsContent value="matricula" className="mt-5 space-y-6">
          {pode("cadastro_facial") && (
            <StudentBiometrics
              studentId={id}
              studentName={s.full_name}
              isMinor={!!s.is_minor || (!!s.birth_date && (ageFrom(s.birth_date) ?? 0) < 18)}
              guardianName={payer?.full_name}
            />
          )}




          {data.enrollments.length ? (
            <ul className="space-y-3">
              {data.enrollments.map((e) => (
                <li key={e.id} className="rounded-lg border border-border bg-card p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold">{e.plans?.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {e.cycle} · vencimento dia {e.due_day} · desde {dateBR(e.start_date)}
                      </p>
                    </div>
                    {isAdmin && <p className="num text-lg">{money(e.monthly_amount)}/mês</p>}
                  </div>
                  {isAdmin && (
                    <MatriculaAcoes
                      enrollmentId={e.id}
                      status={e.status}
                      trava={data.travas.find((t) => t.enrollment_id === e.id) ?? null}
                    />
                  )}
                  {isAdmin && e.status === "ativa" && (
                    <div className="mt-3 flex justify-end">
                      <Button size="sm" variant="outline" onClick={() => setBaixandoMeses({ enrollmentId: e.id, plano: e.plans?.name ?? null })}>
                        <CalendarCheck2 className="mr-1 h-3.5 w-3.5" /> Dar baixa em vários meses
                      </Button>
                    </div>
                  )}
                  {isAdminMaster && e.status === "ativa" && (
                    <div className="mt-3 flex justify-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          // "A atual" = a primeira mensalidade em aberto desta matrícula (sem produto e sem taxa de matrícula).
                          const aberta = [...data.charges]
                            .filter((c) => c.enrollment_id === e.id && !c.product_id && (c.status === "pendente" || c.status === "vencido") && !(c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA))
                            .sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
                          setMudandoValor({ enrollmentId: e.id, valorDaMatricula: Number(e.monthly_amount), cobranca: aberta ?? null });
                        }}
                      >
                        <PencilLine className="mr-1 h-3.5 w-3.5" /> Alterar valor da mensalidade
                      </Button>
                    </div>
                  )}
                  {isAdmin && <DescontoMatricula matriculaId={e.id} studentId={id} />}
                </li>
              ))}
            </ul>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-card p-5">
              <p className="text-sm text-muted-foreground">Nenhuma matrícula registrada. Este aluno só tem o pré-cadastro.</p>
              {isAdmin && (
                <Button asChild size="sm" className="mt-3">
                  <Link to="/matricula-nova" search={{ aluno: id }}>
                    Concluir matrícula
                  </Link>
                </Button>
              )}
            </div>
          )}
          {isAdmin && <FormaPagamentoAdmin studentId={id} />}
        </TabsContent>

        <TabsContent value="presencas" className="mt-5">
          {data.attendance.length ? (
            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {data.attendance.map((a) => (
                <li key={a.id} className="flex items-center justify-between px-5 py-3 text-sm">
                  <span>{dateBR(a.attended_on)}</span>
                  <span className="text-muted-foreground">
                    {a.classes?.name ?? "Treino livre"} · {a.source}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Sem presenças registradas ainda.</p>
          )}
        </TabsContent>

        <TabsContent value="graduacao" className="mt-5">
          <EvolucaoDoAluno
            aluno={{
              id,
              belt: s.belt,
              degree: s.degree,
              created_at: s.created_at,
              birth_date: s.birth_date,
            }}
            titulo="Evolução até a próxima faixa"
          />
          {staff && (
            <div className="mt-5">
              <GraduationForm
                studentId={id}
                currentBelt={s.belt}
                currentDegree={s.degree}
                birthDate={s.birth_date}
              />
            </div>
          )}
          {data.graduations.length ? (
            <ul className="mt-5 space-y-2">
              {data.graduations.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card px-5 py-3.5"
                >
                  <Award className="h-4 w-4 text-gold-foreground" />
                  <span className="flex-1 text-sm font-medium">{beltLabel(g.belt, g.degree)}</span>
                  <span className="text-xs text-muted-foreground">{dateBR(g.graduated_on)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">Nenhuma graduação registrada.</p>
          )}
        </TabsContent>

        <TabsContent value="financeiro" className="mt-5 space-y-5">
          {isAdmin && <FormaPagamentoAdmin studentId={id} />}
          {!isAdmin ? (
            <FinancialStatusOnly studentId={id} />
          ) : data.charges.length ? (

            <ul className="divide-y divide-border rounded-lg border border-border bg-card">
              {/* Em sequência de vencimento: a paga primeiro, depois as próximas a vencer. */}
              {semCanceladasSubstituidas([...data.charges]).sort((a, b) => a.due_date.localeCompare(b.due_date)).map((c) => {
                const st = situacaoDaCobranca(c.status, c.due_date, hojeISO());
                return (
                  <li key={c.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{c.description ?? "Mensalidade"}</p>
                      <p className="text-xs text-muted-foreground">Vence em {dateBR(c.due_date)}</p>
                    </div>
                    {isAdmin && <span className="num text-sm">{money(c.amount)}</span>}
                    <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    {(c.status === "pendente" || c.status === "vencido") && (
                      <div className="flex flex-wrap items-center gap-2">
                        {c.due_date < hojeBRT && (
                          <BotaoCobrarWhatsapp
                            cobranca={c}
                            aluno={{ id, full_name: s.full_name, phone: contactPhone }}
                            plano={data.enrollments[0]?.plans?.name ?? null}
                          />
                        )}
                        {/* Só mensalidade (de matrícula, sem produto): a regra do servidor repete essas travas. */}
                        {c.enrollment_id && !c.product_id && (
                          <Button size="sm" variant="outline" onClick={() => setMudandoVencimento(c)}>
                            <CalendarClock className="mr-1 h-3.5 w-3.5" /> Vencimento
                          </Button>
                        )}
                        {isAdminMaster && c.enrollment_id && !c.product_id && !(c.description ?? "").startsWith(PREFIXO_TAXA_MATRICULA) && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const m = data.enrollments.find((x) => x.id === c.enrollment_id);
                              if (m && m.status === "ativa") setMudandoValor({ enrollmentId: m.id, valorDaMatricula: Number(m.monthly_amount), cobranca: c });
                              else toast.error("Só dá para mudar o valor de matrícula ativa.");
                            }}
                          >
                            <PencilLine className="mr-1 h-3.5 w-3.5" /> Valor
                          </Button>
                        )}
                        <Button size="sm" variant="outline" onClick={() => setBaixa(c)}>
                          <Banknote className="mr-1 h-3.5 w-3.5" /> Dar baixa
                        </Button>
                        <Button size="sm" variant="outline" className="text-destructive" onClick={() => setCancelando(c)}>
                          <Ban className="mr-1 h-3.5 w-3.5" /> Cancelar
                        </Button>
                      </div>
                    )}
                    {c.status === "pago" && c.payment_method && (
                      <span className="text-xs text-muted-foreground">
                        {FORMA_ROTULO[c.payment_method] ?? c.payment_method}
                        {c.paid_at ? ` · ${dateBR(c.paid_at.slice(0, 10))}` : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhuma cobrança gerada.</p>
          )}
        </TabsContent>
        {staff && (
          <TabsContent value="cancelamento" className="mt-5">
            <CancelamentoMatricula studentId={id} matriculas={data.enrollments} mostrarValores={isAdmin} />
          </TabsContent>
        )}
      </Tabs>
      {staff && (
        <FotoPerfilDialog
          aberto={fotoAberta}
          onFechar={() => setFotoAberta(false)}
          fotoAtual={s.photo_url}
          onSalvar={async (foto) => {
            await salvarFoto({ data: { studentId: id, foto } });
            toast.success(foto ? "Foto atualizada." : "Foto removida.");
            void qc.invalidateQueries({ queryKey: ["student", id] });
          }}
        />
      )}
      {isAdmin && (
        <>
          <BaixaManualDialog cobranca={baixa} onClose={() => setBaixa(null)} chavesParaAtualizar={["student"]} />
          <BaixaMesesDialog alvo={baixandoMeses} onFechar={() => setBaixandoMeses(null)} onFeito={() => void qc.invalidateQueries({ queryKey: ["student", id] })} />
          <MudarValorDialog alvo={mudandoValor} onFechar={() => setMudandoValor(null)} onFeito={() => { void qc.invalidateQueries({ queryKey: ["student", id] }); void qc.invalidateQueries({ queryKey: ["formas-aluno-admin", id] }); void qc.invalidateQueries({ queryKey: ["desconto-matricula"] }); }} />
          <MudarVencimentoDialog cobranca={mudandoVencimento} onFechar={() => setMudandoVencimento(null)} onFeito={() => void qc.invalidateQueries({ queryKey: ["student", id] })} />
          <CancelarCobrancaDialog cobranca={cancelando} onFechar={() => setCancelando(null)} onFeito={() => void qc.invalidateQueries({ queryKey: ["student", id] })} />
        </>
      )}
    </AppShell>
  );
}

/**
 * Mesma evolução que o aluno vê no painel, lida pelo cliente com RLS (`graduations`, `attendance` e
 * `graduation_rules` são legíveis pela equipe). Atualiza ao registrar uma graduação (a chave começa por "student").
 */
/** Faixa de cor no topo da ficha: vermelho se há mensalidade vencida, verde se está tudo em dia. */
function AvisoFinanceiro({
  charges,
  hoje,
}: {
  charges: { status: string; due_date: string; amount: number | string }[];
  hoje: string;
}) {
  const vencidas = charges.filter(
    (c) => c.status === "vencido" || (c.status === "pendente" && c.due_date < hoje),
  );
  if (vencidas.length > 0) {
    const total = vencidas.reduce((s, c) => s + Number(c.amount), 0);
    const maisAntiga = vencidas.map((c) => c.due_date).sort()[0] as string;
    return (
      <div role="alert" className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/50 bg-destructive/15 px-5 py-3 text-sm">
        <AlertTriangle className="h-5 w-5 shrink-0 text-destructive" />
        <p className="flex-1">
          <strong className="text-destructive">Em atraso:</strong> {vencidas.length}{" "}
          {vencidas.length === 1 ? "mensalidade vencida" : "mensalidades vencidas"} · {money(total)} · desde{" "}
          {dateBR(maisAntiga)}
        </p>
      </div>
    );
  }
  const abertas = charges.filter((c) => c.status === "pendente");
  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg border border-success/40 bg-success/10 px-5 py-3 text-sm">
      <CheckCircle2 className="h-5 w-5 shrink-0 text-success" />
      <p className="flex-1">
        <strong className="text-success">Em dia.</strong>{" "}
        {abertas.length > 0 ? "Próxima mensalidade vence em " + dateBR(abertas.map((c) => c.due_date).sort()[0] as string) + "." : "Nenhuma mensalidade em aberto."}
      </p>
    </div>
  );
}

function EvolucaoDoAluno({
  aluno,
  titulo,
}: {
  aluno: {
    id: string;
    belt: Belt;
    degree: number;
    created_at: string;
    birth_date: string | null;
  };
  titulo: string;
}) {
  const { data, isLoading } = useQuery({
    queryKey: ["student", aluno.id, "evolucao", aluno.belt, aluno.degree],
    queryFn: () =>
      carregarEvolucao({ supabase, aluno, hojeISO: brtParts(new Date()).todayISO }),
  });

  if (isLoading) return <Skeleton className="h-40 w-full" />;
  if (!data) return null;
  return (
    <CartaoEvolucao
      titulo={titulo}
      belt={aluno.belt}
      degree={aluno.degree}
      evolucao={data.evolucao}
      presencasNoAno={data.presencasNoAno}
    />
  );
}

/** Professores veem apenas situação (em dia / em atraso), nunca valores. */
function FinancialStatusOnly({ studentId }: { studentId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ["financial-status", studentId],
    queryFn: async () => (await financialStatus([studentId]))[0] ?? null,
  });

  if (isLoading) return <Skeleton className="h-24 w-full" />;

  const overdue = Number(data?.overdue_count ?? 0);
  return (
    <div className="rounded-lg border border-border bg-card p-5">
      <p className="eyebrow text-muted-foreground">Situação financeira</p>
      <div className="mt-2 flex items-center gap-3">
        <StatusPill tone={overdue > 0 ? "danger" : "success"}>
          {overdue > 0 ? "Em atraso" : "Em dia"}
        </StatusPill>
        {overdue > 0 && (
          <span className="text-sm text-muted-foreground">
            {overdue} cobrança(s) · até {Number(data?.max_days_late ?? 0)} dias de atraso
          </span>
        )}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Valores financeiros são visíveis apenas para a administração.
      </p>
    </div>
  );
}

function GraduationForm({
  studentId,
  currentBelt,
  currentDegree,
  birthDate,
}: {
  studentId: string;
  currentBelt: Belt;
  currentDegree: number;
  birthDate: string | null;
}) {
  const qc = useQueryClient();
  const [belt, setBelt] = useState<Belt>(currentBelt);
  const [degree, setDegree] = useState(String(Math.min(currentDegree, GRAU_MAXIMO)));
  const faixas = useMemo(() => {
    const grupo = grupoPorIdade(idadeEmAnos(birthDate, brtParts(new Date()).todayISO));
    const lista = faixasDoGrupo(grupo);
    // A faixa atual sempre aparece, mesmo de outro grupo (ex.: criança já na azul).
    return lista.some((b) => b.value === currentBelt) ? lista : BELTS;
  }, [birthDate, currentBelt]);

  const promote = useMutation({
    mutationFn: async () => {
      const deg = Number(degree);
      const { error } = await supabase
        .from("graduations")
        .insert({ student_id: studentId, belt, degree: deg });
      if (error) throw error;
      const { error: upErr } = await supabase
        .from("students")
        .update({ belt, degree: deg })
        .eq("id", studentId);
      if (upErr) throw upErr;
    },
    onSuccess: () => {
      toast.success("Xeque-mate! Graduação registrada. Oss!");
      void qc.invalidateQueries({ queryKey: ["student", studentId] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-5">
      <div className="min-w-40">
        <p className="eyebrow mb-1.5 text-muted-foreground">Faixa</p>
        <Select value={belt} onValueChange={(v) => setBelt(v as Belt)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {faixas.map((b) => (
              <SelectItem key={b.value} value={b.value}>
                {b.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="min-w-28">
        <p className="eyebrow mb-1.5 text-muted-foreground">Graus</p>
        <Select value={degree} onValueChange={setDegree}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Array.from({ length: GRAU_MAXIMO + 1 }, (_, d) => d).map((d) => (
              <SelectItem key={d} value={String(d)}>
                {d}º
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button onClick={() => promote.mutate()} disabled={promote.isPending}>
        <Award className="mr-2 h-4 w-4" /> Registrar graduação
      </Button>
    </div>
  );
}
