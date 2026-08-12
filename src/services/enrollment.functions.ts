import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { firstDueDate, signupFeeFor } from "@/lib/billing";
import { AsaasClient } from "@/lib/payments/asaas.server";
import { normalizeName, isValidFullName } from "@/lib/name-utils";
import { getOrCreatePerson } from "@/lib/people-utils";

// DTO para retorno do checkout
export type CheckoutResult = {
  success: boolean;
  studentId?: string;
  paymentId?: string;
  paymentUrl?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
  possibleDuplicateChild?: boolean;
  duplicateCandidates?: any[];

  error?: string;
};

export const processEnrollmentCheckout = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        student: z.object({
          full_name: z.string(),
          birth_date: z.string(),
          cpf: z.string(),
          phone: z.string().optional(),
          email: z.string().optional(),
        }),
        guardian: z.object({
          full_name: z.string(),
          cpf: z.string(),
          phone: z.string(),
          email: z.string(),
        }).optional(),
        planId: z.string(),
        cycle: z.enum(["mensal", "semestral", "anual"]),
        dueDay: z.number(),
        classIds: z.array(z.string()),
        enrollmentType: z.enum(["adulto", "kids"]),
        paymentMethod: z.enum(["PIX", "CREDIT_CARD"]),
        creditCardToken: z.string().optional(),
        // Smart family context
        existingPersonId: z.string().optional(),
        isOwnEnrollment: z.boolean().optional(),
        // Fase 4 — papéis já criados no app (identidade é resolvida no servidor)
        studentId: z.string().optional(),
        guardianId: z.string().optional(),
        forceNewChild: z.boolean().optional(),
      })

      .parse(data)
  )
  .handler(async ({ data }) => {
    // 1. Validar preços no servidor
    const { data: plan, error: planErr } = await supabase
      .from("plans")
      .select(`
        id, 
        code, 
        name,
        plan_prices(cycle, monthly_amount, total_amount)
      `)
      .eq("id", data.planId)
      .single();

    if (planErr || !plan) throw new Error("Plano não encontrado");

    const price = plan.plan_prices.find((p) => p.cycle === data.cycle);
    if (!price) throw new Error("Preço não configurado para este ciclo");

    const baseAmount = data.cycle === "mensal" 
      ? Number(price.monthly_amount) 
      : Number(price.total_amount);

    if (!baseAmount) throw new Error("Valor base do plano não definido");

    // 1.1 Validar Turmas
    if (data.classIds.length > 0) {
      const { data: matchedClasses, error: classErr } = await supabase
        .from("classes")
        .select("id, age_group")
        .in("id", data.classIds);
      
      if (classErr) throw new Error("Erro ao validar turmas");
      
      const expectedAgeGroup = data.enrollmentType === "kids" ? "kids" : "adult";
      const invalidClass = matchedClasses?.find(c => c.age_group !== expectedAgeGroup);
      
      if (invalidClass) {
        throw new Error(`A turma selecionada não é permitida para matrícula ${data.enrollmentType}.`);
      }
    }

    // 2. Smart Family Logic - Persistência da Identidade (privilegiado, servidor)
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getOptionalUserId } = await import("@/lib/auth-context.server");
    const { getOrCreateChildPerson, linkStudentToPerson, linkGuardianToPerson } = await import(
      "@/lib/family-identity.server"
    );
    // Identidade autenticada obtida EXCLUSIVAMENTE do request (nunca do payload)
    const authUserId = await getOptionalUserId();
    let studentPersonId: string;
    let guardianPersonId: string | undefined;
    let possibleDuplicateChild = false;
    let duplicateCandidates: any[] | undefined = undefined;


    if (data.enrollmentType === "adulto") {
      studentPersonId = await getOrCreatePerson({
        full_name: data.student.full_name,
        birth_date: data.student.birth_date,
        cpf: data.student.cpf,
        phone: data.student.phone ?? null,
        email: data.student.email ?? null,
        user_id: data.isOwnEnrollment ? authUserId : null
      }, supabaseAdmin);
    } else {
      // Responsável primeiro: o usuário autenticado nunca pode ganhar um segundo people
      if (data.existingPersonId) {
        guardianPersonId = data.existingPersonId;
      } else if (data.guardian) {
        guardianPersonId = await getOrCreatePerson({
          full_name: data.guardian.full_name,
          cpf: data.guardian.cpf,
          phone: data.guardian.phone,
          email: data.guardian.email ?? null,
          user_id: authUserId,
        }, supabaseAdmin);
      }

      if (!guardianPersonId) throw new Error("Responsável é obrigatório para matrículas Kids.");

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


      // @ts-ignore
      await supabaseAdmin.from('family_relationships' as any).upsert({
        parent_person_id: guardianPersonId,
        child_person_id: studentPersonId,
        relationship_type: 'parent'
      }, { onConflict: 'parent_person_id,child_person_id' });
    }

    // 2.1 Fase 4 — conectar os papéis à identidade central (server-side)
    if (data.studentId) {
      await linkStudentToPerson(supabaseAdmin, data.studentId, studentPersonId, authUserId);
    }
    if (data.guardianId && guardianPersonId) {
      await linkGuardianToPerson(supabaseAdmin, data.guardianId, guardianPersonId, authUserId);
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

    // 4. Calcular Financeiro
    const dueDate = firstDueDate(data.dueDay);
    const signupFee = signupFeeFor(dueDate);
    const totalFirstPayment = baseAmount + signupFee;
    const description = `Matrícula Progressive BJJ - ${plan.name} (${data.cycle})`;
    
    try {
      const asaasPayment = await AsaasClient.createPayment({
        customer: asaasCustomer.id,
        billingType: data.paymentMethod,
        value: totalFirstPayment,
        dueDate: dueDate,
        description: description,
        creditCardToken: data.creditCardToken ?? null,
      });

      return {
        success: true,
        studentId: studentPersonId,
        paymentId: asaasPayment.id,
        paymentUrl: asaasPayment.invoiceUrl,
        pixQrCode: asaasPayment.pixQrCode,
        pixCopyPaste: asaasPayment.pixCopyPaste,
        possibleDuplicateChild,
        duplicateCandidates,
      } as CheckoutResult;

    } catch (err: any) {
      console.error("Asaas Create Payment Error:", err);
      return {
        success: false,
        error: "Erro ao gerar cobrança no Asaas. Verifique os dados ou tente outro método.",
      } as CheckoutResult;
    }
  });
