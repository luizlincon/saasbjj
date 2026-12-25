import { brtParts } from "@/lib/brt";
import { createServerFn } from "@tanstack/react-start";
import { camposAsaas } from "@/lib/atraso";
import { carregarRegraAtraso } from "@/services/regra-atraso.server";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { LimitadorDeTentativas } from "@/lib/segunda-via";
import { MENSAGEM_CUPOM_SO_TAXA, PREFIXO_TAXA_MATRICULA, planoDeEntrada, valorPrimeiraCobranca } from "@/lib/billing";
import { AsaasClient } from "@/lib/payments/asaas.server";
import { normalizeName, isValidFullName } from "@/lib/name-utils";
import { getOrCreatePerson } from "@/lib/people-utils";
import { limiteMinimoSugerido, novoContrato } from "@/lib/pix-automatico";

// DTO para retorno do checkout
export type CheckoutResult = {
  success: boolean;
  studentId?: string;
  paymentId?: string;
  /** Pix Automático: id da autorização (a tela acompanha a ativação por ele). */
  authorizationId?: string;
  /** Cartão guardado para a recorrência (nunca traz token nem número). */
  cartao?: { aprovado: boolean; brand: string | null; last4: string | null } | undefined;
  paymentUrl?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
  /** Desconto do cupom aplicado na 1ª mensalidade (0 se não houve). */
  desconto?: number;
  possibleDuplicateChild?: boolean;
  duplicateCandidates?: any[];

  error?: string;
};

// A matrícula é pública: sem limite, qualquer pessoa criaria alunos, clientes e cobranças no Asaas em massa.
// Por IP e por CPF, em memória (um servidor só).
const matriculasPorIp = new LimitadorDeTentativas(8, 10 * 60_000);
const matriculasPorCpf = new LimitadorDeTentativas(4, 10 * 60_000);
// Cartão digitado numa rota pública é alvo de "teste de cartões" (golpistas tentando números): limite próprio, bem mais curto.
const cartoesPorIp = new LimitadorDeTentativas(4, 30 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

export const processEnrollmentCheckout = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        student: z.object({
          full_name: z.string().min(3).max(120),
          birth_date: z.string().max(10),
          cpf: z.string().max(20),
          phone: z.string().max(25).optional(),
          email: z.string().max(255).optional(),
        }),
        guardian: z.object({
          full_name: z.string().min(3).max(120),
          cpf: z.string().max(20),
          phone: z.string().max(25),
          email: z.string().max(255),
        }).optional(),
        planId: z.string(),
        cycle: z.enum(["mensal", "semestral", "anual"]),
        // Os mesmos dias que a tela oferece: outro valor mudaria a taxa de entrada e os vencimentos.
        dueDay: z.number().int().refine((d) => [5, 10, 15, 20].includes(d), "Dia de vencimento inválido."),
        classIds: z.array(z.string().max(64)).max(20),
        enrollmentType: z.enum(["adulto", "kids"]),
        paymentMethod: z.enum(["PIX", "CREDIT_CARD", "PIX_AUTOMATICO"]),
        // Cartão digitado no formulário: vai direto ao Asaas (vira token) e NUNCA é gravado nem registrado.
        cartao: z
          .object({
            holderName: z.string().min(3).max(80),
            number: z.string().regex(/^\d{13,19}$/),
            expiryMonth: z.string().regex(/^(0[1-9]|1[0-2])$/),
            expiryYear: z.string().regex(/^20\d{2}$/),
            ccv: z.string().regex(/^\d{3,4}$/),
            postalCode: z.string().regex(/^\d{8}$/),
            addressNumber: z.string().min(1).max(10),
          })
          .optional(),
        // Smart family context
        existingPersonId: z.string().optional(),
        isOwnEnrollment: z.boolean().optional(),
        forceNewChild: z.boolean().optional(),
        // Dependente de quem já é aluno: o titular (que paga) vai em `guardian`. "filho" = menor; "conjuge" = adulto com o titular pagando.
        vinculo: z.enum(["filho", "conjuge"]).optional(),
        // Cupom de desconto: só vale na 1ª mensalidade. O servidor recalcula tudo; o navegador só manda o código.
        cupom: z.string().max(40).optional(),
        /** Código do afiliado que trouxe esta matrícula (link `?ref=`). O servidor confere; código ruim é ignorado sem erro. */
        afiliado: z.string().max(20).optional(),
        /** Origem do anúncio (Pixel/UTM). Sanitizado no servidor; lixo vira "sem dado". */
        rastreio: z.unknown().optional(),
        // Contrato aceito no wizard
        contractId: z.string().optional(),
        userAgent: z.string().max(400).optional(),
      })

      .parse(data)
  )
  .handler(async ({ data }) => {
    const cpfLimpo = (data.guardian?.cpf ?? data.student.cpf).replace(/\D/g, "");
    if (!matriculasPorIp.tentar(ipDaRequisicao()) || !matriculasPorCpf.tentar(cpfLimpo)) {
      return { success: false, error: "Muitas tentativas. Aguarde alguns minutos ou fale com a recepção." } as never;
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { asaasConfigurado } = await import("@/services/integracoes.server");
    // Antes de gravar qualquer cadastro: sem Asaas não há como cobrar a matrícula online.
    if (!(await asaasConfigurado())) {
      return { success: false, error: "Esta academia ainda não recebe matrícula online. Fale com a recepção." } as never;
    }
    // 1. Validar preços no servidor (filtrado pela academia do link)
    const { data: plan, error: planErr } = await supabaseAdmin
      .from("plans")
      .select(`
        id, 
        code, 
        name,
        plan_prices(cycle, monthly_amount, total_amount)
      `)
      .eq("id", data.planId)
      .eq("active", true)
      .single();

    if (planErr || !plan) throw new Error("Plano não encontrado");

    const price = plan.plan_prices.find((p) => p.cycle === data.cycle);
    if (!price) throw new Error("Preço não configurado para este ciclo");

    // Todo ciclo (mensal, semestral, anual) é cobrado mês a mês pelo valor mensal do ciclo; o gerador de
    // mensalidades cria as demais parcelas com este mesmo valor.
    const baseAmount = Number(price.monthly_amount);

    if (!baseAmount) throw new Error("Valor base do plano não definido");

    // 1.1 Validar Turmas
    if (data.classIds.length > 0) {
      const { data: matchedClasses, error: classErr } = await supabaseAdmin
        .from("classes")
        .select("id, age_group")
        .eq("active", true)
        .in("id", data.classIds);
      
      if (classErr) throw new Error("Erro ao validar turmas");
      // Toda turma pedida tem de existir e estar ativa (a consulta só traz as ativas).
      if ((matchedClasses ?? []).length !== new Set(data.classIds).size) {
        throw new Error("Uma das turmas escolhidas não está disponível. Atualize a página e escolha de novo.");
      }
      
      const expectedAgeGroup = data.enrollmentType === "kids" ? "kids" : "adult";
      const invalidClass = matchedClasses?.find(c => c.age_group !== expectedAgeGroup);
      
      if (invalidClass) {
        throw new Error(`A turma selecionada não é permitida para matrícula ${data.enrollmentType}.`);
      }
    }

    // 2. Smart Family Logic - Persistência da Identidade (privilegiado, servidor)
    const { getOptionalUserId } = await import("@/lib/auth-context.server");
    const { getOrCreateChildPerson } = await import("@/lib/family-identity.server");
    const { upsertStudentAdmin, upsertGuardianAdmin, persistEnrollmentAdmin } = await import(
      "@/lib/enrollment-persist.server"
    );
    // Identidade autenticada obtida EXCLUSIVAMENTE do request (nunca do payload).
    // Matrícula pública é permitida: authUserId pode ser null.
    const authUserId = await getOptionalUserId();
    // Regras de identidade (CPF do menor igual ao do responsável, CPF que já é de outra pessoa, responsável que não é do
    // usuário logado): recusa ANTES de gravar, para nunca misturar cadastros nem sobrescrever os de outra pessoa.
    const conjuge = data.vinculo === "conjuge" && data.enrollmentType === "adulto";
    if (conjuge && !data.guardian) return { success: false, error: "Informe os dados do titular (quem paga) para cadastrar o cônjuge." } as never;
    const { validarIdentidade } = await import("@/lib/identidade-cadastro.server");
    const identidade = await validarIdentidade(supabaseAdmin, {
      tipo: data.enrollmentType === "kids" || conjuge ? "kids" : "adulto",
      aluno: { full_name: data.student.full_name, birth_date: data.student.birth_date, cpf: data.student.cpf },
      responsavel: data.guardian,
      existingPersonId: data.existingPersonId,
      authUserId,
    });
    if (!identidade.ok) return { success: false, error: identidade.mensagem } as never;
    const personIdDoResponsavel = identidade.existingPersonId;

    // Idade conferida também no servidor (a tela já confere): adulto com 18+, Kids abaixo de 18.
    {
      const { idadeEmAnos } = await import("@/lib/checkmat");
      const { brtParts } = await import("@/lib/brt");
      const idade = idadeEmAnos(data.student.birth_date, brtParts(new Date()).todayISO);
      if (data.enrollmentType === "adulto" && idade !== null && idade < 18) {
        return { success: false, error: "A data de nascimento indica que o aluno é menor. Selecione o fluxo KIDS." } as never;
      }
      if (data.enrollmentType === "kids" && idade !== null && idade >= 18) {
        return { success: false, error: "A data de nascimento indica que o aluno é maior de idade. Selecione o fluxo ADULTO." } as never;
      }
    }

    // O login só passa a ser dono de um cadastro que JÁ existia (achado pelo CPF) se for dele de fato: o cadastro já está
    // ligado a este login, ou ainda não tem login e tem o MESMO e-mail da conta. Senão a matrícula segue normalmente, mas
    // sem ligar a conta (quem soubesse CPF e nome de outra pessoa não pode tomar o cadastro dela).
    let emailDaConta: string | null = null;
    if (authUserId) {
      const { data: conta } = await supabaseAdmin.auth.admin.getUserById(authUserId);
      emailDaConta = conta?.user?.email?.trim().toLowerCase() ?? null;
    }
    const loginPodeAssumir = async (cpf: string | undefined | null): Promise<boolean> => {
      if (!authUserId) return false;
      const digitos = (cpf ?? "").replace(/\D/g, "");
      if (!digitos) return true;
      const { data: p } = await (supabaseAdmin.from("people" as any).select("user_id, email").eq("cpf", digitos).maybeSingle() as any);
      if (!p) return true; // cadastro novo: nasce desta conta
      if (p.user_id) return p.user_id === authUserId;
      return !!emailDaConta && String(p.email ?? "").trim().toLowerCase() === emailDaConta;
    };
    const vinculaAluno = data.enrollmentType === "adulto" && data.vinculo !== "conjuge" && !!data.isOwnEnrollment && (await loginPodeAssumir(data.student.cpf));
    const vinculaResponsavel = !!data.guardian && (await loginPodeAssumir(data.guardian.cpf));

    let studentPersonId: string;
    let guardianPersonId: string | undefined;
    let possibleDuplicateChild = false;
    let duplicateCandidates: any[] | undefined = undefined;


    if (data.enrollmentType === "adulto" && !conjuge) {
      studentPersonId = await getOrCreatePerson({
        full_name: data.student.full_name,
        birth_date: data.student.birth_date,
        cpf: data.student.cpf,
        phone: data.student.phone ?? null,
        email: data.student.email ?? null,
        user_id: vinculaAluno ? authUserId : null
      }, supabaseAdmin);
    } else {
      // Responsável primeiro: o usuário autenticado nunca pode ganhar um segundo people
      if (personIdDoResponsavel) {
        guardianPersonId = personIdDoResponsavel;
      } else if (data.guardian) {
        guardianPersonId = await getOrCreatePerson({
          full_name: data.guardian.full_name,
          cpf: data.guardian.cpf,
          phone: data.guardian.phone,
          email: data.guardian.email ?? null,
          user_id: vinculaResponsavel ? authUserId : null,
        }, supabaseAdmin);
      }

      if (!guardianPersonId) throw new Error("O titular (responsável) é obrigatório para cadastrar um dependente.");

      if (conjuge) {
        // Cônjuge: adulto com identidade própria (CPF); quem paga é o titular. Nunca ganha o login do titular.
        studentPersonId = await getOrCreatePerson({
          full_name: data.student.full_name,
          birth_date: data.student.birth_date,
          cpf: data.student.cpf,
          phone: data.student.phone ?? null,
          email: data.student.email ?? null,
          user_id: null,
        }, supabaseAdmin);
      } else {
        // Filho: identidade dentro do contexto da família (nunca nome+nascimento global)
        const child = await getOrCreateChildPerson(supabaseAdmin, guardianPersonId, {
          full_name: data.student.full_name,
          birth_date: data.student.birth_date,
          cpf: data.student.cpf,
          phone: data.student.phone ?? null,
          email: data.student.email ?? null,
        }, data.forceNewChild);
        studentPersonId = child.personId;
        possibleDuplicateChild = child.possibleDuplicate;
        duplicateCandidates = child.candidates;
      }


      // @ts-ignore
      await supabaseAdmin.from('family_relationships' as any).upsert({
        parent_person_id: guardianPersonId,
        child_person_id: studentPersonId,
        relationship_type: conjuge ? 'spouse' : 'parent'
      }, { onConflict: 'parent_person_id,child_person_id' });
    }

    // 2.1 Papéis criados/reutilizados no SERVIDOR (matrícula sem login)
    if (!isValidFullName(data.student.full_name)) {
      throw new Error("Informe o nome completo do aluno.");
    }

    let guardianId: string | undefined;
    if ((data.enrollmentType === "kids" || conjuge) && data.guardian && guardianPersonId) {
      guardianId = await upsertGuardianAdmin(supabaseAdmin, {
        full_name: data.guardian.full_name,
        cpf: data.guardian.cpf,
        phone: data.guardian.phone,
        email: data.guardian.email || null,
        people_id: guardianPersonId,
      });
    }

    const studentId = await upsertStudentAdmin(supabaseAdmin, {
      full_name: data.student.full_name,
      birth_date: data.student.birth_date,
      cpf: data.student.cpf ? data.student.cpf.replace(/\D/g, "") : null,
      phone: data.student.phone?.replace(/\D/g, "") ?? null,
      email: data.student.email ?? null,
      is_minor: data.enrollmentType === "kids",
      people_id: studentPersonId,
    });

    if (guardianId) {
      const { data: link } = await supabaseAdmin
        .from("guardian_students")
        .select("id")
        .eq("guardian_id", guardianId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (!link) {
        await supabaseAdmin
          .from("guardian_students")
          .insert({ guardian_id: guardianId, student_id: studentId, is_payer: true, relationship: conjuge ? "conjuge" : "filho(a)" });
      }
    }

    if (authUserId) {
      if (data.enrollmentType === "adulto" && !conjuge && data.isOwnEnrollment) {
        if (vinculaAluno) await supabaseAdmin.from("students").update({ user_id: authUserId }).eq("id", studentId).is("user_id", null);
      } else if (guardianId && vinculaResponsavel) {
        await supabaseAdmin.from("guardians").update({ user_id: authUserId }).eq("id", guardianId).is("user_id", null);
      }
    }

    // 3. Asaas Customer logic
    const customerData = data.guardian || data.student;
    const normalizedNameString = normalizeName(customerData.full_name);
    
    const asaasCustomer = await AsaasClient.getOrCreateCustomer({
      name: normalizedNameString,
      cpfCnpj: customerData.cpf.replace(/\D/g, ""),
      email: customerData.email || undefined,
      mobilePhone: customerData.phone?.replace(/\D/g, "") || undefined,
    });

    // Guarda o cliente do Asaas no cadastro: o vínculo do Pix Automático (webhook) usa este id quando o aviso de pagamento
    // chega sem a autorização. Antes ninguém gravava, e esse caminho nunca achava nada. Falha aqui nunca derruba a matrícula.
    try {
      // Quem paga: o responsável (quando há) ou o próprio aluno; é o mesmo que o webhook compara.
      const tabela = guardianId ? "guardians" : "students";
      const alvoId = guardianId ? guardianId : studentId;
      if (alvoId) await supabaseAdmin.from(tabela).update({ asaas_customer_id: asaasCustomer.id }).eq("id", alvoId).is("asaas_customer_id", null);
    } catch (e) {
      console.error("[checkout] não gravei o cliente do Asaas:", e);
    }

    // 4. Calcular Financeiro
    // Taxa única: dia de vencimento que já passou neste mês → paga a taxa AGORA e a 1ª mensalidade vem no mês seguinte.
    const { brtParts: brtHoje } = await import("@/lib/brt");
    const entrada = planoDeEntrada(data.dueDay, brtHoje(new Date()).todayISO);
    const dueDate = entrada.vencimentoMensalidade;
    const signupFee = entrada.taxa;
    if (data.cupom?.trim() && entrada.soTaxa) return { success: false, error: MENSAGEM_CUPOM_SO_TAXA } as CheckoutResult;
    // Cupom (só a 1ª mensalidade; a taxa de matrícula não recebe desconto). Aqui só consulta; a reserva é logo antes de cobrar.
    let consultaCupom: Extract<Awaited<ReturnType<typeof import("@/services/cupom.server").consultarCupom>>, { ok: true }> | null = null;
    if (data.cupom?.trim()) {
      const { consultarCupom } = await import("@/services/cupom.server");
      const { brtParts } = await import("@/lib/brt");
      const c = await consultarCupom(supabaseAdmin, {
        codigo: data.cupom,
        mensalidade: baseAmount,
        taxa: signupFee,
        hoje: brtParts(new Date()).todayISO,
        cpf: customerData.cpf,
      });
      if (!c.ok) return { success: false, error: c.erro } as CheckoutResult;
      consultaCupom = c;
    }
    const descontoCupom = consultaCupom?.desconto ?? 0;
    const totalFirstPayment = valorPrimeiraCobranca(baseAmount, descontoCupom, entrada);
    const description = entrada.soTaxa
      ? `${PREFIXO_TAXA_MATRICULA} FlowFight Academy - ${plan.name} (1ª mensalidade em ${dueDate.split("-").reverse().join("/")})`
      : `Matrícula FlowFight Academy - ${plan.name} (${data.cycle})${consultaCupom ? ` - cupom ${consultaCupom.codigo}` : ""}`;
    
    // Cartão: guarda (token) ANTES de cobrar, para a 1ª mensalidade já sair no cartão salvo e as demais serem automáticas.
    let cartaoSalvo: { id: string; token: string; brand: string | null; last4: string | null } | null = null;
    if (data.paymentMethod === "CREDIT_CARD") {
      const { luhnValido } = await import("@/lib/cartao");
      if (!cartoesPorIp.tentar(ipDaRequisicao())) {
        return { success: false, error: "Muitas tentativas com cartão. Pague por PIX ou fale com a recepção." } as CheckoutResult;
      }
      if (!data.cartao || !luhnValido(data.cartao.number)) {
        return { success: false, error: "Informe os dados do cartão para continuar." } as CheckoutResult;
      }
      if (!customerData.email) {
        return { success: false, error: "Informe um e-mail para pagar com cartão." } as CheckoutResult;
      }
      const { salvarCartao, CartaoRecusadoError } = await import("@/services/cartao.server");
      try {
        cartaoSalvo = await salvarCartao(supabaseAdmin, {
          asaasCustomerId: asaasCustomer.id,
          cartao: data.cartao,
          titular: {
            name: normalizedNameString,
            email: customerData.email,
            cpfCnpj: customerData.cpf.replace(/\D/g, ""),
            mobilePhone: customerData.phone?.replace(/\D/g, "") || undefined,
          },
          remoteIp: ipDaRequisicao(),
        });
      } catch (err) {
        if (err instanceof CartaoRecusadoError) return { success: false, error: err.message } as CheckoutResult;
        console.error("Cartão: falha ao guardar:", (err as Error).message);
        return { success: false, error: "Não foi possível guardar o cartão agora. Tente de novo ou use PIX." } as CheckoutResult;
      }
    }

    // Reserva o cupom (um por CPF, com limite de usos) logo antes de cobrar; se a cobrança falhar, a vaga volta.
    let cupomReservado: { cupomId: string; usoId: string } | null = null;
    if (consultaCupom) {
      const { reservarCupom } = await import("@/services/cupom.server");
      const r = await reservarCupom(supabaseAdmin, { cupomId: consultaCupom.cupomId, cpf: customerData.cpf, valorDesconto: consultaCupom.desconto, maxPorCpf: consultaCupom.maxPorCpf });
      if (!r.ok) {
        if (cartaoSalvo) {
          const { marcarCartao } = await import("@/services/cartao.server");
          await marcarCartao(supabaseAdmin, cartaoSalvo.id, "removido").catch(() => {});
        }
        return { success: false, error: r.erro } as CheckoutResult;
      }
      cupomReservado = { cupomId: consultaCupom.cupomId, usoId: r.usoId };
    }

    let autorizacaoCriada: string | null = null;
    // Pagamento já criado no Asaas e ainda SEM matrícula/cobrança gravadas: se a gravação falhar, ele não pode ficar vivo (o aluno
    // pagaria algo que o sistema não conhece e, ao tentar de novo, pagaria duas vezes).
    let pagamentoSemRegistro: string | null = null;
    try {
      let autorizacao: { id: string; payload: string | null; encodedImage: string | null } | null = null;
      if (data.paymentMethod === "PIX_AUTOMATICO") {
        // Um QR Code só: paga o 1º valor E autoriza os débitos mensais. As mensalidades seguintes o sistema cria sozinho.
        autorizacao = await AsaasClient.createPixAutomaticAuthorization({
          customerId: asaasCustomer.id,
          contractId: novoContrato(),
          startDate: dueDate,
          description: "Mensalidade FlowFight Academy",
          minLimitValue: limiteMinimoSugerido(baseAmount),
          // O Asaas recusa descrição de QR Code com mais de 37 caracteres: texto curto e fixo aqui (a longa fica na cobrança).
          immediateQrCode: {
            expirationSeconds: 86400,
            originalValue: totalFirstPayment,
            description: entrada.soTaxa ? "Taxa de matrícula FlowFight Academy" : "Matrícula FlowFight Academy",
          },
        });
        autorizacaoCriada = autorizacao.id;
      }
      const asaasPayment: {
        id: string | null;
        status?: string | null;
        invoiceUrl?: string | null;
        pixQrCode?: string | null;
        pixCopyPaste?: string | null;
      } = autorizacao
        ? { id: null, invoiceUrl: null, pixQrCode: autorizacao.encodedImage, pixCopyPaste: autorizacao.payload }
        : await AsaasClient.createPayment({
        customer: asaasCustomer.id,
        billingType: data.paymentMethod as "PIX" | "CREDIT_CARD",
        value: totalFirstPayment,
        dueDate: entrada.vencimentoCobranca,
        description: description,
        ...(cartaoSalvo
          ? { creditCardToken: cartaoSalvo.token, remoteIp: ipDaRequisicao() }
          : {}),
        ...camposAsaas(await carregarRegraAtraso(supabaseAdmin as never)),
      });

      pagamentoSemRegistro = asaasPayment.id ?? null;

      // 5. Persistir matrícula pendente + cobrança + turmas + contrato (servidor)
      const { chargeId, enrollmentId } = await persistEnrollmentAdmin(supabaseAdmin, {
        studentId,
        ...(cartaoSalvo ? { cartaoId: cartaoSalvo.id } : {}),
        guardianId,
        planId: data.planId,
        cycle: data.cycle,
        dueDay: data.dueDay,
        startDate: brtParts(new Date()).todayISO,
        firstDue: dueDate,
        chargeDue: entrada.vencimentoCobranca,
        monthlyAmount: baseAmount,
        signupFee,
        totalFirstPayment,
        classIds: data.classIds,
        description: entrada.soTaxa ? description : `Matrícula + Primeira Mensalidade (${plan.name})`,
        payment: {
          id: asaasPayment.id ?? null,
          invoiceUrl: asaasPayment.invoiceUrl ?? null,
          pixQrCode: asaasPayment.pixQrCode ?? null,
          pixCopyPaste: asaasPayment.pixCopyPaste ?? null,
          method: data.paymentMethod === "CREDIT_CARD" ? "cartao_credito" : "pix",
        },
        ...(autorizacao ? { pixAutomaticAuthorizationId: autorizacao.id } : {}),
        contract: data.contractId
          ? {
              id: data.contractId,
              acceptedName: data.guardian?.full_name ?? data.student.full_name,
              userAgent: data.userAgent ?? null,
            }
          : undefined,
      });

      pagamentoSemRegistro = null; // gravado: dali em diante o pagamento tem dono

      if (cupomReservado) {
        const { vincularUsoCupom } = await import("@/services/cupom.server");
        await vincularUsoCupom(supabaseAdmin, cupomReservado.usoId, enrollmentId).catch((e) => console.error("[cupom] não liguei o uso à matrícula:", e));
      }

      // Afiliado: grava a indicação (só pessoa nova, nunca o próprio afiliado). Nunca falha a matrícula; vem ANTES da ativação do
      // cartão, para a comissão já existir quando o pagamento for processado.
      if (data.afiliado?.trim()) {
        const { registrarIndicacaoSemFalhar } = await import("@/services/afiliados.server");
        await registrarIndicacaoSemFalhar(supabaseAdmin, {
          codigo: data.afiliado,
          studentId,
          enrollmentId,
          chargeId,
          cpfs: [data.student.cpf, data.guardian?.cpf],
          telefones: [data.student.phone, data.guardian?.phone],
        });
        // Corrida: o aviso de pagamento pode ter chegado ANTES de a indicação existir (ficaria "aguardando" para sempre). Se a
        // cobrança já está paga, libera agora; é idempotente e não faz nada se ainda não foi paga.
        const { liberarComissaoSemFalhar } = await import("@/services/afiliados.server");
        await liberarComissaoSemFalhar(supabaseAdmin, chargeId);
      }

      // Tráfego pago: guarda a origem do anúncio e avisa o Meta (InitiateCheckout). Nunca falha a matrícula.
      {
        const { enviarCheckoutSemFalhar } = await import("@/services/meta-capi.server");
        const quem = data.guardian ?? data.student;
        await enviarCheckoutSemFalhar(supabaseAdmin as any, {
          enrollmentId,
          studentId,
          nome: quem.full_name,
          telefone: quem.phone,
          email: quem.email,
          valor: totalFirstPayment,
          rastreio: data.rastreio,
          origem: { ip: ipDaRequisicao(), userAgent: getRequest()?.headers.get("user-agent") },
        });
      }

      // Cartão aprovado na hora: o webhook pode chegar ANTES de a cobrança existir aqui (e então não acharia nada).
      // Ativa agora; é idempotente, então o webhook que chegar depois não faz mal.
      const cartaoAprovado = !!cartaoSalvo && ["CONFIRMED", "RECEIVED"].includes(String(asaasPayment.status ?? ""));
      if (cartaoAprovado) {
        const { activateEnrollmentAfterPayment } = await import("@/services/enrollment-activation.server");
        await activateEnrollmentAfterPayment(chargeId).catch((e) => console.error("Cartão: ativação pós-aprovação falhou:", e));
      }

      return {
        success: true,
        studentId,
        cartao: cartaoSalvo ? { aprovado: cartaoAprovado, brand: cartaoSalvo.brand, last4: cartaoSalvo.last4 } : undefined,
        paymentId: asaasPayment.id ?? undefined,
        desconto: descontoCupom,
        ...(autorizacao ? { authorizationId: autorizacao.id } : {}),
        paymentUrl: asaasPayment.invoiceUrl,
        pixQrCode: asaasPayment.pixQrCode,
        pixCopyPaste: asaasPayment.pixCopyPaste,
        possibleDuplicateChild,
        duplicateCandidates,
      } as CheckoutResult;

    } catch (err: any) {
      console.error("Asaas Create Payment Error:", err);
      if (pagamentoSemRegistro) {
        // Cartão já capturado não se apaga por aqui (o Asaas recusa): fica o alerta no log para a administração estornar.
        await AsaasClient.deletePayment(pagamentoSemRegistro).catch((e) =>
          console.error("[checkout] ATENÇÃO: pagamento criado no Asaas sem matrícula gravada e NÃO consegui apagar:", pagamentoSemRegistro, e),
        );
      }
      if (cupomReservado) {
        const { liberarCupom } = await import("@/services/cupom.server");
        await liberarCupom(supabaseAdmin, cupomReservado).catch((e) => console.error("[cupom] não devolvi o cupom:", e));
      }
      if (cartaoSalvo) {
        const { marcarCartao } = await import("@/services/cartao.server");
        await marcarCartao(supabaseAdmin, cartaoSalvo.id, "removido").catch(() => {});
        // Cartão recusado na 1ª cobrança: o Asaas devolve 400 e a cobrança não é criada.
        if (/Asaas API error: 400/.test(String(err?.message))) {
          const { motivoDoAsaas } = await import("@/lib/payments/motivo-recusa");
          return { success: false, error: `Cartão recusado: ${motivoDoAsaas(err).texto} Confira os dados, use outro cartão ou pague por PIX.` } as CheckoutResult;
        }
      }
      // Autorização criada mas matrícula não gravada: cancela, para o banco do aluno não ficar com um débito sem dono.
      if (autorizacaoCriada) {
        await AsaasClient.cancelPixAutomaticAuthorization(autorizacaoCriada).catch((e) =>
          console.error("Não foi possível cancelar a autorização órfã:", autorizacaoCriada, e),
        );
      }
      return {
        success: false,
        error: "Erro ao gerar a cobrança. Verifique os dados ou tente outro método.",
      } as CheckoutResult;
    }
  });

