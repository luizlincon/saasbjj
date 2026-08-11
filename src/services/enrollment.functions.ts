import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { firstDueDate, signupFeeFor } from "@/lib/billing";
import { AsaasClient } from "@/lib/payments/asaas.server";
import { normalizeName, isValidFullName } from "@/lib/name-utils";

// DTO para retorno do checkout
export type CheckoutResult = {
  success: boolean;
  studentId?: string;
  paymentId?: string;
  paymentUrl?: string;
  pixQrCode?: string;
  pixCopyPaste?: string;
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
      })
      .parse(data)
  )
  .handler(async ({ data }) => {
    // 1. Validar preços no servidor (IGNORA FRONTEND)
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

    if (planErr || !plan) {
      throw new Error("Plano não encontrado");
    }

    const price = plan.plan_prices.find((p) => p.cycle === data.cycle);
    if (!price) {
      throw new Error("Preço não configurado para este ciclo");
    }

    // F1 - Respeitar o valor total do ciclo
    // Se semestral ou anual, o valor é o total_amount. Se mensal, é o monthly_amount.
    const baseAmount = data.cycle === "mensal" 
      ? Number(price.monthly_amount) 
      : Number(price.total_amount);

    if (!baseAmount) throw new Error("Valor base do plano não definido");

    // 1.1 Validar Turmas vs Tipo de Matrícula (C11, C12)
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

    // 2. Calcular Vencimento e Taxa de Adesão (Regra dos 10 dias)
    const dueDate = firstDueDate(data.dueDay);
    const signupFee = signupFeeFor(dueDate);
    const totalFirstPayment = baseAmount + signupFee;
    
    // 3. Asaas Customer logic
    const customerData = data.guardian || data.student;
    
    const normalizedName = normalizeName(customerData.full_name);
    if (!isValidFullName(normalizedName)) {
      throw new Error("Informe o nome completo do " + (data.guardian ? "responsável" : "aluno"));
    }

    const asaasCustomer = await AsaasClient.getOrCreateCustomer({
      name: normalizedName,
      cpfCnpj: customerData.cpf.replace(/\D/g, ""),
      email: customerData.email || undefined,
      mobilePhone: customerData.phone?.replace(/\D/g, "") || undefined,
    });

    // 4. Criar Aluno/Responsável e Matrícula de forma atômica no servidor (PREVENÇÃO DE ÓRFÃOS)
    // Para simplificar no MVP sem refatorar toda a students.ts para server-side,
    // o frontend já criou os registros com status 'inativo'.
    // O Asaas criará a cobrança. O webhook ativará tudo.

    // 5. Asaas Billing logic
    const description = `Matrícula Progressive BJJ - ${plan.name} (${data.cycle})`;
    
    // F3 - Suporte a Cartão de Crédito via Token
    const billingType = data.paymentMethod;

    try {
      const asaasPayment = await AsaasClient.createPayment({
        customer: asaasCustomer.id,
        billingType,
        value: totalFirstPayment,
        dueDate: dueDate,
        description: description,
        creditCardToken: data.creditCardToken ?? null,
      });

      return {
        success: true,
        studentId: asaasCustomer.id,
        paymentId: asaasPayment.id,
        paymentUrl: asaasPayment.invoiceUrl,
        pixQrCode: asaasPayment.pixQrCode,
        pixCopyPaste: asaasPayment.pixCopyPaste,
      } as CheckoutResult;
    } catch (err: any) {
      console.error("Asaas Create Payment Error:", err);
      return {
        success: false,
        error: "Erro ao gerar cobrança no Asaas. Verifique os dados ou tente outro método.",
      } as CheckoutResult;
    }
  });
