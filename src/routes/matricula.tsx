import { FundoGrade } from "@/components/cinema/FundoGrade";
import { validarCupomFn } from "@/services/cupom.functions";
import { PecasAdulto, PecaKids } from "@/components/matricula/EscolhaIcones";
import { FormularioCartao, CARTAO_VAZIO } from "@/components/cartao/FormularioCartao";
import { validarCartao, type CartaoPronto, type DadosCartao } from "@/lib/cartao";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Loader2 } from "lucide-react";
import { MarcaAcademia } from "@/components/brand/MarcaAcademia";
import { academiaAtualFn } from "@/services/academia.functions";
import { supabase } from "@/integrations/supabase/client";
import { contratoDaMatriculaFn, planosDaMatriculaFn, turmasDaMatriculaFn } from "@/services/catalogo.functions";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { CYCLE_LABEL, WEEKDAYS, weekdaysLabel, type BillingCycle } from "@/lib/checkmat";
import { ageFrom, isValidCPF, maskCPF, maskPhone, money, onlyDigits, timeBR } from "@/lib/format";
import { isValidFullName, normalizeName } from "@/lib/name-utils";
import { findPersonMatch, type PersonMatch } from "@/lib/people-utils";
import { planoDeEntrada, valorPrimeiraCobranca } from "@/lib/billing";
import { brtParts } from "@/lib/brt";
import { processEnrollmentCheckout } from "@/services/enrollment.functions";
import { consultarPagamentoMatriculaFn } from "@/services/matricula-pagamento.functions";
import { MatriculaConfirmada } from "@/components/matricula/MatriculaConfirmada";
import { LegendaPixAutomatico } from "@/components/matricula/LegendaPixAutomatico";
import { IdentificarTitularDialog, type TitularIdentificado, type Vinculo } from "@/components/matricula/IdentificarTitularDialog";
import { useServerFn } from "@tanstack/react-start";
import { cn } from "@/lib/utils";
import { guardarRef, idDoVisitante, lerRef } from "@/lib/afiliado-ref";
import { registrarCliqueFn } from "@/services/afiliados-publico.functions";
import { dispararPixel, montarRastreio, novoIdDeEvento } from "@/lib/rastreio";

export const Route = createFileRoute("/matricula")({
  validateSearch: (search: Record<string, unknown>) => ({
    plano: typeof search["plano"] === "string" ? search["plano"] : "",
    /** Link de afiliado: `/matricula?ref=CODIGO`. */
    ...(typeof search["ref"] === "string" ? { ref: search["ref"].slice(0, 20) } : {}),
  }),
  loader: async () => ({ academia: await academiaAtualFn().catch(() => null) }),
  head: ({ loaderData }) => ({
    meta: [
      { title: `Matrícula — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      {
        name: "description",
        content: `Faça sua matrícula — ${loaderData?.academia?.nome ?? "FlowFight Academy"} — em poucos minutos, pelo celular.`,
      },
      { property: "og:title", content: `Matrícula — ${loaderData?.academia?.nome ?? "FlowFight Academy"}` },
      {
        property: "og:description",
        content: `Faça sua matrícula — ${loaderData?.academia?.nome ?? "FlowFight Academy"} — em poucos minutos.`,
      },
    ],
  }),
  component: MatriculaPage,
});

const DUE_DAYS = [5, 10, 15, 20];
const STEPS_ADULT = ["Aluno", "Plano", "Turmas", "Confirmação"];
const STEPS_MINOR = ["Aluno", "Responsável", "Plano", "Turmas", "Confirmação"];

const studentSchema = z.object({
  full_name: z.string().trim()
    .max(120, "O nome deve ter no máximo 120 caracteres")
    .refine(isValidFullName, { message: "Informe seu nome completo." }),
  birth_date: z.string().min(10, "Informe a data de nascimento"),
  phone: z.string().trim().max(20).optional(),
  email: z.string().trim().email("E-mail inválido").max(255).optional().or(z.literal("")),
});

function MatriculaPage() {
  const { academia } = Route.useLoaderData();
  const { plano, ref } = Route.useSearch();
  // Link de afiliado: lembra o código por 30 dias neste aparelho; o servidor decide se vale.
  const contarClique = useServerFn(registrarCliqueFn);
  useEffect(() => {
    guardarRef(ref);
    // Conta a pessoa que chegou pelo link (1 por aparelho por dia, no servidor). Falha aqui nunca atrapalha a matrícula.
    if (ref) void contarClique({ data: { ref, visitante: idDoVisitante() } }).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const checkoutFn = useServerFn(processEnrollmentCheckout);
  const consultarPagamentoFn = useServerFn(consultarPagamentoMatriculaFn);

  const [enrollmentType, setEnrollmentType] = useState<"adulto" | "kids" | null>(null);
  // Dependente de quem já é aluno ("Você é o aluno X?" → Filho(a) ou Cônjuge): o titular paga e o cadastro novo é vinculado a ele.
  const [vinculo, setVinculo] = useState<Vinculo | null>(null);
  const [titular, setTitular] = useState<TitularIdentificado | null>(null);
  const [dialogoTitular, setDialogoTitular] = useState(false);
  // Vencimento do titular (quando logado): o dependente já começa com o mesmo dia, para pagar tudo junto.
  const [vencimentoDoTitular, setVencimentoDoTitular] = useState<number | null>(null);

  // Efeito para resetar step ao mudar o tipo (se necessário)
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);

  const [student, setStudent] = useState({ full_name: "", birth_date: "", cpf: "", phone: "", email: "" });
  const [guardian, setGuardian] = useState({ full_name: "", cpf: "", phone: "", email: "" });
  const [forceNewChild, setForceNewChild] = useState(false);
  const [duplicateResolution, setDuplicateResolution] = useState<"none" | "confirm" | "ambiguous">("none");

  const [planId, setPlanId] = useState<string | null>(null);
  const [cycle, setCycle] = useState<BillingCycle>("mensal");
  const [dueDay, setDueDay] = useState(10);
  const [classIds, setClassIds] = useState<string[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"PIX" | "CREDIT_CARD" | "PIX_AUTOMATICO">("PIX");
  const [accepted, setAccepted] = useState(false);
  const [cartao, setCartao] = useState<DadosCartao>(CARTAO_VAZIO);
  // Cupom: vale só na 1ª mensalidade. O servidor confere e recalcula; aqui só mostramos o resultado.
  const validarCupom = useServerFn(validarCupomFn);
  const [cupomCodigo, setCupomCodigo] = useState("");
  const [cupom, setCupom] = useState<{ codigo: string; desconto: number; descricao: string } | null>(null);
  const [cupomErro, setCupomErro] = useState<string | null>(null);
  const [validandoCupom, setValidandoCupom] = useState(false);
  const [checkoutResult, setCheckoutResult] = useState<{
    pixQrCode: string | null;
    pixCopyPaste: string | null;
    paymentUrl: string | null;
    amount: number;
    paymentId: string | null;
    /** Pix Automático: acompanha a ativação pelo id da autorização (não há id de pagamento ainda). */
    authorizationId: string | null;
    /** Pagamento no cartão salvo: não há QR Code; a tela só espera a aprovação. */
    cartao: { brand: string | null; last4: string | null } | null;
  } | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  useEffect(() => {
    setCupom(null);
    setCupomErro(null);
  }, [planId, cycle, dueDay]);

  // Espera do PIX: confere o pagamento sozinha a cada 4 s (também com a aba em segundo plano, que é onde o
  // aluno está enquanto paga no app do banco) e para quando confirmar.
  const paymentId = checkoutResult?.paymentId ?? null;
  const authorizationId = checkoutResult?.authorizationId ?? null;
  const acompanhaId = authorizationId ?? paymentId;
  const { data: pagamento, refetch: reverPagamento } = useQuery({
    queryKey: ["pagamento-matricula", acompanhaId],
    enabled: !!acompanhaId,
    queryFn: () =>
      consultarPagamentoFn({ data: authorizationId ? { authorizationId } : { paymentId: paymentId! } }),
    refetchInterval: (consulta) => (consulta.state.data?.status === "pago" ? false : 4000),
    refetchIntervalInBackground: true,
  });
  const pago = pagamento?.status === "pago";
  // Uma vez só por matrícula concluída.
  useEffect(() => {
    if (pago) toast.success("Xeque-mate! Matrícula concluída.");
  }, [pago]);
  const [match, setMatch] = useState<PersonMatch | null>(null);
  const [suggestedRelation, setSuggestedRelation] = useState<boolean>(false);

  const { data: plans } = useQuery({
    queryKey: ["matricula-plans"],
    queryFn: async () => {
      const data = await planosDaMatriculaFn();
      if (plano) {
        const match = data.find((p) => p.code === plano);
        if (match) setPlanId((cur) => cur ?? match.id);
      }
      return data;
    },
  });

  const { data: classes } = useQuery({
    queryKey: ["matricula-classes"],
    queryFn: () => turmasDaMatriculaFn(),
    enabled: !!enrollmentType,
  });

  const { data: contract } = useQuery({
    queryKey: ["matricula-contract"],
    queryFn: () => contratoDaMatriculaFn(),
  });

  const age = ageFrom(student.birth_date);
  const isMinor = enrollmentType === "kids";
  const isConjuge = vinculo === "conjuge" && enrollmentType === "adulto";
  // Menor e cônjuge têm um titular que paga: passam pela etapa "Responsável" (no cônjuge, "Titular").
  const temResponsavel = isMinor || isConjuge;
  const steps = temResponsavel ? STEPS_MINOR : STEPS_ADULT;

  const plan = plans?.find((p) => p.id === planId);
  const price = plan?.plan_prices.find((p) => p.cycle === cycle);
  // Taxa única: dia de vencimento que já passou neste mês → paga a taxa agora e a 1ª mensalidade vem no mês seguinte.
  const entrada = planoDeEntrada(dueDay, brtParts(new Date()).todayISO);
  const firstDue = entrada.vencimentoMensalidade;
  const signupFee = entrada.taxa;
  const descontoCupom = entrada.soTaxa ? 0 : (cupom?.desconto ?? 0);
  const totalFirstPayment = valorPrimeiraCobranca(Number(price?.monthly_amount || 0), descontoCupom, entrada);
  
  const aplicarCupom = async () => {
    if (!planId) return setCupomErro("Escolha um plano antes de usar o cupom.");
    setValidandoCupom(true);
    setCupomErro(null);
    try {
      const r = await validarCupom({ data: { codigo: cupomCodigo, planId, cycle, dueDay, cpf: onlyDigits(temResponsavel ? guardian.cpf : student.cpf) || undefined } });
      if (r.ok) setCupom({ codigo: r.codigo, desconto: r.desconto, descricao: r.descricao });
      else {
        setCupom(null);
        setCupomErro(r.erro);
      }
    } catch {
      setCupomErro("Não foi possível conferir o cupom agora. Tente de novo.");
    } finally {
      setValidandoCupom(false);
    }
  };
  const removerCupom = () => {
    setCupom(null);
    setCupomCodigo("");
    setCupomErro(null);
  };

  const weeklyFrequencyLabel = plan?.unlimited ? "Ilimitado" : `${plan?.weekly_frequency}x por semana`;

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }



  const comecarDependente = (t: TitularIdentificado) => {
    setTitular(t);
    setVinculo(t.vinculo);
    setEnrollmentType(t.vinculo === "conjuge" ? "adulto" : "kids");
    setClassIds([]);
    setStep(0);
    // Quem está logado como o titular já tem os dados no cadastro; os demais digitam o nome completo na etapa do titular.
    setGuardian({
      full_name: t.dados?.full_name ?? "",
      cpf: maskCPF(t.dados?.cpf ?? t.cpf),
      phone: maskPhone(t.dados?.phone ?? ""),
      email: t.dados?.email ?? "",
    });
    setDialogoTitular(false);

    // Mesma regra de pagamento do titular: mensal, no mesmo dia e, se ele usa PIX Automático, a mesma forma. Dá para trocar.
    setVencimentoDoTitular(null);
    if (t.ehVoce && user?.id) {
      void supabase
        .from("enrollments")
        .select("due_day, pix_automatic_authorization_id, students!inner(user_id)")
        .eq("students.user_id", user.id)
        .eq("status", "ativa")
        .order("created_at")
        .limit(1)
        .maybeSingle()
        .then(({ data }) => {
          if (!data) return;
          if (DUE_DAYS.includes(Number(data.due_day))) {
            setDueDay(Number(data.due_day));
            setVencimentoDoTitular(Number(data.due_day));
          }
          if (data.pix_automatic_authorization_id) setPaymentMethod("PIX_AUTOMATICO");
        });
    }
  };

  const next = () => {
    const currentStepLabel = steps[step];

    if (currentStepLabel === "Aluno") {
      const parsed = studentSchema.safeParse(student);
      if (!parsed.success) {
        toast.error(parsed.error.issues[0]!.message);
        return;
      }
      
      const adultAge = ageFrom(student.birth_date);

      if (!isMinor) {
        if (!isValidCPF(student.cpf)) {
          toast.error("Informe um CPF válido do aluno");
          return;
        }
        if (onlyDigits(student.phone).length < 10) {
          toast.error("Informe um telefone válido do aluno");
          return;
        }
        if (adultAge !== null && adultAge < 18) {
          toast.error("A data de nascimento indica que o aluno é menor. Selecione o fluxo KIDS.");
          return;
        }
      } else {
        // Kids flow
        if (student.cpf.trim() && !isValidCPF(student.cpf)) {
          toast.error("CPF do aluno inválido");
          return;
        }
        if (adultAge !== null && adultAge >= 18) {
          toast.error("A data de nascimento indica que o aluno é maior de idade. Selecione o fluxo ADULTO.");
          return;
        }
      }

      // Smart Family Linking: Buscar match
      if (!match && !isConjuge) {
        findPersonMatch({
          full_name: student.full_name,
          cpf: student.cpf,
          email: student.email,
          phone: student.phone
        }).then(res => {
          if (res) {
            setMatch(res);
            toast.info(`Encontramos um cadastro existente para ${res.full_name}.`);
          }
        });
      }

      // Buscar duplicidade de filho no contexto familiar
      if (isMinor && user?.id && !forceNewChild) {
        supabase.from('guardians').select('people_id').eq('user_id', user.id).maybeSingle().then(({ data: gData }) => {
          if (gData?.people_id) {
            supabase.from('family_relationships').select('child_person_id').eq('parent_person_id', gData.people_id).then(({ data: rels }) => {
              const childIds = rels?.map(r => r.child_person_id) || [];
              if (childIds.length) {
                supabase.from('people').select('id, full_name, birth_date').in('id', childIds).then(({ data: candidates }) => {
                  const sName = normalizeName(student.full_name);
                  const matches = candidates?.filter(c => 
                    normalizeName(c.full_name) === sName && 
                    c.birth_date === student.birth_date
                  ) || [];
                  
                  if (matches.length === 1) {
                    setDuplicateResolution("confirm");
                    toast.warning("Detectamos um cadastro similar para este aluno na sua família.");
                  } else if (matches.length > 1) {
                    setDuplicateResolution("ambiguous");
                    toast.warning("Existem múltiplos registros similares. Entre em contato com a recepção.");
                  }
                });
              } else {
                // Se não houver relacionamento, mas houver student legado sem people_id
                // (Caso Heitor legados)
                supabase.from('guardians').select('id').eq('people_id', gData.people_id as string).maybeSingle().then(({ data: guard }) => {
                  if (guard) {
                    supabase.from('guardian_students').select('student:students(*)').eq('guardian_id', guard.id).then(({ data: links }) => {
                      const legacyMatch = links?.find(l => 
                        l.student && 
                        normalizeName(l.student.full_name) === normalizeName(student.full_name) &&
                        l.student.birth_date === student.birth_date &&
                        !l.student.people_id
                      );
                      if (legacyMatch && legacyMatch.student) {
                        setDuplicateResolution("confirm");
                        toast.warning("Encontramos registros históricos. Selecione como deseja proceder.");
                      }
                    });
                  }
                });
              }
            });
          }
        });
      }

    }
    
    if (currentStepLabel === "Responsável") {
      if (temResponsavel && onlyDigits(student.cpf).length > 0 && onlyDigits(student.cpf) === onlyDigits(guardian.cpf)) {
        toast.error(
          isConjuge
            ? "O CPF do cônjuge é igual ao do titular. Cada pessoa tem o próprio CPF."
            : "O CPF do aluno é igual ao do responsável. O menor deve ter o próprio CPF; se não tiver, volte e deixe o campo em branco.",
        );
        return;
      }
      if (!isValidFullName(guardian.full_name)) {
        toast.error("Informe o nome completo do responsável");
        return;
      }
      if (!isValidCPF(guardian.cpf)) {
        toast.error("CPF do responsável é obrigatório e deve ser válido");
        return;
      }
      if (onlyDigits(guardian.phone).length < 10) {
        toast.error("Telefone do responsável inválido");
        return;
      }
    }

    if (currentStepLabel === "Plano" && !planId) {
      toast.error("Escolha um plano");
      return;
    }
    
    const nextStep = step + 1;
    setStep(Math.min(nextStep, steps.length - 1));
  };

  const submit = async () => {
    if (!accepted) {
      toast.error("É preciso aceitar o contrato para concluir");
      return;
    }

    let cartaoPronto: CartaoPronto | undefined;
    if (paymentMethod === "CREDIT_CARD") {
      const v = validarCartao(cartao);
      if (!v.ok) {
        toast.error(v.erro);
        return;
      }
      cartaoPronto = v.cartao;
    }

    setSaving(true);
    try {
      // Matrícula pública: nenhum login é exigido.
      // O servidor cria/reutiliza aluno, responsável, matrícula e cobrança.
      const idCheckout = novoIdDeEvento("InitiateCheckout");
      const checkout = await checkoutFn({
        data: {
          rastreio: montarRastreio(idCheckout),
          student: {
            full_name: student.full_name.trim(),
            birth_date: student.birth_date,
            cpf: student.cpf,
            phone: student.phone || undefined,
            email: student.email.trim() || undefined,
          },
          guardian: temResponsavel
            ? {
                full_name: guardian.full_name.trim(),
                cpf: guardian.cpf,
                phone: guardian.phone,
                email: guardian.email.trim(),
              }
            : undefined,
          planId: planId!,
          cycle,
          dueDay,
          classIds,
          paymentMethod,
          ...(cartaoPronto ? { cartao: cartaoPronto } : {}),
          ...(cupom && !entrada.soTaxa ? { cupom: cupom.codigo } : {}),
          // Memória do aparelho (30 dias) ou, se o navegador não guarda nada, o código do link desta visita.
          ...((lerRef() ?? (ref || null)) ? { afiliado: (lerRef() ?? ref)! } : {}),
          enrollmentType: enrollmentType!,
          existingPersonId: titular ? undefined : match?.id,
          isOwnEnrollment: !isMinor && !isConjuge,
          ...(vinculo ? { vinculo } : {}),
          forceNewChild,
          ...(contract ? { contractId: contract.id } : {}),
          userAgent: navigator.userAgent,
        },
      });

      if (!checkout.success || (!checkout.paymentUrl && !checkout.authorizationId && !checkout.paymentId)) {
        throw new Error(checkout.error || "Erro ao processar checkout financeiro");
      }

      dispararPixel("InitiateCheckout", idCheckout, { value: totalFirstPayment, currency: "BRL" }); // mesmo id do servidor

      if (checkout.possibleDuplicateChild) {
        toast.warning("Encontramos um cadastro parecido para este aluno na sua família. Confirme com a recepção para evitar duplicidade.");
      }

      // O número do cartão não fica na tela nem na memória depois de enviado.
      if (paymentMethod === "CREDIT_CARD") setCartao(CARTAO_VAZIO);

      if (paymentMethod === "CREDIT_CARD") {
        setCheckoutResult({
          pixQrCode: null,
          pixCopyPaste: null,
          paymentUrl: checkout.paymentUrl ?? null,
          amount: totalFirstPayment,
          paymentId: checkout.paymentId ?? null,
          authorizationId: null,
          cartao: { brand: checkout.cartao?.brand ?? null, last4: checkout.cartao?.last4 ?? null },
        });
        toast.success("Cartão recebido. Confirmando o pagamento...");
      } else if (paymentMethod === "PIX" || paymentMethod === "PIX_AUTOMATICO") {
        setCheckoutResult({
          pixQrCode: checkout.pixQrCode ?? null,
          pixCopyPaste: checkout.pixCopyPaste ?? null,
          paymentUrl: checkout.paymentUrl ?? null,
          amount: totalFirstPayment,
          paymentId: checkout.paymentId ?? null,
          authorizationId: checkout.authorizationId ?? null,
          cartao: null,
        });
        toast.success(paymentMethod === "PIX_AUTOMATICO" ? "QR Code gerado: pague e autorize no app do banco." : "PIX gerado com sucesso!");
      }

    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível concluir a matrícula.");
      setSaving(false);
    }
  };

  return (
    <div className="matricula-app min-h-dvh bg-background">
      <FundoGrade />
      <IdentificarTitularDialog
        aberto={dialogoTitular}
        logado={!!user}
        onFechar={() => setDialogoTitular(false)}
        onSemCadastro={() => {
          // Ainda não é aluno: cadastro Kids normal, com responsável novo.
          setTitular(null);
          setVinculo(null);
          setEnrollmentType("kids");
          setDialogoTitular(false);
        }}
        onConcluir={comecarDependente}
      />
      <header className="surface-ink sticky top-0 z-50">
        <div className="mx-auto flex max-w-3xl items-center justify-between px-5 py-4">
          <MarcaAcademia marca={academia} variant="light" />
          <Link to="/academia" className="text-xs text-ink-foreground/60 hover:text-primary">
            Sair da matrícula
          </Link>
        </div>
      </header>

      <div className="relative z-10 mx-auto max-w-3xl px-5 py-10">
        <div className="mb-8">
          <ol className={cn("hidden flex-wrap gap-2 md:flex transition-opacity", (checkoutResult || !enrollmentType) && "opacity-20 pointer-events-none")}>
            {steps.map((label, i) => {
              const isActive = i === step;
              const isPast = i < step;
              return (
                <li
                  key={label}
                  className={cn(
                    "flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                    isActive
                      ? "border-primary bg-primary text-primary-foreground"
                      : isPast
                        ? "border-success/30 bg-success/10 text-success"
                        : "border-border text-muted-foreground",
                  )}
                >
                  {isPast ? <Check className="h-3.5 w-3.5" /> : <span className="num">{i + 1}</span>}
                  {label}
                </li>
              );
            })}
          </ol>
          <div className="text-sm font-medium text-muted-foreground md:hidden">
            {enrollmentType && !checkoutResult && (
              <>Passo {step + 1} de {steps.length} — <span className="text-foreground">{steps[step]}</span></>
            )}
            {checkoutResult && (
              <span className="text-primary font-bold">PAGAMENTO</span>
            )}
          </div>
        </div>

        <div className="matricula-cartao min-h-[400px]">
          {!enrollmentType ? (
            <div className="flex flex-col items-center justify-center space-y-8 py-10 animate-in fade-in duration-500">
              <div className="text-center space-y-2">
                <h1 className="font-display text-3xl md:text-4xl text-primary">QUEM IRÁ TREINAR?</h1>
                <p className="text-muted-foreground text-sm">Selecione o perfil da matrícula para começar.</p>
              </div>

              <div className="grid gap-4 w-full max-w-lg sm:grid-cols-2">
                <button
                  onClick={() => {
                    setEnrollmentType("adulto");
                    setClassIds([]); // C13, C14: Limpa preferências ao trocar
                  }}
                  className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-border bg-card hover:border-primary hover:bg-primary/5 transition-all group text-center space-y-4"
                >
                  <PecasAdulto className="h-24 w-auto drop-shadow-[0_4px_6px_rgba(0,0,0,0.5)] transition-transform group-hover:scale-105" />
                  <div className="space-y-1">
                    <h2 className="font-display text-xl uppercase tracking-wider">ADULTO</h2>
                    <p className="text-xs text-muted-foreground">Eu vou treinar</p>
                  </div>
                </button>

                <button
                  onClick={() => {
                    setClassIds([]); // C13, C14: Limpa preferências ao trocar
                    // Quem já é aluno pode cadastrar filho(a) ou cônjuge como dependente: o sistema pergunta quem é a pessoa.
                    setDialogoTitular(true);
                  }}
                  className="flex flex-col items-center justify-center p-8 rounded-2xl border-2 border-border bg-card hover:border-primary hover:bg-primary/5 transition-all group text-center space-y-4"
                >
                  <PecaKids className="h-24 w-auto drop-shadow-[0_4px_6px_rgba(0,0,0,0.5)] transition-transform group-hover:scale-105" />
                  <div className="space-y-1">
                    <h2 className="font-display text-xl uppercase tracking-wider">KIDS</h2>
                    <p className="text-xs text-muted-foreground">Meu filho vai treinar</p>
                  </div>
                </button>
              </div>
            </div>
          ) : checkoutResult && pago ? (
            <MatriculaConfirmada
              nomeAluno={student.full_name}
              email={(isMinor ? guardian.email : student.email).trim() || null}
              ehKids={isMinor}
            />
          ) : checkoutResult?.cartao ? (
            <div className="space-y-4 text-center" data-testid="cartao-processando">
              <h1 className="font-display text-2xl text-primary">Pagamento no cartão</h1>
              <p className="num text-3xl font-bold text-primary">{money(checkoutResult.amount)}</p>
              <div className="rounded-lg bg-muted/50 p-4 space-y-2">
                <div className="flex items-center justify-center gap-2 text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm font-medium">Confirmando com a operadora...</span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {checkoutResult.cartao.last4 ? `Cartão final ${checkoutResult.cartao.last4}. ` : ""}As próximas mensalidades serão cobradas automaticamente neste cartão.
                </p>
              </div>
              {checkoutResult.paymentUrl && (
                <p className="text-xs text-muted-foreground">
                  Demorando?{" "}
                  <a className="underline" href={checkoutResult.paymentUrl} target="_blank" rel="noreferrer">Ver a cobrança</a>
                </p>
              )}
            </div>
          ) : checkoutResult ? (
            <div className="space-y-6 text-center">
              <h1 className="font-display text-2xl text-primary animate-in fade-in slide-in-from-bottom-4 duration-700">
                {authorizationId ? "Autorize o PIX Automático" : "Pagamento PIX"}
              </h1>
              {authorizationId && <LegendaPixAutomatico compacta />}
              
              <div className="mx-auto max-w-[200px] aspect-square bg-white p-2 rounded-lg border border-border flex items-center justify-center">
                {checkoutResult.pixQrCode ? (
                  <img 
                    src={`data:image/png;base64,${checkoutResult.pixQrCode}`} 
                    alt="QR Code PIX" 
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-xs text-muted-foreground">QR Code indisponível</div>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Valor a Pagar</p>
                <p className="num text-3xl font-bold text-primary">{money(checkoutResult.amount)}</p>
              </div>

              {checkoutResult.pixCopyPaste && (
                <div className="space-y-3">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest">PIX Copia e Cola</p>
                  <div className="flex gap-2">
                    <Input readOnly value={checkoutResult.pixCopyPaste} className="font-mono text-[10px] bg-muted/50" />
                    <Button 
                      size="sm" 
                      className="bg-primary hover:bg-primary/90 text-primary-foreground"
                      onClick={() => {
                        navigator.clipboard.writeText(checkoutResult.pixCopyPaste!);
                        toast.success("Código copiado!");
                      }}
                    >
                      Copiar
                    </Button>
                  </div>
                </div>
              )}

              <div className="rounded-lg bg-muted/50 p-4 space-y-2">
                <div className="flex items-center justify-center gap-2 text-primary">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm font-medium">Aguardando pagamento...</span>
                </div>
                <p className="text-[10px] text-muted-foreground uppercase font-bold tracking-widest">
                  Não feche esta página até a confirmação
                </p>
              </div>

              <Button 
                variant="outline" 
                className="w-full"
                onClick={async () => {
                  if (!acompanhaId) return;
                  setCheckingStatus(true);
                  try {
                    // A tela já confere sozinha a cada poucos segundos; o botão só antecipa a conferência.
                    // A consulta é feita no servidor: o aluno recém-cadastrado não tem login e a RLS bloquearia a leitura direta.
                    const { data } = await reverPagamento();
                    if (data?.status !== "pago") {
                      toast.error("Pagamento ainda não identificado. O PIX costuma ser confirmado em até 1 minuto, e esta tela atualiza sozinha.");
                    }
                  } catch {
                    toast.error("Não foi possível verificar agora. Tente de novo em instantes.");
                  } finally {
                    setCheckingStatus(false);
                  }
                }}
                disabled={checkingStatus}
              >
                {checkingStatus ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
                Já realizei o pagamento
              </Button>
            </div>
          ) : enrollmentType && steps[step] === "Aluno" && (
            <div className="space-y-4">
              <h1 className="font-display text-2xl">Dados do aluno {isMinor ? "Kids" : isConjuge ? "(cônjuge)" : ""}</h1>
                <div className="space-y-2">
                  <Label htmlFor="nome">Nome completo do aluno</Label>
                  <Input
                    id="nome"
                    autoComplete="off"
                    value={student.full_name}
                    placeholder={isMinor ? "Nome da criança" : isConjuge ? "Nome completo do cônjuge" : "Seu nome completo"}
                    maxLength={120}
                    onChange={(e) => setStudent({ ...student, full_name: e.target.value })}
                    onBlur={(e) => setStudent({ ...student, full_name: normalizeName(e.target.value) })}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="nasc">Data de nascimento</Label>
                    <Input
                      id="nasc"
                      type="date"
                      value={student.birth_date}
                      onChange={(e) => setStudent({ ...student, birth_date: e.target.value })}
                    />
                  </div>
                  {!isMinor && (
                    <div className="space-y-2">
                      <Label htmlFor="tel">Telefone / WhatsApp</Label>
                      <Input
                        id="tel"
                        inputMode="tel"
                        value={student.phone}
                        onChange={(e) => setStudent({ ...student, phone: maskPhone(e.target.value) })}
                      />
                    </div>
                  )}
                  {isMinor && (
                    <div className="space-y-2">
                      <Label htmlFor="scpf">CPF (opcional)</Label>
                      <Input
                        id="scpf"
                        inputMode="numeric"
                        value={student.cpf}
                        onChange={(e) => setStudent({ ...student, cpf: maskCPF(e.target.value) })}
                      />
                    </div>
                  )}
                </div>
                {isMinor && age !== null && (
                  <p className="text-xs text-muted-foreground">
                    O aluno tem {age} anos.
                  </p>
                )}
                {!isMinor && age !== null && age < 18 && (
                   <p className="text-xs text-destructive font-semibold">
                    Atenção: A data de nascimento indica que o aluno é menor de idade. Por favor, volte e selecione o fluxo "KIDS".
                  </p>
                )}
                {!isMinor && (
                  <div className="space-y-2">
                    <Label htmlFor="scpf">CPF</Label>
                    <Input
                      id="scpf"
                      inputMode="numeric"
                      value={student.cpf}
                      onChange={(e) => setStudent({ ...student, cpf: maskCPF(e.target.value) })}
                    />
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="mail">E-mail {isMinor ? "(opcional)" : ""}</Label>
                  <Input
                    id="mail"
                    type="email"
                    autoComplete="off"
                    maxLength={255}
                    placeholder={isMinor ? "E-mail da criança (se houver)" : "Seu e-mail principal"}
                    value={student.email}
                    onChange={(e) => setStudent({ ...student, email: e.target.value })}
                  />
                </div>
                {match && steps[step] === "Aluno" && !isMinor && !isConjuge && (
                  <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 mt-4 animate-in fade-in slide-in-from-top-2">
                    <div className="flex items-start gap-3">
                      <div className="mt-0.5 rounded-full bg-primary/20 p-1">
                        <Check className="h-4 w-4 text-primary" />
                      </div>
                      <div className="flex-1">
                        <p className="text-sm font-semibold text-primary">Cadastro encontrado!</p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Encontramos seus dados sob o nome <strong>{match.full_name}</strong>. 
                          Iremos vincular sua nova matrícula a este perfil.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                
                {duplicateResolution !== "none" && isMinor && (
                  <div className="rounded-lg border border-warning/20 bg-warning/5 p-4 mt-4 animate-in fade-in slide-in-from-top-2">
                    <p className="text-sm font-medium text-warning mb-3">
                      {duplicateResolution === "confirm" 
                        ? "Encontramos um cadastro de uma criança com estes mesmos dados na sua família."
                        : "Atenção: Existem múltiplos registros similares para esta criança."}
                    </p>
                    <div className="flex flex-wrap gap-3">
                      <Button 
                        type="button"
                        variant="outline" 
                        size="sm"
                        onClick={() => {
                          setDuplicateResolution("none");
                          setForceNewChild(false);
                          toast.success("Usando cadastro existente.");
                        }}
                      >
                        É a mesma criança
                      </Button>
                      <Button 
                        type="button"
                        variant="ghost" 
                        size="sm"
                        className="text-muted-foreground"
                        onClick={() => {
                          setDuplicateResolution("none");
                          setForceNewChild(true);
                          toast.info("Criaremos um novo registro para esta criança.");
                        }}
                      >
                        É outra criança
                      </Button>
                    </div>
                  </div>
                )}
            </div>

          )}

          {steps[step] === "Responsável" && (
            <div className="space-y-4">
              <h1 className="font-display text-2xl">{isConjuge ? "Titular (quem paga)" : "Responsável pelo aluno"}</h1>
              {titular && (
                <p className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
                  Cadastro vinculado a <strong>{titular.nomeExibicao}</strong> como {titular.vinculo === "conjuge" ? "cônjuge" : "filho(a)"}.
                  {!titular.ehVoce && " Confirme abaixo seu nome completo, telefone e e-mail."}
                </p>
              )}
              {temResponsavel ? (
                <>
                <div className="space-y-2">
                  <Label htmlFor="gnome">{isConjuge ? "Nome completo do titular" : "Nome do responsável"}</Label>
                  <Input
                    id="gnome"
                    maxLength={120}
                    autoComplete="off"
                    value={guardian.full_name}
                    placeholder="Nome completo do pai, mãe ou tutor"
                    onChange={(e) => setGuardian({ ...guardian, full_name: e.target.value })}
                    onBlur={(e) => setGuardian({ ...guardian, full_name: normalizeName(e.target.value) })}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="gcpf">{isConjuge ? "CPF do titular" : "CPF do responsável"}</Label>
                    <Input
                      id="gcpf"
                      inputMode="numeric"
                      readOnly={!!titular}
                      value={guardian.cpf}
                      onChange={(e) => setGuardian({ ...guardian, cpf: maskCPF(e.target.value) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="gtel">Telefone / WhatsApp</Label>
                    <Input
                      id="gtel"
                      inputMode="tel"
                      value={guardian.phone}
                      onChange={(e) => setGuardian({ ...guardian, phone: maskPhone(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="gmail">E-mail do responsável</Label>
                  <Input
                    id="gmail"
                    type="email"
                    autoComplete="off"
                    maxLength={255}
                    value={guardian.email}
                    onChange={(e) => setGuardian({ ...guardian, email: e.target.value })}
                  />
                </div>
                <div className="rounded-lg bg-muted/50 p-4">
                  <p className="text-xs text-muted-foreground">
                    {isConjuge ? "O titular é quem paga as mensalidades. O cônjuge terá o próprio acesso ao sistema." : "O responsável será a pessoa que administra a conta, acompanha o aluno e recebe as cobranças."}
                  </p>
                </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Fluxo adulto selecionado — nenhum responsável é necessário.
                </p>
              )}
            </div>
          )}

          {steps[step] === "Plano" && (
            <div className="space-y-5">
              <h1 className="font-display text-2xl">Plano e vencimento</h1>
              {titular && (
                <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm text-muted-foreground">
                  A cobrança de {titular.vinculo === "conjuge" ? "seu cônjuge" : "seu filho(a)"} sai no seu nome e é <strong className="text-foreground">separada da sua</strong>: PIX próprio e
                  mensalidade recorrente, como a sua.
                  {vencimentoDoTitular && <> Já deixamos o mesmo vencimento da sua mensalidade (dia {vencimentoDoTitular}); você pode trocar.</>}
                </p>
              )}
              <div className="grid gap-3">
                {plans?.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setPlanId(p.id);
                      // Ciclo que este plano não oferece volta para o primeiro que ele tem.
                      const primeiro = p.plan_prices[0];
                      if (primeiro && !p.plan_prices.some((pr) => pr.cycle === cycle)) setCycle(primeiro.cycle);
                    }}
                    className={cn(
                      "rounded-lg border p-4 text-left transition-colors",
                      planId === p.id ? "border-primary bg-primary/5" : "border-border hover:bg-muted/60",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <span className="font-semibold">{p.name}</span>
                      <span className="num text-sm">
                        {p.plan_prices.some((pr) => pr.cycle === cycle)
                          ? `${money(p.plan_prices.find((pr) => pr.cycle === cycle)?.monthly_amount)}/mês`
                          : "sem este ciclo"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {p.unlimited ? "Ilimitado" : `${p.weekly_frequency}x por semana`} · {p.description}
                    </p>
                  </button>
                ))}
              </div>

              <div>
                <p className="eyebrow mb-2 text-muted-foreground">Ciclo de pagamento</p>
                <div className="flex flex-wrap gap-2">
                  {(["mensal", "semestral", "anual"] as BillingCycle[])
                    .filter((c) => (plan ? [plan] : (plans ?? [])).some((p) => p.plan_prices.some((pr) => pr.cycle === c)))
                    .map((c) => {
                    const cycleMonths = c === "semestral" ? " — 6 meses" : c === "anual" ? " — 12 meses" : "";
                    return (
                      <button
                        key={c}
                        onClick={() => setCycle(c)}
                        className={cn(
                          "rounded-full border px-4 py-1.5 text-xs font-semibold transition-all",
                          cycle === c
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {CYCLE_LABEL[c]}{cycleMonths}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="eyebrow mb-2 text-muted-foreground">Dia de vencimento</p>
                <div className="mb-2 flex flex-wrap gap-2">
                  {DUE_DAYS.map((d) => (
                    <button
                      key={d}
                      onClick={() => setDueDay(d)}
                      className={cn(
                        "num rounded-full border px-4 py-1.5 text-xs font-semibold transition-all",
                        dueDay === d
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border text-muted-foreground hover:bg-muted",
                      )}
                    >
                      dia {d}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Escolha o dia em que suas próximas cobranças vencerão.
                </p>
              </div>
            </div>
          )}

          {steps[step] === "Turmas" && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h1 className="font-display text-2xl">Escolha seus horários preferidos</h1>
                <div className="text-right">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Plano Contratado</span>
                  <p className="text-sm font-semibold text-primary uppercase">{plan?.name} — {weeklyFrequencyLabel}</p>
                </div>
              </div>
              <div className="rounded-lg bg-primary/5 p-4 text-sm text-primary">
                <p className="font-semibold">
                  {isMinor ? "Escolha os horários preferidos do aluno." : "Escolha os horários que melhor combinam com sua rotina."}
                </p>
                <p className="mt-1 text-xs opacity-80">
                  Eles servem para organizar sua preferência de treino. Você poderá treinar em outros horários disponíveis.
                  O limite de treino é definido pela frequência do seu plano ({weeklyFrequencyLabel}).
                </p>
              </div>
              <div className="space-y-8">
                {[1, 2, 3, 4, 5].map((dayNum) => {
                  const day = WEEKDAYS.find((d: { value: number }) => d.value === dayNum);
                  // Filtro estrito por tipo de matrícula (Adulto vs Kids)
                  const dayClasses = classes?.filter((c) => 
                    c.weekdays.includes(dayNum) && 
                    c.age_group === (isMinor ? "kids" : "adult")
                  );

                  if (!dayClasses?.length) return null;

                  return (
                    <div key={dayNum} className="space-y-3">
                      <h3 className="font-display text-sm uppercase tracking-widest text-muted-foreground border-b border-border/50 pb-1">
                        {day?.label}
                      </h3>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {dayClasses.map((c) => {
                          const on = classIds.includes(c.id);
                          const isGrappling = c.name.toLowerCase().includes("grappling");
                          return (
                            <button
                              key={`${dayNum}-${c.id}`}
                              onClick={() =>
                                setClassIds((cur) =>
                                  on ? cur.filter((i) => i !== c.id) : [...cur, c.id],
                                )
                              }
                              className={cn(
                                "flex flex-col rounded-lg border p-4 text-left transition-all",
                                on
                                  ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary"
                                  : "border-border bg-card hover:bg-muted/60",
                              )}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <span className="num text-xl font-bold leading-none">
                                  {timeBR(c.start_time)}
                                </span>
                                {on && <Check className="h-4 w-4 text-primary shrink-0" />}
                              </div>
                              <div className="space-y-0.5">
                                <p className="text-sm font-semibold text-foreground leading-tight">
                                  {isMinor 
                                    ? "Jiu-Jitsu Kids" 
                                    : isGrappling 
                                      ? "Grappling Adulto" 
                                      : "Jiu-Jitsu Adulto"}
                                </p>
                                {!isMinor && (
                                  <p className="text-[10px] font-bold text-primary uppercase tracking-tighter">
                                    {isGrappling ? "Sem Kimono" : "Com Kimono"}
                                  </p>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {step === steps.length - 1 && !checkoutResult && (
            <div className="space-y-5">
              <h1 className="font-display text-2xl text-primary">Confirme sua matrícula</h1>
              <div className="grid gap-4 rounded-xl border border-border bg-muted/20 p-6">
                <div className="grid grid-cols-2 gap-y-4 text-sm">
                  <ConfirmItem label="Aluno" value={student.full_name || "—"} />
                  {temResponsavel && <ConfirmItem label={isConjuge ? "Titular (paga)" : "Responsável"} value={guardian.full_name || "—"} />}
                  <ConfirmItem label="Plano" value={plan?.name ?? "—"} />
                  <ConfirmItem label="Ciclo" value={CYCLE_LABEL[cycle]} />
                  <ConfirmItem label="Frequência" value={weeklyFrequencyLabel} />
                  <div className="col-span-2">
                    <ConfirmItem 
                      label="Horários preferidos" 
                      value={classIds.length > 0 
                        ? (classes?.filter(c => classIds.includes(c.id)).map(c => `${timeBR(c.start_time)} (${weekdaysLabel(c.weekdays)})`).join(", ") || "Nenhum selecionado")
                        : "Nenhum selecionado"} 

                    />
                  </div>
                  <ConfirmItem label="Vencimento" value={`Todo dia ${dueDay}`} />
                  <ConfirmItem label="Valor mensal" value={money(price?.monthly_amount)} {...(cycle === "mensal" ? {} : { sub: `Plano ${CYCLE_LABEL[cycle].toLowerCase()}, cobrado mês a mês` })} />
                  <ConfirmItem 
                    label="Taxa de Matrícula" 
                    value={signupFee > 0 ? money(signupFee) : "Isenta"} 
                    sub={signupFee > 0 ? "Paga agora: a 1ª mensalidade vence só no mês que vem" : "Primeira mensalidade ainda neste mês"}
                  />
                  <div className="col-span-2 my-2 border-t border-border/50" />
                  {cupom && !entrada.soTaxa && <ConfirmItem label={`Cupom ${cupom.codigo}`} value={`- ${money(descontoCupom)}`} sub="Só na 1ª mensalidade" />}
                  <ConfirmItem 
                    label="TOTAL PARA INICIAR" 
                    value={money(totalFirstPayment)} 
                    highlight 
                  />
                  <ConfirmItem 
                    label={entrada.soTaxa ? "1ª mensalidade vence em" : "Próximo Vencimento"} 
                    value={firstDue.split("-").reverse().join("/")} 
                  />
                </div>
              </div>

              <div className="space-y-2" data-testid="cupom">
                <p className="eyebrow text-muted-foreground">Cupom de desconto</p>
                {cupom ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">
                    <span>
                      <strong>{cupom.codigo}</strong> aplicado: {cupom.descricao}.
                    </span>
                    <Button type="button" variant="ghost" size="sm" onClick={removerCupom}>Remover</Button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <Input
                      value={cupomCodigo}
                      onChange={(e) => {
                        setCupomCodigo(e.target.value.toUpperCase());
                        setCupomErro(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (cupomCodigo.trim()) void aplicarCupom();
                        }
                      }}
                      placeholder="Tem um cupom? Digite o código"
                      maxLength={40}
                      autoComplete="off"
                      aria-label="Código do cupom"
                      aria-invalid={!!cupomErro}
                    />
                    <Button type="button" variant="outline" onClick={() => void aplicarCupom()} disabled={validandoCupom || !cupomCodigo.trim()}>
                      {validandoCupom ? "Conferindo…" : "Aplicar"}
                    </Button>
                  </div>
                )}
                {cupom && entrada.soTaxa && <p role="alert" className="text-sm text-destructive">O cupom {cupom.codigo} não vale com vencimento no mês que vem (a 1ª cobrança é a taxa de matrícula). Escolha um dia deste mês para usá-lo.</p>}
                {cupomErro && <p role="alert" className="text-sm text-destructive">{cupomErro}</p>}
              </div>

              <div className="space-y-3">
                <p className="eyebrow text-muted-foreground">Forma de pagamento</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    onClick={() => setPaymentMethod("PIX")}
                    className={cn(
                      "rounded-lg border p-4 text-left transition-colors relative overflow-hidden",
                      paymentMethod === "PIX" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/60",
                    )}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <p className="font-bold">PIX</p>
                      <span className="text-[9px] font-black bg-primary text-primary-foreground px-1.5 py-0.5 rounded uppercase tracking-tighter">Recomendado</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Liberação imediata.</p>
                  </button>
                  <button
                    onClick={() => setPaymentMethod("CREDIT_CARD")}
                    className={cn(
                      "rounded-lg border p-4 text-left transition-colors",
                      paymentMethod === "CREDIT_CARD" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/60",
                    )}
                  >
                    <p className="font-bold">CARTÃO DE CRÉDITO</p>
                    <p className="text-xs text-muted-foreground">Cobrado todo mês, automático.</p>
                  </button>
                  <button
                    onClick={() => setPaymentMethod("PIX_AUTOMATICO")}
                    className={cn(
                      "rounded-lg border p-4 text-left transition-colors",
                      paymentMethod === "PIX_AUTOMATICO" ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-border hover:bg-muted/60",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <p className="font-bold">PIX AUTOMÁTICO</p>
                      <span className="rounded bg-success/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-tighter text-success">Novo</span>
                    </div>
                    <p className="text-xs text-muted-foreground">Débito todo mês, sem precisar lembrar.</p>
                  </button>
                </div>
                {paymentMethod === "PIX_AUTOMATICO" && <LegendaPixAutomatico />}
                {paymentMethod === "CREDIT_CARD" && (
                  <FormularioCartao valor={cartao} onChange={setCartao} valorMensal={money(price?.monthly_amount)} desabilitado={saving} />
                )}
              </div>

              {contract && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-border bg-muted/40 p-4 text-xs leading-relaxed text-muted-foreground">
                  <p className="mb-2 font-semibold text-foreground">
                    {contract.title} (v{contract.version})
                  </p>
                  <p className="whitespace-pre-line">{contract.body}</p>
                </div>
              )}

              <label className="flex items-start gap-3 text-sm">
                <Checkbox
                  checked={accepted}
                  onCheckedChange={(v) => setAccepted(v === true)}
                  className="mt-0.5"
                />
                <span>Li e aceito o contrato e o regulamento interno da academia.</span>
              </label>
            </div>
          )}

          {!checkoutResult && (
            <div className="mt-8 flex items-center justify-between gap-3">
              <Button
                variant="ghost"
                onClick={() => {
                  if (step === 0) {
                    setEnrollmentType(null);
                    setVinculo(null);
                    setTitular(null);
                    setVencimentoDoTitular(null);
                  } else {
                    setStep((s) => Math.max(0, s - 1));
                  }
                }}
                disabled={saving}
              >
                <ArrowLeft className="mr-2 h-4 w-4" /> Voltar
              </Button>
              {step < steps.length - 1 ? (
                <Button onClick={next} className="min-w-[140px]">
                  Continuar <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              ) : (
                <Button onClick={submit} disabled={saving || !accepted || !planId} className="min-w-[140px]">
                  {saving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Processando Matrícula...
                    </>
                  ) : (
                    <>
                      <Check className="mr-2 h-4 w-4" />
                      Concluir Matrícula
                    </>
                  )}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ConfirmItem({ 
  label, 
  value, 
  sub, 
  highlight 
}: { 
  label: string; 
  value: string; 
  sub?: string; 
  highlight?: boolean 
}) {
  return (
    <div className={cn("space-y-0.5", highlight && "text-primary")}>
      <dt className={cn("text-xs text-muted-foreground", highlight && "font-bold text-foreground")}>
        {label}
      </dt>
      <dd className={cn("font-medium", highlight && "num text-xl font-bold")}>
        {value}
      </dd>
      {sub && <p className="text-[10px] opacity-60">{sub}</p>}
    </div>
  );
}

function Row({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", highlight && "mt-1 border-t border-border pt-3 text-primary")}>
      <dt className={cn("text-muted-foreground", highlight && "font-bold text-foreground")}>{label}</dt>
      <dd className={cn("font-medium", highlight && "num text-lg font-bold")}>{value}</dd>
    </div>
  );
}
