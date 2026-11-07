import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { LIMITE_ALUNOS_POR_LOTE } from "@/lib/produtos/lote";

/**
 * Cobra um produto de vários alunos de uma vez. Só a administração (o banco decide pela função `is_admin`).
 * O trabalho real e as regras estão em `cobranca-avulsa.server.ts`; aqui só autenticação, validação de entrada e
 * as dependências privilegiadas (cliente de serviço e Asaas), carregadas por import dinâmico para ficarem no servidor.
 */
export const cobrarProdutoEmMassaFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        productId: z.string().uuid(),
        studentIds: z.array(z.string().uuid()).min(1).max(LIMITE_ALUNOS_POR_LOTE),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const { data: ehAdmin } = await context.supabase.rpc("is_admin");
    if (!ehAdmin) throw new Error("Sem permissão");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { cobrarProdutoEmMassa } = await import("./cobranca-avulsa.server");

    return cobrarProdutoEmMassa({
      supabase: supabaseAdmin,
      asaas: AsaasClient,
      productId: data.productId,
      studentIds: data.studentIds,
      dueDate: data.dueDate,
      criadoPor: context.userId,
    });
  });
