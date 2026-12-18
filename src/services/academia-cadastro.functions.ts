import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

// Tela pública que cria contas: sem limite, daria para encher o sistema de academias falsas.
const porIp = new LimitadorDeTentativas(5, 60 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

export const criarAcademiaFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        nomeAcademia: z.string().max(200),
        slug: z.string().max(80),
        nomeDono: z.string().max(200),
        email: z.string().max(200),
        senha: z.string().max(100),
        telefone: z.string().max(40).optional(),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!porIp.tentar(ipDaRequisicao())) {
      return { ok: false as const, erros: {}, mensagem: "Muitas tentativas. Tente de novo mais tarde." };
    }
    const { criarAcademia } = await import("./academia-cadastro.server");
    return criarAcademia(data);
  });
