import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Por IP e por número: impede varrer celulares para descobrir quem é aluno. Em memória (um servidor só).
const porIp = new LimitadorDeTentativas(12, 10 * 60_000);
const porNumero = new LimitadorDeTentativas(6, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

function limitar(telefone: string) {
  const digitos = telefone.replace(/\D/g, "");
  if (!porIp.tentar(ipDaRequisicao()) || !porNumero.tentar(digitos)) {
    throw new Error("Muitas tentativas. Aguarde alguns minutos ou fale com a recepção.");
  }
}

const telefoneSchema = z.string().min(8).max(25);

/** Passo 1: celular -> alunos (nome abreviado e foto) para a pessoa conferir. Pública, sem login. */
export const buscarAlunosSegundaViaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ telefone: telefoneSchema }).parse(d))
  .handler(async ({ data }) => {
    limitar(data.telefone);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { buscarAlunosPorCelular } = await import("@/services/segunda-via.server");
    return buscarAlunosPorCelular({ supabase: supabaseAdmin as never, telefone: data.telefone });
  });

/** Passo 2: aluno confirmado -> cobranças em aberto com PIX copia e cola. */
export const gerarSegundaViaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z.object({ telefone: telefoneSchema, studentId: z.string().uuid() }).parse(d),
  )
  .handler(async ({ data }) => {
    limitar(data.telefone);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { AsaasClient } = await import("@/lib/payments/asaas.server");
    const { brtParts } = await import("@/lib/brt");
    const { gerarSegundaVia } = await import("@/services/segunda-via.server");
    return gerarSegundaVia({
      supabase: supabaseAdmin as never,
      asaas: AsaasClient as never,
      telefone: data.telefone,
      studentId: data.studentId,
      hoje: brtParts(new Date()).todayISO,
    });
  });
