import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Por IP e por CPF: impede varrer CPFs para descobrir quem é aluno. Em memória (um servidor só).
const porIp = new LimitadorDeTentativas(12, 10 * 60_000);
const porCpf = new LimitadorDeTentativas(5, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

/**
 * Pública. Sem CPF: usa o login de quem está logado ("já sei quem é você"). Com CPF: procura quem já é aluno com esse CPF.
 * Quem não está logado como a pessoa encontrada recebe só o nome abreviado (ver `titular.server.ts`).
 */
export const localizarTitularFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ cpf: z.string().max(20).optional() }).parse(d))
  .handler(async ({ data }) => {
    const { getOptionalUserId } = await import("@/lib/auth-context.server");
    const authUserId = await getOptionalUserId();
    const digitos = (data.cpf ?? "").replace(/\D/g, "");
    if (digitos && (!porIp.tentar(ipDaRequisicao()) || !porCpf.tentar(digitos))) {
      throw new Error("Muitas tentativas. Aguarde alguns minutos ou fale com a recepção.");
    }
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { localizarTitular } = await import("./titular.server");
    return localizarTitular({ admin: supabaseAdmin, cpf: data.cpf, authUserId });
  });
