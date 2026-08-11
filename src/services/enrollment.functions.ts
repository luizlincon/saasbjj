import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { firstDueDate, signupFeeFor } from "@/lib/billing";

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
  .handler(async ({ data, context }) => {
    // 1. Validar preços no servidor
    const { data: plan, error: planErr } = await supabase
      .from("plans")
      .select(`
        id, 
        code, 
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
    const totalFirstAmount = Number(price.monthly_amount) + signupFee;

    // 3. Persistência no Banco Local (Transacional via Supabase RPC ou sequência)
    // Nota: Em um cenário real, aqui chamaríamos a integração Asaas.
    // Como estamos na Camada 2A, vamos preparar a estrutura de retorno.
    
    // Por enquanto, simulamos a persistência que será delegada para src/services/payments.server.ts
    // após a configuração das secrets do Asaas.
    
    return {
      success: true,
      paymentUrl: "https://sandbox.asaas.com/i/fake-invoice-url",
    } as CheckoutResult;
  });
