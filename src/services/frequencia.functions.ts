import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { checkinDoUsuario, evolucaoDoUsuario } from "./frequencia.server";

/**
 * Frequência do aluno logado (ou do responsável): check-in pelo celular e evolução até a próxima faixa.
 * O `studentId` do navegador nunca é confiado: o servidor confere que o aluno é do usuário autenticado
 * (próprio ou como responsável) e só então usa o cliente de serviço.
 */

const entradaCheckin = z.object({
  studentId: z.string().uuid(),
  latitude: z.number().finite(),
  longitude: z.number().finite(),
  precisaoM: z.number().finite(),
});

export const fazerCheckinGeo = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: unknown) => entradaCheckin.parse(data))
  .handler(async ({ data, context }) => {
    return await checkinDoUsuario({
      supabase: supabaseAdmin,
      userId: context.userId,
      entrada: data,
    });
  });

export const minhaEvolucao = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    return await evolucaoDoUsuario({ supabase: supabaseAdmin, userId: context.userId });
  });
