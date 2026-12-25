import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2, UserPlus } from "lucide-react";
import { AppShell, PageHeader } from "@/components/layout/AppShell";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useServerFn } from "@tanstack/react-start";
import { processAdminEnrollment } from "@/services/admin-enrollment.functions";
import { salvarFotoAlunoFn } from "@/services/aluno-foto.functions";
import { FotoPerfilDialog } from "@/components/alunos/FotoPerfilEditor";
import { Camera } from "lucide-react";
import { money, ageFrom, maskCPF, maskPhone } from "@/lib/format";
import { calcularDesconto, lerNumeroBR, type ModoDesconto } from "@/lib/desconto-matricula";
import { planoDeEntrada, valorPrimeiraCobranca } from "@/lib/billing";
import { brtParts } from "@/lib/brt";
import { CYCLE_LABEL, type BillingCycle } from "@/lib/checkmat";

export const Route = createFileRoute("/_authenticated/_staff/matricula-nova")({
  head: () => ({
    meta: [{ title: "Nova Matrícula — Admin" }],
  }),

  // `?aluno=<id>`: concluir a matrícula de quem já tem pré-cadastro (os dados já vêm preenchidos).
  validateSearch: (s: Record<string, unknown>): { aluno?: string | undefined } => ({ aluno: typeof s["aluno"] === "string" && s["aluno"] ? (s["aluno"] as string) : undefined }),
  component: AdminMatriculaPage,
});

const STEPS = ["Tipo", "Dados", "Plano", "Pagamento", "Confirmação"];

function AdminMatriculaPage() {
  const navigate = useNavigate();
  const { aluno: alunoId } = Route.useSearch();
  const processEnrollment = useServerFn(processAdminEnrollment);
  const salvarFoto = useServerFn(salvarFotoAlunoFn);
  const [foto, setFoto] = useState<string | null>(null);
  const [fotoAberta, setFotoAberta] = useState(false);
  
  const [step, setStep] = useState(0);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<"adulto" | "kids">("adulto");
  
  const [student, setStudent] = useState({ full_name: "", birth_date: "", cpf: "", phone: "", email: "" });
  const [guardian, setGuardian] = useState({ full_name: "", cpf: "", birth_date: "", phone: "", email: "" });
  
  const [planId, setPlanId] = useState<string>("");
  const [cycle, setCycle] = useState<BillingCycle>("mensal");
  const [dueDay, setDueDay] = useState(10);
  const [classIds, setClassIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<string>("dinheiro");
  const [notes, setNotes] = useState("");
  const [semTaxa, setSemTaxa] = useState(false);
  // Cupom de meses pagos (uso interno, ex.: SEISMESES): as primeiras mensalidades nascem pagas e o Asaas assume depois.
  const [cupomMeses, setCupomMeses] = useState("");
  const comCupomMeses = cupomMeses.trim().length > 0;
  // PIX/cartão: libera o aluno já e a cobrança fica para o vencimento escolhido.
  const [pagarNoVencimento, setPagarNoVencimento] = useState(false);
  // Trava síncrona: o estado `loading` só vale no próximo render, então dois cliques rápidos passariam os dois.
  const enviando = useRef(false);
  const [descModo, setDescModo] = useState<ModoDesconto>("valor");
  const [descTexto, setDescTexto] = useState("");
  const [pixData, setPixData] = useState<{ qrCode: string; copyPaste: string } | null>(null);

  const [personIds, setPersonIds] = useState<{ aluno?: string; responsavel?: string }>({});
  const { data: preCadastro } = useQuery({
    queryKey: ["pre-cadastro", alunoId],
    enabled: !!alunoId,
    queryFn: async () => {
      const [st, gs] = await Promise.all([
        supabase.from("students").select("people_id, full_name, birth_date, cpf, phone, email, is_minor").eq("id", alunoId!).maybeSingle(),
        supabase.from("guardian_students").select("is_payer, guardians(people_id, full_name, cpf, phone, email)").eq("student_id", alunoId!),
      ]);
      if (st.error) throw st.error;
      return { student: st.data, guardians: gs.data ?? [] };
    },
  });
  const [preenchido, setPreenchido] = useState(false);
  useEffect(() => {
    const st = preCadastro?.student;
    if (!st || preenchido) return;
    const g = (preCadastro.guardians.find((x: any) => x.is_payer) ?? preCadastro.guardians[0])?.guardians as any;
    const menor = !!st.is_minor || (!!st.birth_date && (ageFrom(st.birth_date) ?? 0) < 18);
    setType(menor ? "kids" : "adulto");
    setStudent({ full_name: st.full_name ?? "", birth_date: st.birth_date ?? "", cpf: st.cpf ? maskCPF(st.cpf) : "", phone: st.phone ? maskPhone(st.phone) : "", email: st.email ?? "" });
    if (g) setGuardian({ full_name: g.full_name ?? "", cpf: g.cpf ? maskCPF(g.cpf) : "", birth_date: "", phone: g.phone ? maskPhone(g.phone) : "", email: g.email ?? "" });
    setPersonIds({ aluno: st.people_id ?? undefined, responsavel: g?.people_id ?? undefined });
    // Menor sem responsável cadastrado: precisa preencher os dados dele (etapa 2); o resto já está pronto e vai direto ao plano.
    setStep(menor && !g ? 1 : 2);
    setPreenchido(true);
  }, [preCadastro, preenchido]);

  const { data: plans } = useQuery({
    queryKey: ["admin-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("plans")
        .select("id, name, plan_prices(cycle, monthly_amount, total_amount)")
        .eq("active", true);
      if (error) throw error;
      return data;
    }
  });

  const selectedPlan = plans?.find(p => p.id === planId);
  // Mesma regra do servidor: todo ciclo é cobrado mês a mês pelo valor mensal do ciclo.
  const precoCiclo = selectedPlan?.plan_prices?.find(pp => pp.cycle === cycle);
  const price = Number(precoCiclo?.monthly_amount) || 0;
  // Taxa de matrícula: a mesma regra do servidor (isenta se o 1º vencimento for em até 10 dias).
  const entradaPadrao = planoDeEntrada(dueDay, brtParts(new Date()).todayISO);
  const entrada = semTaxa || comCupomMeses ? { ...entradaPadrao, soTaxa: false, taxa: 0, vencimentoCobranca: entradaPadrao.vencimentoMensalidade } : entradaPadrao;
  const signupFee = entrada.taxa;

  const descQuantia = descTexto.trim() ? lerNumeroBR(descTexto) : 0;
  const descCalc = Number.isNaN(descQuantia)
    ? ({ ok: false, motivo: "Digite só números (ex.: 40 ou 40,50)." } as const)
    : descQuantia > 0 && price > 0
      ? calcularDesconto({ mensalAtual: price, descontoAtual: 0, modo: descModo, quantia: descQuantia })
      : null;
  const mensalFinal = descCalc?.ok ? descCalc.novoMensal : price;

  const handleNext = () => setStep(s => s + 1);
  /** Etapa 1: escolher Adulto ou Kids já leva para a etapa 2. */
  const escolherTipo = (valor: "adulto" | "kids") => {
    setType(valor);
    setStep(1);
  };
  const handleBack = () => setStep(s => s - 1);

  const handleSubmit = async () => {
    if (loading || enviando.current) return;
    enviando.current = true;
    setLoading(true);
    let sucesso = false;
    try {
      const result = await processEnrollment({
        data: {
          enrollmentType: type,
          student: { ...student, ...(personIds.aluno ? { existingPersonId: personIds.aluno } : {}) },
          guardian: type === "kids" ? { ...guardian, birth_date: guardian.birth_date || "1980-01-01", ...(personIds.responsavel ? { existingPersonId: personIds.responsavel } : {}) } : undefined,
          planId,
          cycle,
          dueDay,
          classIds,
          paymentMethod: (paymentMethod === "cartao" ? "cartao_credito" : paymentMethod) as any,
          notes,
          semTaxa,
          ...(comCupomMeses ? { cupomMeses: cupomMeses.trim() } : {}),
          ...(pagarNoVencimento && (paymentMethod === "pix" || paymentMethod === "cartao") ? { pagarNoVencimento: true } : {}),
          ...(descCalc?.ok ? { desconto: { modo: descModo, quantia: descQuantia } } : {}),
        }
      });

      if (result.success) {
        sucesso = true;
        if (foto && result.studentId) {
          // A matrícula já foi criada; se a foto falhar, o aluno continua cadastrado e a foto pode ser refeita na ficha.
          await salvarFoto({ data: { studentId: result.studentId, foto } }).catch(() =>
            toast.warning("Matrícula criada, mas a foto não foi salva. Envie de novo na ficha do aluno."),
          );
        }
        if (result.status === "ativa") {
          const promo = "cupomMeses" in result ? result.cupomMeses : undefined;
          toast.success(
            promo
              ? `Matrícula ativada com ${promo.meses} meses pagos. A cobrança pelo Asaas começa em ${promo.primeiraCobrancaAsaas.split("-").reverse().join("/")}.`
              : "Matrícula ativada com sucesso!",
          );
          navigate({ to: "/alunos/$id", params: { id: result.studentId! } });
        } else if (result.pixQrCode) {
          setPixData({ qrCode: result.pixQrCode, copyPaste: result.pixCopyPaste! });
          setStep(STEPS.length - 1); // Stay on confirmation to show PIX
          toast.info("Aguardando pagamento PIX...");
        } else if (result.invoiceUrl) {
          window.open(result.invoiceUrl, "_blank");
          toast.success("Matrícula pendente. Cobrança gerada.");
          navigate({ to: "/alunos/$id", params: { id: result.studentId! } });
        }
      } else {
        toast.error(result.error || "Erro ao processar matrícula");
      }
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      // Sucesso com redirecionamento ou PIX na tela: a trava continua (nada de segunda matrícula); só falha libera de novo.
      if (!sucesso) enviando.current = false;
      setLoading(false);
    }
  };

  return (
    <AppShell>
      <PageHeader 
        title={alunoId ? "Concluir matrícula" : "Nova Matrícula"} 
        description="Fluxo administrativo para cadastro de novos alunos e pagamentos presenciais."
      />

      <div className="mx-auto max-w-3xl py-8">
        <div className="mb-8 flex items-center justify-between">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-2">
              <div className={`flex h-8 w-8 items-center justify-center rounded-full border ${step >= i ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"}`}>
                {step > i ? <Check className="h-4 w-4" /> : i + 1}
              </div>
              <span className={`text-sm hidden sm:inline ${step === i ? "font-bold" : "text-muted-foreground"}`}>{s}</span>
              {i < STEPS.length - 1 && <div className="h-px w-8 bg-border sm:w-12" />}
            </div>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{STEPS[step]}</CardTitle>
            <CardDescription>Preencha as informações necessárias para a matrícula.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {step === 0 && (
              <>
                <p className="text-sm text-muted-foreground">Quem vai treinar? Toque em uma opção para continuar.</p>
                {/* Cada botão escolhe o tipo E já avança para a etapa 2. Não é um grupo de rádio: o Adulto vinha marcado e
                    clicar nele de novo não "mudava" nada, então a tela não avançava. */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {([
                    ["adulto", "Adulto"],
                    ["kids", "Kids"],
                  ] as const).map(([valor, texto]) => (
                    <button
                      key={valor}
                      type="button"
                      onClick={() => escolherTipo(valor)}
                      className={`flex cursor-pointer flex-col items-center justify-between rounded-md border-2 bg-popover p-4 transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        type === valor ? "border-primary" : "border-muted"
                      }`}
                    >
                      <UserPlus className="mb-3 h-6 w-6" />
                      <span className="font-semibold">{texto}</span>
                    </button>
                  ))}
                </div>
              </>
            )}

            {step === 1 && (
              <div className="grid gap-4">
                <div className="flex items-center gap-4">
                  <button
                    type="button"
                    onClick={() => setFotoAberta(true)}
                    className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-border bg-muted text-muted-foreground hover:border-primary"
                    aria-label="Adicionar foto do aluno"
                  >
                    {foto ? <img src={foto} alt="Foto do aluno" className="h-full w-full object-cover" /> : <Camera className="h-6 w-6" />}
                  </button>
                  <div className="text-sm">
                    <p className="font-medium">Foto do aluno</p>
                    <p className="text-muted-foreground">{foto ? "Toque para trocar ou reenquadrar." : "Opcional: tire uma foto agora ou envie depois."}</p>
                  </div>
                </div>
                <FotoPerfilDialog
                  aberto={fotoAberta}
                  onFechar={() => setFotoAberta(false)}
                  fotoAtual={foto}
                  onSalvar={async (f) => setFoto(f)}
                />
                <div className="grid gap-2">
                  <Label>Nome Completo do Aluno</Label>
                  <Input value={student.full_name} onChange={e => setStudent({...student, full_name: e.target.value})} />
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label>Data de Nascimento</Label>
                    <Input type="date" value={student.birth_date} onChange={e => setStudent({...student, birth_date: e.target.value})} />
                  </div>
                  <div className="grid gap-2">
                    <Label>CPF</Label>
                    <Input value={student.cpf} onChange={e => setStudent({...student, cpf: maskCPF(e.target.value)})} maxLength={14} />
                  </div>
                </div>
                {type === "adulto" && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="grid gap-2">
                      <Label>Telefone / WhatsApp</Label>
                      <Input value={student.phone} onChange={e => setStudent({...student, phone: maskPhone(e.target.value)})} maxLength={15} />
                    </div>
                    <div className="grid gap-2">
                      <Label>E-mail</Label>
                      <Input type="email" value={student.email} onChange={e => setStudent({...student, email: e.target.value})} />
                    </div>
                  </div>
                )}
                {type === "adulto" && (
                  <p className="text-xs text-muted-foreground">
                    Com e-mail e telefone o aluno recebe os avisos de cobrança e o acesso ao sistema é criado após o pagamento.
                  </p>
                )}
                {type === "kids" && (
                  <>
                    <hr className="my-6 border-[#232323]/30" />
                    <Label className="text-lg font-bold text-primary">Dados do Responsável</Label>
                    <div className="grid gap-4 mt-2">
                      <div className="grid gap-2">
                        <Label>Nome Completo</Label>
                        <Input value={guardian.full_name} onChange={e => setGuardian({...guardian, full_name: e.target.value})} />
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="grid gap-2">
                          <Label>CPF</Label>
                          <Input value={guardian.cpf} onChange={e => setGuardian({...guardian, cpf: maskCPF(e.target.value)})} maxLength={14} />
                        </div>
                        <div className="grid gap-2">
                          <Label>Data de Nascimento</Label>
                          <Input type="date" value={guardian.birth_date} onChange={e => setGuardian({...guardian, birth_date: e.target.value})} />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                        <div className="grid gap-2">
                          <Label>E-mail</Label>
                          <Input type="email" value={guardian.email} onChange={e => setGuardian({...guardian, email: e.target.value})} />
                        </div>
                        <div className="grid gap-2">
                          <Label>Telefone</Label>
                          <Input value={guardian.phone} onChange={e => setGuardian({...guardian, phone: maskPhone(e.target.value)})} maxLength={15} />
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}

            {step === 2 && (
              <div className="grid gap-4">
                <div className="grid gap-2">
                  <Label>Plano</Label>
                  <Select
                    value={planId}
                    onValueChange={(id) => {
                      setPlanId(id);
                      const precos = plans?.find((p) => p.id === id)?.plan_prices ?? [];
                      const primeiro = precos[0];
                      if (primeiro && !precos.some((pp) => pp.cycle === cycle)) setCycle(primeiro.cycle);
                    }}
                  >
                    <SelectTrigger><SelectValue placeholder="Selecione o plano" /></SelectTrigger>
                    <SelectContent>
                      {plans?.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="grid gap-2">
                    <Label>Ciclo</Label>
                    <Select value={cycle} onValueChange={(v: any) => setCycle(v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {Object.entries(CYCLE_LABEL)
                          .filter(([k]) => !selectedPlan || selectedPlan.plan_prices.some((pp) => pp.cycle === k))
                          .map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-2">
                    <Label>Dia de Vencimento</Label>
                    <Select value={String(dueDay)} onValueChange={v => setDueDay(Number(v))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[5, 10, 15, 20, 25].map(d => <SelectItem key={d} value={String(d)}>{d}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="grid gap-4">
                <Label>Forma de Pagamento</Label>
                <RadioGroup value={paymentMethod} onValueChange={setPaymentMethod} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <Label className={`flex items-center gap-2 rounded-md border p-3 ${paymentMethod === "dinheiro" ? "bg-accent" : ""}`}>
                    <RadioGroupItem value="dinheiro" /> Dinheiro
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 cursor-pointer ${paymentMethod === "debito" ? "border-primary bg-accent/50" : "border-border/30"}`}>
                    <RadioGroupItem value="debito" /> Débito
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 cursor-pointer ${paymentMethod === "transferencia" ? "border-primary bg-accent/50" : "border-border/30"}`}>
                    <RadioGroupItem value="transferencia" /> Transferência
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 cursor-pointer ${paymentMethod === "pix" ? "border-primary bg-accent/50" : "border-border/30"}`}>
                    <RadioGroupItem value="pix" /> PIX
                  </Label>
                  <Label className={`flex items-center gap-2 rounded-md border p-3 cursor-pointer ${paymentMethod === "cartao" ? "border-primary bg-accent/50" : "border-border/30"}`}>
                    <RadioGroupItem value="cartao" /> Cartão
                  </Label>
                </RadioGroup>
                <label className="flex cursor-pointer items-center gap-2 rounded-md border p-3 text-sm">
                  <input type="checkbox" checked={semTaxa} onChange={(e) => setSemTaxa(e.target.checked)} />
                  Matrícula sem taxa (só uso interno)
                </label>
                <div className="grid gap-1 rounded-md border p-3">
                  <Label>Cupom de meses pagos (uso interno)</Label>
                  <Input placeholder="Ex.: SEISMESES" value={cupomMeses} onChange={(e) => setCupomMeses(e.target.value)} />
                  {comCupomMeses && (
                    <p className="text-xs text-muted-foreground">
                      {cycle !== "mensal"
                        ? "Atenção: o cupom só vale em matrícula MENSAL. Troque o ciclo ou apague o cupom."
                        : "Os meses do cupom entram já pagos (R$ 0,00, sem taxa de matrícula) e o Asaas cobra o valor normal a partir do mês seguinte. A forma de pagamento acima vale para essas cobranças futuras."}
                    </p>
                  )}
                </div>
                {(paymentMethod === "pix" || paymentMethod === "cartao") && !comCupomMeses && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm">
                    <input type="checkbox" className="mt-1" checked={pagarNoVencimento} onChange={(e) => setPagarNoVencimento(e.target.checked)} />
                    <span>
                      Liberar o aluno agora e pagar só no vencimento
                      <span className="block text-xs text-muted-foreground">A matrícula e o aluno ficam ativos já; a cobrança continua pendente até a data e segue a régua normal de avisos.</span>
                    </span>
                  </label>
                )}
                <div className="grid gap-2">
                  <Label>Observações</Label>
                  <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Opcional: Detalhes do pagamento..." />
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-6">
                <div className="space-y-3 rounded-lg border border-border/30 p-4">
                  <Label>Desconto na mensalidade (opcional)</Label>
                  <div className="flex gap-2">
                    <Select value={descModo} onValueChange={(v) => setDescModo(v as ModoDesconto)}>
                      <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="valor">R$</SelectItem>
                        <SelectItem value="percentual">%</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input inputMode="decimal" placeholder={descModo === "valor" ? "Ex.: 40" : "Ex.: 10"} value={descTexto} onChange={(e) => setDescTexto(e.target.value)} />
                  </div>
                  {descCalc && !descCalc.ok && <p className="text-xs text-destructive">{descCalc.motivo}</p>}
                  {descCalc?.ok && (
                    <p className="text-sm text-muted-foreground">
                      Mensalidade de {money(price)} por {money(descCalc.novoMensal)}: vale para a 1ª e para todas as seguintes.
                    </p>
                  )}
                </div>
                <div className="space-y-4 rounded-lg bg-muted/30 p-6 border border-border/30">
                  <div className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-muted-foreground">Aluno</span>
                    <span className="font-medium">{student.full_name}</span>
                  </div>
                  <div className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-muted-foreground">Plano</span>
                    <span className="font-medium">{selectedPlan?.name} ({CYCLE_LABEL[cycle]})</span>
                  </div>
                  <div className="flex justify-between border-b border-border/30 pb-2">
                    <span className="text-muted-foreground">Pagamento</span>
                    <span className="font-medium capitalize">{paymentMethod}</span>
                  </div>
                  <div className="flex justify-between text-lg font-bold pt-2">
                    <span>Total Inicial</span>
                    <span className="text-primary">{money(comCupomMeses ? 0 : valorPrimeiraCobranca(mensalFinal, 0, entrada))}</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground italic uppercase tracking-wider">{entrada.soTaxa ? `Hoje só a taxa de matrícula (${money(signupFee)}). A 1ª mensalidade vence em ${entrada.vencimentoMensalidade.split("-").reverse().join("/")}.` : semTaxa ? `Sem taxa de matrícula (isenção interna). A 1ª mensalidade vence em ${entrada.vencimentoMensalidade.split("-").reverse().join("/")}.` : "Sem taxa de matrícula: a 1ª mensalidade vence ainda neste mês."}</p>
                </div>

                {pixData && (
                  <div className="flex flex-col items-center gap-4 p-6 bg-accent/10 rounded-lg border border-primary/20 animate-in zoom-in-95">
                    <h4 className="font-bold text-primary">Pagamento PIX Gerado</h4>
                    {pixData.qrCode && (
                      <div className="bg-white p-2 rounded-lg">
                        <img src={`data:image/png;base64,${pixData.qrCode}`} alt="QR Code PIX" className="w-48 h-48" />
                      </div>
                    )}
                    <div className="w-full space-y-2">
                      <Label className="text-xs text-muted-foreground">Copia e Cola</Label>
                      <div className="flex gap-2">
                        <Input readOnly value={pixData.copyPaste} className="font-mono text-[10px]" />
                        <Button 
                          variant="outline" 
                          size="sm"
                          onClick={() => {
                            navigator.clipboard.writeText(pixData.copyPaste);
                            toast.success("Código copiado!");
                          }}
                        >
                          Copiar
                        </Button>
                      </div>
                    </div>
                    <Button variant="link" onClick={() => navigate({ to: "/alunos/$id", params: { id: student.full_name /* mock ID just to leave this screen */ } as any })}>
                      Continuar após pagamento
                    </Button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
          <CardContent className="flex justify-between pt-6 border-t">
            <Button variant="outline" onClick={handleBack} disabled={step === 0 || loading}>
              <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
            </Button>
            {step === 0 ? null : step < STEPS.length - 1 ? (
              <Button onClick={handleNext}>
                Continuar <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            ) : pixData ? null : (
              <Button onClick={handleSubmit} disabled={loading || (!!descCalc && !descCalc.ok)}>
                {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                Confirmar e Ativar
              </Button>
            )}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
