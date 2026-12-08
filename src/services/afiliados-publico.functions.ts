// Telas públicas do programa de afiliados (sem login): cadastro pelo convite, painel pelo link secreto e contagem de cliques.
// Tudo com limite por IP: sem ele, alguém poderia testar convites/links ou inflar a contagem de cliques.
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { LimitadorDeTentativas } from "@/lib/segunda-via";

const limiteConvite = new LimitadorDeTentativas(20, 10 * 60_000);
const limitePainel = new LimitadorDeTentativas(60, 10 * 60_000);
const limiteClique = new LimitadorDeTentativas(120, 10 * 60_000);

function ipDaRequisicao(): string {
  const h = getRequest()?.headers;
  return (h?.get("x-forwarded-for")?.split(",")[0] ?? h?.get("x-real-ip") ?? "desconhecido").trim();
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}

const MUITAS = "Muitas tentativas. Aguarde alguns minutos.";

export const conferirConviteFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ convite: z.string().max(80) }).parse(d))
  .handler(async ({ data }) => {
    if (!limiteConvite.tentar(ipDaRequisicao())) return { valido: false as const, limite: true as const };
    const { conferirConvite } = await import("./afiliados.server");
    return { ...(await conferirConvite(await admin(), data.convite)), limite: false as const };
  });

export const cadastrarAfiliadoFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    z
      .object({
        convite: z.string().max(80),
        nome: z.string().min(2).max(120),
        cpf: z.string().max(20),
        telefone: z.string().max(30).nullish(),
        email: z.string().max(160).nullish(),
        pixTipo: z.enum(["CPF", "CNPJ", "EMAIL", "PHONE", "EVP"]),
        pixChave: z.string().min(1).max(120),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    if (!limiteConvite.tentar(ipDaRequisicao())) return { ok: false as const, erro: MUITAS };
    const { cadastrarPorConvite } = await import("./afiliados.server");
    const { convite, ...dados } = data;
    try {
      const r = await cadastrarPorConvite(await admin(), convite, dados);
      return { ok: true as const, tokenPainel: r.tokenPainel };
    } catch (e) {
      // Mensagens de validação (CPF, Pix, convite vencido) são para a pessoa; erro inesperado vira texto genérico.
      const msg = e instanceof Error ? e.message : "";
      const conhecida = /CPF|Pix|convite|telefone|nome|código|Já existe/i.test(msg);
      if (!conhecida) console.error("[afiliados] cadastro pelo convite falhou:", e);
      return { ok: false as const, erro: conhecida ? msg : "Não consegui concluir o cadastro. Tente de novo em instantes." };
    }
  });

export const painelDoAfiliadoFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ token: z.string().max(80) }).parse(d))
  .handler(async ({ data }) => {
    if (!limitePainel.tentar(ipDaRequisicao())) return { ok: false as const, erro: MUITAS };
    const { painelDoAfiliado } = await import("./afiliados.server");
    const painel = await painelDoAfiliado(await admin(), data.token);
    if (!painel) return { ok: false as const, erro: "Link inválido. Peça à administração o link do seu painel." };
    const site = (process.env["PUBLIC_SITE_URL"] ?? "https://www.progressivebjj.com.br").replace(/\/+$/, "");
    return { ok: true as const, painel, site };
  });

/** Chamado pela página de matrícula quando a pessoa chega por `?ref=`. Nunca falha para quem visita. */
export const registrarCliqueFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ ref: z.string().max(20), visitante: z.string().max(64) }).parse(d))
  .handler(async ({ data }) => {
    if (!limiteClique.tentar(ipDaRequisicao())) return { ok: true as const };
    const { registrarCliqueSemFalhar } = await import("./afiliados.server");
    await registrarCliqueSemFalhar(await admin(), data.ref, data.visitante);
    return { ok: true as const };
  });
