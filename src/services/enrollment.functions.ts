import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { firstDueDate, signupFeeFor } from "@/lib/billing";
import { AsaasClient } from "@/lib/payments/asaas.server";

// DTO para retorno do checkout
export type CheckoutResult = {
  success: boolean;
  studentId?: string;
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

    if (planErr || !plan) {
      throw new Error("Plano não encontrado");
    }

    const price = plan.plan_prices.find((p) => p.cycle === data.cycle);
    if (!price) {
      throw new Error("Preço não configurado para este ciclo");
    }

    // 2. Calcular Vencimento e Taxa de Adesão (Regra dos 10 dias)
    const dueDate = firstDueDate(data.dueDay);
    const signupFee = signupFeeFor(dueDate);
    const monthlyAmount = Number(price.monthly_amount);
    
    // 3. Asaas Customer logic
    const customerData = data.guardian || data.student;
    const asaasCustomer = await AsaasClient.getOrCreateCustomer({
      name: customerData.full_name,
      cpfCnpj: customerData.cpf.replace(/\D/g, ""),
      email: customerData.email || undefined,
      mobilePhone: customerData.phone?.replace(/\D/g, "") || undefined,
    });

    // 4. Asaas Billing logic
    // Para simplificar na Camada 2A, vamos gerar uma cobrança única da primeira mensalidade + taxa
    // Em produção, isso seria uma Assinatura com a primeira cobrança imediata
    const description = `Matrícula Progressive BJJ - ${plan.name} (${data.cycle})`;
    
    const asaasPayment = await AsaasClient.createPayment({
      customer: asaasCustomer.id,
      billingType: "PIX", // Default inicial para facilitar
      value: monthlyAmount + signupFee,
      dueDate: dueDate,
      description: description,
    });

    // Nota: A persistência no banco local (students, enrollments, charges)
    // deve ser feita aqui via service_role client para garantir integridade.
    // O webhook processará a confirmação real.

    return {
      success: true,
      studentId: asaasCustomer.id, // Placeholder ou ID real após insert
      paymentUrl: asaasPayment.invoiceUrl,
    } as CheckoutResult;
  });
