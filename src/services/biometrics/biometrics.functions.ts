import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { enrollFacialProfileInternal, deactivateBiometricsInternal } from "./biometrics.server";
import { ErroVps, mensagemErroVps } from "./vps-client.server";

/** Erros do serviço de reconhecimento viram mensagens em português; o resto segue como está. */
function traduzir(erro: unknown): never {
  if (erro instanceof ErroVps) throw new Error(mensagemErroVps(erro));
  throw erro;
}

/** Recusas da VPS por causa do QUADRO (nada foi gravado): o cadastro continua tentando com a imagem seguinte. */
const QUADRO_RECUSADO = new Set([
  "nenhum_rosto",
  "varios_rostos",
  "rosto_pequeno",
  // Qualidade do quadro (serviço novo): pede outro quadro, a tela mostra a dica.
  "deteccao_fraca",
  "imagem_borrada",
  "rosto_de_lado",
  "imagem_escura",
  "imagem_estourada",
]);

export const enrollFacialProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        studentId: z.string().uuid(),
        termVersion: z.string().min(1).max(64),
        // Sem consentimento explícito não há cadastro: a trava é do servidor, não da tela.
        consentGiven: z.literal(true),
        // JPEGs em base64 (hoje, 1 foto de frente), cada um com até ~500 KB.
        photos: z.array(z.string().min(100).max(700_000)).min(1).max(8),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    // Evidência do consentimento (LGPD): de onde e com qual navegador foi dado.
    const requisicao = getRequest();
    const ip = requisicao.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "desconhecido";
    const userAgent = requisicao.headers.get("user-agent") || "desconhecido";

    try {
      return await enrollFacialProfileInternal({
        ctx: { supabase: context.supabase as any, userId: context.userId, email: (context as any).claims?.email },
        studentId: data.studentId,
        termVersion: data.termVersion,
        photos: data.photos,
        ip,
        userAgent,
      });
    } catch (erro) {
      // Quadro sem rosto utilizável não é falha do cadastro: a tela manda o próximo quadro sozinha.
      if (erro instanceof ErroVps && QUADRO_RECUSADO.has(erro.codigo)) {
        return { success: false as const, tentarDeNovo: true as const, codigo: erro.codigo };
      }
      return traduzir(erro);
    }
  });

export const deactivateBiometrics = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ studentId: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    try {
      return await deactivateBiometricsInternal(
        { supabase: context.supabase as any, userId: context.userId, email: (context as any).claims?.email },
        data.studentId,
      );
    } catch (erro) {
      return traduzir(erro);
    }
  });
